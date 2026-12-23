// First-person animation: where the gun is, what both hands do, fingers, rubbers, reel, trigger. Reads the game state, changes nothing.
// Everything is laid out in camera space (x right, y up, -z ahead, metres). The left hand always has one named target; changing the
// target blends from wherever the hand is at that moment, so any interruption stays continuous.
import * as THREE from 'three';
import { GunModel, REEL, TIP, MUZZLE, heldHook, heldMaterial, onTop } from './gunModel.js';
import { Arm, Rig, aimHand, JOINTS } from './hands.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z), a = V(0, 0, 0), b = V(0, 0, 0), c = V(0, 0, 0), q = new THREE.Quaternion(), q2 = new THREE.Quaternion(), E = new THREE.Euler(0, 0, 0, 'YXZ'), c4 = new THREE.Quaternion(), q3 = new THREE.Quaternion(), Zp = V(0, 0, 1), M = new THREE.Matrix4();
const damp = (x, y, k, dt) => x + (y - x) * (1 - Math.exp(-k * dt)), clamp = (x, l, h) => Math.min(h, Math.max(l, x)), sm = (l, h, x) => { x = clamp((x - l) / (h - l), 0, 1); return x * x * (3 - 2 * x); }, mix = (x, y, k) => x + (y - x) * k;
/** Signed distances of the things hands close on (gun space, or the held thing's own space). */
const box = (x, y, z, hx, hy, hz, r) => { const X = Math.abs(x) - hx + r, Y = Math.abs(y) - hy + r, Z = Math.abs(z) - hz + r; return Math.hypot(Math.max(X, 0), Math.max(Y, 0), Math.max(Z, 0)) + Math.min(Math.max(X, Y, Z), 0) - r; };
const stockSdf = (p) => box(p.x, p.y + 0.0135, p.z + 0.38, 0.0172, 0.0145, 0.53, 0.007);
const gripSdf = (p) => Math.min(stockSdf(p), box(p.x, p.y + 0.083, p.z - (0.008 + (-0.03 - p.y) * 0.255), 0.0146, 0.054, 0.0232, 0.0125));
const capsule = (p, ax, ay, az, bx, by, bz, r) => { const X = bx - ax, Y = by - ay, Z = bz - az, h = clamp(((p.x - ax) * X + (p.y - ay) * Y + (p.z - az) * Z) / (X * X + Y * Y + Z * Z), 0, 1); return Math.hypot(p.x - ax - X * h, p.y - ay - Y * h, p.z - az - Z * h) - r; };

/** Convex outlines of a mesh where planes z = const cut it: [{ z, p: [[x, y]…] anticlockwise, x0, x1, y0, y1 }]. */
function outlines(geo, zs) {
  const P = geo.attributes.position.array, I = geo.index.array, at = zs.map(() => []); for (let t = 0; t < I.length; t += 3) for (let e = 0; e < 3; e++) { const i = I[t + e] * 3, j = I[t + (e + 1) % 3] * 3, za = P[i + 2], zb = P[j + 2]; for (let n = 0; n < zs.length; n++) if ((za - zs[n]) * (zb - zs[n]) < 0) { const k = (zs[n] - za) / (zb - za); at[n].push([mix(P[i], P[j], k), mix(P[i + 1], P[j + 1], k)]); } }
  return at.map((l, n) => {
    if (l.length < 3) return null; l.sort((p, q) => p[0] - q[0] || p[1] - q[1]); const turn = (o, p, q) => (p[0] - o[0]) * (q[1] - o[1]) - (p[1] - o[1]) * (q[0] - o[0]), half = (m) => { const h = []; for (const p of m) { while (h.length > 1 && turn(h[h.length - 2], h[h.length - 1], p) <= 0) h.pop(); h.push(p); } h.pop(); return h; };
    const p = [...half(l), ...half([...l].reverse())], ys = p.map((v) => v[1]); return { z: zs[n], p, x0: l[0][0], x1: l[l.length - 1][0], y0: Math.min(...ys), y1: Math.max(...ys) };
  });
}
/** Signed distance to a convex outline. */
function hull(E, x, y) {
  let out = 1e9, ins = -1e9; for (let i = 0; i < E.length; i++) { const A = E[i], B = E[(i + 1) % E.length], X = B[0] - A[0], Y = B[1] - A[1], l = Math.hypot(X, Y); if (l < 1e-6) continue; const px = x - A[0], py = y - A[1], k = clamp((px * X + py * Y) / (l * l), 0, 1); out = Math.min(out, Math.hypot(px - X * k, py - Y * k)); ins = Math.max(ins, (px * Y - py * X) / l); } return ins > 0 ? out : ins;
}

const HIP = { p: V(0.158, -0.158, -0.42), r: [0.030, 0.052, -0.05] }, AIM = { p: V(0, -0.0700, -0.45), r: [0.0110, 0, 0] }, RUN = { p: V(0.13, -0.235, -0.36), r: [-0.20, 0.52, 0.16] }, LOAD = { p: V(0.115, -0.275, -0.19), r: [0.42, 0.20, 0.34] }, LOW = { p: V(0.23, -0.30, -0.36), r: [-0.10, 0.10, -0.30] }, WALL = { p: V(0.21, -0.185, -0.36), r: [0.04, 0.98, 0.10] };

const PULL = 0.34, XYZ = ['x', 'y', 'z'], hermite = (x, y, m0, m1, h, k) => { const s = k * k, t = s * k; return (2 * t - 3 * s + 1) * x + (t - 2 * s + k) * h * m0 + (3 * s - 2 * t) * y + (t - s) * h * m1; };
/** The slash, by time: wrist, where the point of the blade looks, where its edge looks. */
const CUT = [[0, [-0.27, -0.44, -0.30], [-0.3, 0.8, -0.5], [-0.1, 0.3, -1]], [0.13, [-0.29, -0.42, -0.31], [-0.4, 0.8, -0.4], [-0.1, 0.3, -1]], [0.25, [-0.25, -0.08, -0.40], [-0.62, 0.72, -0.30], [0.2, -0.1, -0.9]], [0.37, [-0.09, -0.14, -0.60], [0.50, 0.78, 0.12], [0.25, 0.4, -0.85]], [0.49, [0.08, -0.17, -0.62], [0.88, 0.42, -0.14], [0.25, 0.35, -0.85]], [0.62, [0.15, -0.27, -0.48], [0.93, -0.16, -0.33], [0.4, -0.6, -0.7]], [1, [-0.08, -0.66, -0.34], [0.7, -0.3, -0.5], [0.4, -0.5, -0.7]]].map(([u, p, b, e]) => ({ u, p: V(...p), b: V(...b), e: V(...e) }));

export class ViewModel {
  constructor(gun) {
    const g = (this.game = gun.game), A = g.assets.models; this.gun = gun; this.root = new THREE.Group(); this.m = new GunModel(A.speargun, g.assets.aniso); this.root.add(this.m.group);
    let arm; A.arms.scene.traverse((o) => { arm ??= o.isSkinnedMesh ? o.material : undefined; }); heldMaterial(arm, g.assets.aniso); this.rig = new Rig(A.arms.scene); this.right = new Arm(this.rig, -1, arm); this.left = new Arm(this.rig, 1, arm); this.root.add(this.right.group, this.left.group); this.armMat = arm;
    const K = A.knife, kb = K.lods[0].boundingBox; this.knife = new THREE.Group(); K.material.onBeforeCompile = heldHook; const k = new THREE.Mesh(K.lods[0], K.material); k.position.y = -kb.min.y - 0.09; k.receiveShadow = true; this.knife.add(k); this.left.group.add(this.knife); this.knife.visible = false; this.knifeW = [(kb.max.x - kb.min.x) / 2, (kb.max.z - kb.min.z) / 2];
    this._screen(); this._poses(); const z = () => ({ p: V(0, 0, 0), q: new THREE.Quaternion(), f: new Float32Array(JOINTS) });
    this.L = { ...z(), from: z(), to: z(), name: '', t: 1, d: 0.2 }; this.R = z(); this.at = V(0, 0, 0); this.rot = V(0, 0, 0); this.sp = { z: 0, vz: 0, r: 0, vr: 0, x: 0, vx: 0, tr: 0 }; this.lag = V(0, 0, 0); this.drift = V(0, 0, 0); this.w = { aim: 0, run: 0, load: 0, low: 0, wall: 0, reel: 0, tug: 0 }; this.stretch = new Float32Array(4).fill(1); this.crank = 0; this.crankV = 0; this.spin = 0; this.swing = 0; this.swingV = 0; this.toFish = V(0, 0, 0); this.was = 'ready'; this.shotT = 9; this.u0 = this.ur = 0; this.wait = false; this.held = null; this.reset();
  }
  reset() { this.m.setLevel(this.game.save.up.gun); this.stretch.fill(1); this.L.name = ''; this.sp.z = this.sp.r = this.sp.x = 0; this.was = 'ready'; }

  /** The wrist computer works: depth, and a bar for the air left. Redrawn only when a digit changes. */
  _screen() {
    if (!globalThis.document) return; const C = document.createElement('canvas'); C.width = C.height = 128; const t = (this.scrTex = new THREE.CanvasTexture(C)); t.colorSpace = THREE.SRGBColorSpace; this.scr = C.getContext('2d'); this.scrKey = ''; const box3 = new THREE.Box3().setFromObject(this.left.computer), root = this.left.group;
    const m = (this.screen = new THREE.Mesh(new THREE.PlaneGeometry(0.0285, 0.0285), new THREE.MeshBasicMaterial({ map: t }))); m.material.onBeforeCompile = onTop; m.frustumCulled = false; m.position.set(box3.min.x + 0.00095, 0.0012, 0.058); m.quaternion.setFromRotationMatrix(M.makeBasis(V(0, 1, 0), V(0, 0, -1), V(-1, 0, 0))); root.add(m); root.updateMatrixWorld(true); this.left.fore.attach(m);
  }
  _screenDraw() {
    const x = this.scr, P = this.game.player; if (!x) return; const d = P.depth.toFixed(1), air = Math.ceil(P.o2 / P.o2Max * 12), key = d + air; if (key === this.scrKey) return; this.scrKey = key; x.fillStyle = '#071012'; x.fillRect(0, 0, 128, 128); x.fillStyle = '#9fe0d6'; x.textAlign = 'center'; x.font = '600 50px system-ui, sans-serif'; x.fillText(d, 64, 66); x.font = '500 17px system-ui, sans-serif'; x.fillStyle = '#5f9b95'; x.fillText('m', 64, 86); for (let i = 0; i < 12; i++) { x.fillStyle = i < air ? (air < 4 ? '#e0602c' : '#9fe0d6') : '#1b2c2e'; x.fillRect(13 + i * 8.6, 98, 6, 13); } this.scrTex.needsUpdate = true;
  }

  /** Hand placements and the finger poses that fit them, solved once. */
  _poses() {
    const R = this.rig, h = (px, py, pz, f, p, side) => ({ p: V(px, py, pz), q: aimHand(...f, ...p, side) }); const T = (this.T = {});
    const TH = [-0.9, -0.6, -0.3, 0, 0.3, 0.6, 0.9], IX = [-0.2, 0, 0.2]; // sideways swings worth trying
    T.grip = h(0.0505, -0.0835, 0.0905, [-0.25, 0.10, -0.96], [-0.96, 0.02, 0.25], -1); T.grip.f = R.grasp(gripSdf, T.grip.p, T.grip.q, -1); R.reach(0, V(-0.0255, -0.050, 0.000), V(-0.0225, -0.052, -0.020), T.grip.p, T.grip.q, -1, T.grip.f, TH, -0.9);
    T.squeeze = new Float32Array(T.grip.f); R.reach(1, V(0.006, -0.0545, -0.0655), V(-0.0105, -0.0550, -0.0665), T.grip.p, T.grip.q, -1, T.grip.f, IX, -0.8, 1.2); R.reach(1, V(0.005, -0.0550, -0.0545), V(-0.0110, -0.0555, -0.0530), T.grip.p, T.grip.q, -1, T.squeeze, IX, -0.8, 1.2);
    // fore-end: the stock rests across the fingers, tips stay below the rubbers
    T.fore = h(-0.1010, -0.0680, -0.4260, [0.72, 0.10, -0.68], [-0.02, 1, 0.10], 1); T.fore.f = R.grasp((p) => Math.min(stockSdf(p), box(p.x, p.y - 0.004, p.z + 0.4, 0.030, 0.0185, 0.45, 0.006)), T.fore.p, T.fore.q, 1); R.reach(0, V(-0.0275, -0.026, -0.505), V(-0.0275, -0.022, -0.525), T.fore.p, T.fore.q, 1, T.fore.f, TH, -0.9);
    // rubbers: a fist round the whole bundle from above, just ahead of the wishbones
    T.band = h(-0.0700, 0.0400, -0.045, [0.93, -0.10, -0.35], [0.05, -1, 0.02], 1); T.band.f = R.grasp((p) => Math.min(box(p.x, p.y - 0.004, p.z, 0.0190, 0.0125, 0.4, 0.010), box(p.x, p.y + 0.0135, p.z, 0.0172, 0.0145, 0.5, 0.007)), T.band.p, T.band.q, 1); R.reach(0, V(-0.030, 0.000, -0.030), V(-0.028, -0.010, -0.045), T.band.p, T.band.q, 1, T.band.f, TH, -0.9);
    // shaft, held like a dart between thumb and fingers while it slides back into the track
    T.shaft = h(-0.075, 0.050, 0.055, [0.66, -0.34, -0.67], [0.50, -0.55, 0.60], 1); T.shaft.f = R.grasp((p) => capsule(p, 0, 0, -0.4, 0, 0, 0.4, 0.0045), T.shaft.p, T.shaft.q, 1);
    T.crank = h(-0.096, 0.026, 0.026, [0.86, -0.32, -0.40], [0.18, -0.90, 0.38], 1); T.crank.f = R.grasp((p) => capsule(p, -0.012, 0, 0, 0.004, 0, 0, 0.0065), T.crank.p, T.crank.q, 1, { ring: { max: [0.9, 1.1, 0.6] }, pinky: { max: [0.8, 1.0, 0.6] } });
    T.knife = { f: R.grasp((p) => box(p.x - 0.041, p.y, p.z + 0.074, Math.max(0.0095, this.knifeW[0] * 0.8), 0.2, 0.0135, 0.008), V(0, 0, 0), new THREE.Quaternion(), 1) }; this.knife.position.set(0.041, 0, -0.074);
    T.fish = { p: V(0, 0, 0), q: new THREE.Quaternion(), f: new Float32Array(JOINTS) }; T.slash = { p: V(0, 0, 0), q: new THREE.Quaternion(), f: T.knife.f };
  }

  /** Fits the left hand to a fish the moment it is caught: the wrist of the tail, or a lobster's back. */
  hold(f) {
    const geo = this.game.assets.models[f.sp].lods[0], L = geo.boundingBox.max.z - geo.boundingBox.min.z, s = f.size, bug = f.sp === 'lobster', T = this.T.fish; // fish space, looking from the diver: x away from the diver, z along the body to the head
    const cuts = outlines(geo, (bug ? [0.05] : f.sp === 'squid' ? [0.1] : [-0.24, -0.26, -0.28, -0.3, -0.32, -0.34, -0.36]).map((u) => u * L)); let H = null; for (const o of cuts) if (o && (!H || o.y1 - o.y0 < H.y1 - H.y0)) H = o; // the narrowest slice is where a hand closes
    const cx = (H.x0 + H.x1) / 2 * s, cy = (H.y0 + H.y1) / 2 * s, hx = (H.x1 - H.x0) / 2 * s, hy = clamp((H.y1 - H.y0) / 2 * s, 0.012, bug ? 0.05 : 0.045); this.held = { at: H.z * s, x: cx, y: cy, bug, big: f.len > 1.3 };
    if (bug) { const rx = clamp(hx, 0.008, 0.045); T.lp = V(-0.085, hy + 0.024, -0.016); T.lq = aimHand(0.95, -0.22, 0.22, 0, -1, 0, 1); T.f = this.rig.grasp((p) => { const e = Math.hypot(p.x / rx, p.y / hy); return e < 1e-4 ? -rx : (e - 1) * Math.min(rx, hy); }, T.lp, T.lq, 1, {}); return; } // from above
    // From below, thumb on the near side. The solid is the real outline of the tail there; fin membranes further out fold in the hand.
    const E = H.p.map(([x, y]) => [x * s - cx, clamp(y * s - cy, -hy, hy)]), sdf = (p) => hull(E, p.x, p.y); let near = -hx; while (near < 0 && hull(E, near, 0.004) > 0) near += 0.002; // where the thumb pad lands
    T.lp = V(-0.074 - Math.max(0, hx - 0.018) * 0.7, -hy - 0.027, -0.022); T.lq = aimHand(0.93, 0.12, 0.34, -0.12, 1, 0.05, 1); const wide = sm(0.022, 0.05, hx);
    for (let i = 0; i < 3; i++) { const d = this.rig.sunk(sdf, T.lp, T.lq, 1); if (d < 0.001) break; T.lp.y -= d; } // the palm rests against it, not in it
    T.f = this.rig.grasp(sdf, T.lp, T.lq, 1, {}); this.rig.reach(0, V(near - 0.0095, mix(0.002, 0.004, wide), 0.006), V(near - mix(0.0075, 0.002, wide), 0.018, 0.014), T.lp, T.lq, 1, T.f, [-0.9, -0.6, -0.3, 0, 0.3, 0.6, 0.9], -0.9);
  }
  /** Where the fish must be so that the held part sits in the hand; camera space. */
  fishAnchor(out, t, big) { const o = sm(0, 1, t); return out.set(big ? -0.20 : -0.17, big ? -0.20 : -0.155, big ? -0.56 : -0.50).add(c.set(-0.22 * o, -0.62 * o, 0.22 * o)); }

  _go(name, d) { const L = this.L; if (L.name === name) return; if (!L.name) L.t = 1; else { L.from.p.copy(L.p); L.from.q.copy(L.q); L.from.f.set(L.f); L.t = 0; } L.name = name; L.d = d; }
  _onGun(T, x, y, z) { const o = this.L.to; o.p.copy(T.p); o.p.x += x; o.p.y += y; o.p.z += z; o.p.applyQuaternion(this.m.group.quaternion).add(this.m.group.position); o.q.copy(this.m.group.quaternion).multiply(T.q); o.f.set(T.f); }

  update(dt) {
    const G = this.gun, g = this.game, P = g.player, w = this.w, S = this.sp, t = g.time.now, m = this.m, st = G.state; const hooked = st === 'hooked', reload = st === 'reloading', sl = P.slashT >= 0, show = G.show, u = reload ? this._loadU(sl || !!show) : 0, wait = reload && this.wait;
    if (st === 'flying' && this.was !== 'flying') { S.vz += 2.9; S.vr += 5.2; S.vx += (Math.random() - 0.5) * 1.1; S.tr = 1; this.shotT = 0; this.swingV += 9; } this.was = st; this.shotT += dt;
    // ---- pose weights
    w.wall = damp(w.wall, sm(1.65, 0.6, this._room(P.aimK)), 7, dt); w.aim = damp(w.aim, reload ? 0 : P.aimK, 16, dt); w.run = damp(w.run, st !== 'reloading' && !hooked && !show && !sl ? sm(0.35, 0.95, P.kick) * (1 - P.aimK) : 0, 6, dt); w.load = damp(w.load, reload && !wait ? sm(0, 0.16, u) * sm(1.0, 0.80, u) : 0, 18, dt); w.low = damp(w.low, show || sl ? 1 : 0, sl ? 13 : 7, dt); w.reel = damp(w.reel, hooked ? 1 : 0, 6, dt);
    const k = w.aim, air = g.god ? 0 : clamp((0.2 - P.o2 / P.o2Max) / 0.2, 0, 1) * (P.under ? 1 : 0), effort = Math.max(air, w.load * sm(0.40, 0.66, u) * sm(0.78, 0.68, u) * 0.6), calm = 1 - k * 0.75;
    // ---- gun: weighted sum of placements, then springs and noise
    this.at.copy(HIP.p).lerp(AIM.p, k); this.rot.set(mix(HIP.r[0], AIM.r[0], k), mix(HIP.r[1], AIM.r[1], k), mix(HIP.r[2], AIM.r[2], k)); this._mix(RUN, w.run); const tuck = w.wall * (1 - w.load) * (1 - w.low) * (1 - 0.6 * w.reel); this._mix(WALL, tuck * (1 - 0.85 * k)); this._mix(LOW, w.low); this._mix(LOAD, w.load);
    const n = Math.max(1, Math.ceil(dt / 0.008)), h = dt / n; for (let i = 0; i < n; i++) { S.vz += (-S.z * 210 - S.vz * 17) * h; S.z += S.vz * h; S.vr += (-S.r * 190 - S.vr * 15) * h; S.r += S.vr * h; S.vx += (-S.x * 170 - S.vx * 14) * h; S.x += S.vx * h; this.swingV += (-this.swing * 260 - this.swingV * 7) * h; this.swing += this.swingV * h; }
    this.lag.x = damp(this.lag.x, clamp(-P.look.x * 0.016, -0.07, 0.07), 9, dt); this.lag.y = damp(this.lag.y, clamp(P.look.y * 0.013, -0.05, 0.05), 9, dt); const X = this.lag.x, Y = this.lag.y, sp = P.vel.length(), bob = Math.min(1, sp / 3) * (0.35 + 0.65 * calm), br = Math.sin(P.breath * 6.2832), ph = P.phase; this.drift.lerp(a.copy(P.vel).applyQuaternion(this.camQ(c4).invert()), 1 - Math.exp(-5 * dt)); // the gun trails behind the swimmer
    this.at.x += X * (0.5 + 0.5 * calm) + Math.sin(ph) * 0.0085 * bob + Math.sin(t * 0.71) * 0.0016 * calm + Math.sin(ph) * 0.02 * w.run + S.x * 0.01 - this.drift.x * 0.006 * calm; this.at.y += Y * (0.5 + 0.5 * calm) + Math.sin(ph * 2) * 0.0065 * bob + br * 0.0028 * calm + Math.sin(t * 1.13) * 0.0012 * calm - this.drift.y * 0.007 * calm; this.at.z += S.z * 0.55 + tuck * 0.20 * k - this.drift.z * 0.006;
    this.rot.x += Y * 1.3 + S.r * 0.36 * (1 - k * 0.55) + br * 0.004 * calm + Math.sin(ph * 2 + 0.8) * 0.010 * bob + Math.sin(ph) * 0.03 * w.run; this.rot.y += -X * 1.5 + Math.sin(t * 0.53) * 0.004 * calm + Math.sin(ph + 0.6) * 0.010 * bob + S.x * 0.12; this.rot.z += -X * 2.1 + Math.sin(ph) * 0.022 * bob + S.x * 0.2;
    if (w.reel > 0.01 && G.fish) { // the line pulls the muzzle round to the fish and shakes the gun
      a.copy(G.fish.pos).sub(P.pos).applyQuaternion(q.copy(g.camera.quaternion).invert()); const l = a.length() || 1; this.toFish.lerp(a.multiplyScalar(1 / l), Math.min(1, dt * 7)); const run = G.run > 0 ? 1 : 0; w.tug = damp(w.tug, G.tension * 0.7 + run * 0.4, 10, dt); }
    else w.tug = damp(w.tug, 0, 7, dt);
    if (w.reel > 0.01) { const T = w.tug, j = Math.sin(t * 33) * 0.6 + Math.sin(t * 51.7) * 0.4, yw = clamp(Math.atan2(-this.toFish.x, Math.max(0.35, -this.toFish.z)), -0.42, 0.5), pt = clamp(Math.atan2(this.toFish.y, Math.max(0.35, -this.toFish.z)), -0.34, 0.34); this.rot.y += (yw * 0.75 - 0.02) * w.reel; this.rot.x += (pt * 0.75 + 0.06) * w.reel + j * 0.010 * T; this.rot.z += j * 0.012 * T; this.at.x += -0.035 * w.reel; this.at.y += 0.022 * w.reel + j * 0.0016 * T; this.at.z += (0.05 - T * 0.075) * w.reel; }
    if (effort > 0.01) { const e = effort * (0.6 + 0.4 * Math.sin(t * 2.3)); this.at.x += (Math.sin(t * 58) + Math.sin(t * 43.3)) * 0.0011 * e; this.at.y += (Math.sin(t * 51.1) + Math.sin(t * 67.7)) * 0.0011 * e; this.rot.x += Math.sin(t * 47) * 0.0042 * e; this.rot.y += Math.sin(t * 39) * 0.0042 * e; }
    const gun = m.group; gun.position.copy(this.at); gun.quaternion.setFromEuler(E.set(this.rot.x, this.rot.y, this.rot.z));
    // ---- moving parts
    S.tr = Math.max(0, S.tr - dt * 3.4); const tr = sm(0, 0.35, S.tr); m.trigger.rotation.x = -0.30 * tr; this.spin = damp(this.spin, hooked ? (G.reeling && this.L.name === 'crank' ? 11 : G.run > 0 ? -26 : 0) : 0, 9, dt); this.crank += this.spin * dt; m.drum.rotation.x = -this.crank;
    const nb = m.look.bands; for (let i = 0; i < 4; i++) { const pull = sm(0.42, 0.66, u), hook = sm(0.66, 0.74, u); this.stretch[i] = st === 'ready' ? 1 : wait && u < 0.7 ? Math.max(0, this.stretch[i] - dt / 0.06) : reload ? Math.min(1, this._pull(i, pull) + (1 - this._pull(i, 1)) * hook) : Math.max(0, 1 - this.shotT / 0.055); } m.setBands(this.stretch, st === 'ready' ? 0 : this.swing * 0.4);
    const slide = reload ? sm(0.13, 0.32, u) : 1; m.spear.visible = st === 'ready' || (reload && u > 0.075); m.spear.position.z = reload ? -0.33 * (1 - slide) - 0.004 * Math.sin(sm(0.30, 0.36, u) * Math.PI) : 0; m.wrap.visible = st === 'ready' || (reload && u > 0.80); m.tip.visible = m.flyingTip.visible = !!g.boom;
    // ---- right hand: on the grip, index squeezing
    const R = this.R, T = this.T; R.p.copy(T.grip.p).applyQuaternion(gun.quaternion).add(gun.position); R.q.copy(gun.quaternion).multiply(T.grip.q); for (let i = 0; i < JOINTS; i++) R.f[i] = mix(T.grip.f[i], T.squeeze[i], i > 2 && i < 6 ? tr : 0) ; this.right.elbow.set(0.30 - 0.06 * k, -0.52, 0.10 - 0.04 * w.load); this.right.set(R.p, R.q, R.f);
    // ---- left hand
    this._screenDraw(); const L = this.L, O = L.to, load = 1.35 - m.level * 0.12;
    if (sl) this._go('slash', 0.07); else if (show && show.t < 1.55 && this.held) this._go('fish', 0.16); else if (reload && u < (this.u0 === PULL ? 0 : 0.36)) this._go('shaft', 0.11 * load); else if (reload && u < 0.77) this._go('band', 0.09 * load); else if (hooked && G.fightT > 0.12) this._go('crank', 0.2); else this._go('fore', this.L.name === 'band' ? 0.17 * load : 0.26);
    let arc = 0; if (L.name === 'fore') { this._onGun(T.fore, 0, 0, 0); arc = -0.05; } else if (L.name === 'shaft') { this._onGun(T.shaft, 0, 0, -0.50 + m.spear.position.z); arc = -0.03; } else if (L.name === 'band') { const z = m.hookZ(nb - 1, sm(0.42, 0.66, u)); this._onGun(T.band, 0, 0.004, z); arc = 0.02; }
    else if (L.name === 'crank') { const an = this.crank, r = m.knobR; this._onGun(T.crank, REEL.x - 0.0265, REEL.y + Math.cos(an) * r, REEL.z - Math.sin(an) * r); }
    else if (L.name === 'fish') this._onFish(show.f, O); else if (L.name === 'slash') this._slash(clamp(P.slashT / 0.55, 0, 1), O);
    L.t = Math.min(1, L.t + dt / Math.max(0.02, L.d)); const s = sm(0, 1, L.t); if (s >= 1) { L.p.copy(O.p); L.q.copy(O.q); L.f.set(O.f); } else { L.p.lerpVectors(L.from.p, O.p, s); L.p.y += Math.sin(s * Math.PI) * arc; L.q.slerpQuaternions(L.from.q, O.q, s); const open = Math.sin(s * Math.PI) * 0.35; for (let i = 0; i < JOINTS; i++) L.f[i] = mix(L.from.f[i], O.f[i], s) * (i < 15 ? 1 - open : 1); }
    this.left.elbow.set(-0.30, -0.46, 0.02); if (L.name === 'band' || L.name === 'shaft') this.left.elbow.set(-0.34, -0.36, 0.06); else if (L.name === 'slash') { const e = sm(0.14, 0.34, P.slashT / 0.55); this.left.elbow.set(mix(-0.36, -0.10, e), mix(-0.50, -0.80, e), mix(-0.04, -0.34, e)); } /* the forearm comes up from the bottom edge, not across the picture */ this.left.set(L.p, L.q, L.f); const ku = sl ? P.slashT / 0.55 : 0; this.knife.visible = ku > 0.12 && ku < 0.97; this.knife.scale.y = mix(0.35, 1, sm(0.10, 0.22, ku)); // drawn and sheathed below the frame
  }
  /** Free water ahead of the diver, along the view and out to where the spear tip would be with the gun held out. */
  _room(k) {
    const W = this.game.world, P = this.game.player; let r = 9, h = W.ray(P.pos, a.copy(P.pos).addScaledVector(P.dir, 1.7), 0.17); if (h >= 0) r = h * 1.7;
    h = W.ray(P.pos, a.set(0.096 * (1 - k), mix(-0.122, -0.07, k), -1.62).applyQuaternion(this.camQ(c4)).add(P.pos), 0.16); return h >= 0 ? Math.min(r, h * 1.62) : r;
  }
  _mix(o, x) { if (x < 1e-3) return; const r = this.rot; this.at.lerp(o.p, x); r.set(mix(r.x, o.r[0], x), mix(r.y, o.r[1], x), mix(r.z, o.r[2], x)); }
  /** Stretch of rubber i while the hand drags them all back together. */
  _pull(i, k) { const m = this.m, n = m.look.bands - 1, z = m.hookZ(n, k), a0 = m.hookZ(i, 0), a1 = m.hookZ(i, 1); return clamp((z - a0) / (a1 - a0), 0, Math.min(1, k * 4)); }

  /** Loading as it is shown. Letting go half-way (knife, a catch) snaps the rubbers back, so the hand pulls them again; the picture then
   *  hurries to finish with the real clock, which only pauses. */
  _loadU(busy) {
    const r = this.gun.reload; if (r < this.lastR) this.u0 = this.ur = 0; this.lastR = r; const u = this.u0 + (r - this.ur) * (1 - this.u0) / Math.max(1e-3, 1 - this.ur); this.wait = busy; if (!busy) return u; if (r !== this.ur) { this.ur = r; this.u0 = u > 0.32 && u < 0.74 ? PULL : u; } return this.u0;
  }

  /** Knife: down to the sheath, up on the left, then the edge leads across the centre line with the point reaching forward, and away below the frame. */
  _slash(u, O) {
    let i = 1; while (i < CUT.length - 1 && u > CUT[i].u) i++; const A = CUT[i - 1], B = CUT[i], C = CUT[Math.max(0, i - 2)], D = CUT[Math.min(CUT.length - 1, i + 1)], k = clamp((u - A.u) / (B.u - A.u), 0, 1);
    for (const x of ['p', 'b', 'e']) { const o = x === 'p' ? O.p : x === 'b' ? b : c; for (const y of XYZ) o[y] = hermite(A[x][y], B[x][y], (B[x][y] - C[x][y]) / (B.u - C.u || 1), (D[x][y] - A[x][y]) / (D.u - A.u), B.u - A.u, k); }
    b.normalize(); c.addScaledVector(b, -c.dot(b)).normalize(); a.crossVectors(c, b); O.q.setFromRotationMatrix(M.makeBasis(a, b, c.negate())); O.f.set(this.T.knife.f); // hand space: blade along the thumb, edge along the knuckles
  }
  _onFish(f, O) {
    const H = this.held, T = this.T.fish, cam = this.camQ(q2); a.copy(f.dir).applyQuaternion(c4.copy(cam).invert()).normalize(); // fish frame in camera space: z to the head, x away from the diver
    b.set(0, 1, 0).addScaledVector(a, -a.y).normalize(); c.crossVectors(b, a); M.makeBasis(c, b, a); q.setFromRotationMatrix(M); q.multiply(q3.setFromAxisAngle(Zp, f.roll)); O.p.set(H.x, H.y, H.at).applyQuaternion(q).add(c.copy(f.pos).sub(this.game.player.pos).applyQuaternion(c4)); O.q.copy(q).multiply(T.lq); O.p.add(c.copy(T.lp).applyQuaternion(q)); O.f.set(T.f); const l = Math.hypot(O.p.x + 0.2, O.p.y + 0.25, O.p.z); if (l > 0.72) O.p.sub(c.set(-0.2, -0.25, 0)).multiplyScalar(0.72 / l).add(c);
  }
  /** The camera as it will be drawn this frame: the gun updates before the camera does. */
  camQ(o) { const P = this.game.player; return o.setFromEuler(E.set(P.pitch, P.yaw, P.roll)); }

  /** Spear tip in camera space. */
  tipLocal(o) { return o.set(0, 0, TIP).applyQuaternion(this.m.group.quaternion).add(this.m.group.position); }
  muzzleWorld(o) { return o.copy(MUZZLE).applyMatrix4(this.m.group.matrixWorld); }
}
