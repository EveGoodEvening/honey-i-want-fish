// Staging between the systems: the jump off the deck, the climb back aboard, the megalodon's entrance and end, the blackout.
// Two kinds of beat. Sequences own the camera (state 'cine', nothing else runs). Moments happen inside a dive and leave the player in
// control, except the boss's last shot, which holds the diver still (`hold`). Everything advances with the simulated frame, so stepN works,
// and a fresh press of Space / click (Esc in a sequence) ends any of it. Screen effects (mask, foam, sheet) live here and fade on real time.
import * as THREE from 'three';
import { aimHand } from '../player/hands.js';
import { WATER } from '../gfx/water.js';
import { DECK, LADDER } from '../world/BoatScene.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), a = V(), b = V(), c = V(), q = new THREE.Quaternion(), q2 = new THREE.Quaternion(), E = new THREE.Euler(0, 0, 0, 'YXZ'), UP = V(0, 1, 0), M = new THREE.Matrix4();
const clamp = (x, l, h) => Math.min(h, Math.max(l, x)), sm = (l, h, x) => { x = clamp((x - l) / (h - l), 0, 1); return x * x * (3 - 2 * x); }, damp = (x, y, k, dt) => x + (y - x) * (1 - Math.exp(-k * dt)), mix = (x, y, k) => x + (y - x) * k;
const wrap = (x) => Math.atan2(Math.sin(x), Math.cos(x));

// Eye paths in boat space: [seconds, x, y, z, heading, pitch]; heading in degrees, 0 = over the bow, 90 = starboard.
const EYE = DECK + 1.62, SX = -4.1, LX = LADDER.x;
const ENTRY = [[0, -4.9, EYE, -0.62, 6, -0.20], [0.55, -4.86, EYE, -0.5, 14, -0.17], [1.35, -4.55, EYE, 0.1, 52, -0.16], [1.95, -4.22, EYE, 0.95, 84, -0.42], [2.4, SX, EYE + 0.16, 1.5, 90, -0.62], [2.75, SX, EYE + 0.45, 1.86, 90, -0.55], [3.1, SX, EYE + 0.43, 1.96, 90, -0.80]], JUMP = 3.1;
const BOARD = [[0, LX, 0.06, 2.62, -90, 0.32], [0.9, LX, 1.12, 2.6, -90, 0.06], [1.55, LX, 2.25, 2.42, -88, -0.22], [2.05, LX + 0.02, 2.62, 1.75, -72, -0.5], [2.6, LX + 0.12, 2.2, 1.0, -22, -0.5], [3.2, -4.3, 1.86, 0.86, 16, -0.74], [4.7, -4.24, 1.74, 0.9, 19, -0.82]];
const LOOK = { box: [], big: [[2.6, LX + 0.1, 2.25, 1.0, -62, -0.55], [3.2, -4.4, 2.05, 0.75, -78, -0.72], [4.7, -4.3, 1.95, 0.72, -74, -0.78]], meg: [[2.7, LX + 0.25, 2.34, 0.4, -112, -0.30], [3.5, -3.8, 2.42, -0.95, -112, -0.32], [4.6, -3.55, 2.44, -1.05, -96, -0.32], [5.9, -3.5, 2.48, -1.0, -66, -0.20], [7.4, -3.45, 2.52, -0.9, -52, -0.12]] };
// which rung or rail each hand holds, from when: [seconds, y, 0 rung / 1 rail]
const GRIP = { left: [[-1, 0.07, 0], [0.30, 0.61, 0], [0.92, 1.36, 1], [1.5, 1.8, 1]], right: [[-1, 0.34, 0], [0.62, 0.88, 0], [1.22, 1.62, 1]] };

/** Smooth path through keys at uneven times. */
function track(K, t, o) {
  let i = 1; while (i < K.length - 1 && t > K[i][0]) i++; const A = K[i - 1], B = K[i], P = K[Math.max(0, i - 2)], N = K[Math.min(K.length - 1, i + 1)], h = B[0] - A[0], k = clamp((t - A[0]) / h, 0, 1), s = k * k, u = s * k;
  for (let j = 1; j < 6; j++) { const m0 = P === A ? 0 : (B[j] - P[j]) / (B[0] - P[0]), m1 = N === B ? 0 : (N[j] - A[j]) / (N[0] - A[0]); o[j] = (2 * u - 3 * s + 1) * A[j] + (u - 2 * s + k) * h * m0 + (3 * s - 2 * u) * B[j] + (u - s) * h * m1; } return o;
}
const yawOf = (deg) => -Math.PI / 2 - deg * Math.PI / 180, K = [0, 0, 0, 0, 0, 0];

export class Director {
  constructor(game) { this.game = game; this.run = null; this.t = 0; this.hold = false; this.mask = 0; this.sheet = 0; this.foam = 0; this.hush = 0; this.dim = 0; this.seen = false; this.gunOn = false; this.gx = this.gy = 0; game.events.on('boss:dead', () => { const p = game.predators.find((x) => x.boss); if (p && game.state === 'dive') this.bossDead(p); }); }
  /** Drops whatever is playing: a new dive, the title. */
  stop() { this.game.busy = false; /* the climb locks the gun until the galley; leaving early must not */ this.show = this.dead = null; this.run = null; this.done = null; this.hold = false; this.gunOn = false; this.hush = this.dim = 0; this.mask = this.sheet = this.foam = 0; this._grip(false); this._life(true); this.game.boatScene.unlay(); if (this.game.weather.w) this.game.surface.u.uAmp.value = this.game.weather.w.amp; }
  /** Big animals near the surface stand still while a sequence runs: out of the picture. */
  _life(on) { for (const a of this.game.ambient.list) a.o.visible = on; }
  skip() { if (this.run) this.quit = true; }
  _begin(run, done) { this.run = run; this.done = done; this.t = 0; this.quit = false; this.gx = this.gy = 0; this.pv = null; }
  _end() { const f = this.done; this.run = this.done = null; this.quit = false; f?.(); }
  /** A fresh press; presses made before the beat began do not count. */
  _pressed(after = 0.35) { const I = this.game.input, p = I.hit('up') | I.hit('fire') | I.hit('use'); return this.quit || (p && this.t > after); }

  /** Camera from boat space, tilting with the hull, plus a little free looking. */
  _pose(cam, dt, sway = 0.6) {
    const g = this.game, B = g.boatScene, I = g.input, s = 0.0021 * g.settings.sens; this.gx = clamp(damp(this.gx - I.dx * s, 0, 0.6, dt), -0.6, 0.6); this.gy = clamp(damp(this.gy - I.dy * s * (g.settings.invertY ? -1 : 1), 0, 0.6, dt), -0.4, 0.4);
    B.g.updateMatrixWorld(); cam.position.set(K[1], K[2], K[3]); B.g.localToWorld(cam.position); q.setFromEuler(E.set(0, B.heading, 0)).slerp(B.g.quaternion, sway); cam.quaternion.copy(q).multiply(q2.setFromEuler(E.set(K[5] + this.gy, yawOf(K[4]) + this.gx, 0))); const f = g.settings.fov; if (Math.abs(cam.fov - f) > 0.01) { cam.fov = f; cam.updateProjectionMatrix(); }
    const P = g.player, y0 = P.yaw, p0 = P.pitch; E.setFromQuaternion(cam.quaternion); P.pos.copy(cam.position); P.yaw = E.y; P.pitch = E.x; P.roll = E.z; if (this.pv && dt > 0) { P.look.x = damp(P.look.x, clamp(-wrap(P.yaw - y0) / dt, -3, 3), 10, dt); P.look.y = damp(P.look.y, clamp(-(P.pitch - p0) / dt, -3, 3), 10, dt); } this.pv = true; P.vel.set(0, 0, 0); const C = Math.cos(P.pitch); P.dir.set(-Math.sin(P.yaw) * C, Math.sin(P.pitch), -Math.cos(P.yaw) * C); WATER.uTorch.value = 0; g.torch.intensity = 0; P.torchK = 0;
  }

  // ---- 1. off the boat
  entry(done) { const g = this.game; this._begin(this._entry, done); this.mask = 1; this.gunOn = true; this.step = 0; this._life(false); g.setState('cine'); g.events.emit('cine', { name: 'entry' }); }
  _entry(dt, cam) {
    const g = this.game, t = (this.t += dt); if (this._pressed()) return this._splash();
    if (t < JUMP) { track(ENTRY, t, K); const w = sm(0.6, 1.0, t) * sm(2.9, 2.5, t); K[2] -= Math.abs(Math.sin((t - 0.7) * 4.6)) * 0.035 * w; K[4] += Math.sin(t * 4.6) * 0.5 * w; const n = t < 0.75 ? 0 : ((t - 0.7) * 4.6 / Math.PI | 0) + 1; if (n !== this.step && t < 2.8) { this.step = n; g.events.emit('cine:step', {}); } }
    else { const u = t - JUMP; K[1] = SX; K[2] = EYE + 0.43 + 0.55 * u - 4.9 * u * u; K[3] = 1.96 + 1.75 * u; K[4] = 90; K[5] = mix(-0.80, -0.55, sm(0, 0.6, u)); if (u - dt <= 0) g.events.emit('cine:leap', {}); }
    this._pose(cam, dt, t < JUMP ? 0.6 : 0); const v = g.gun.vm; v.update(dt); if (t > JUMP) { const u = sm(0, 0.35, t - JUMP); v.m.group.position.y += 0.05 * u; }
    if (cam.position.y < g.surface.height(cam.position.x, cam.position.z) + 0.12) this._splash();
  }
  _splash() { const W = this.game.weather.w; this.mask = 1; this.foam = 1.15; this.foamL = clamp(0.22 + (W.sky[1] + W.sun[1] * 0.1) * 0.75, 0.10, 1); this.gunOn = false; this._life(true); this._end(); }

  // ---- 2. back aboard
  aboard(done) {
    const g = this.game, meg = g.hold.some((x) => x.sp === 'megalodon'); this._begin(this._aboard, done); this.mask = 1; this.sheet = 1.1; g.player.wet = 0.7; this.gunOn = true; this._grip(true); this._life(false); if (meg) { g.boatScene.trophy(true, true); g.surface.u.uAmp.value = Math.min(0.6, g.weather.w.amp); } /* calm water in the lee of that body */ const kind = meg ? 'meg' : g.boatScene.lay(g.hold); this.path = kind === 'box' ? BOARD : [...BOARD.slice(0, 4), ...LOOK[kind]]; this.len = this.path.at(-1)[0]; this.step = 0; g.setState('cine'); g.events.emit('cine', { name: 'aboard' });
  }
  _aboard(dt, cam) {
    const g = this.game, t = (this.t += dt); if ((this._pressed() || t > this.len - 0.35) && this.done) { const f = this.done; this.done = null; f(); } // the picture goes on while the screen fades; stop() ends it
    track(this.path, t, K); const climb = sm(1.7, 1.4, t); K[2] += Math.sin(t * 7.6) * 0.035 * climb; K[4] += Math.sin(t * 3.8) * 1.6 * climb; K[2] -= Math.sin(sm(2.0, 2.9, t) * Math.PI * 2) * 0.03; const n = t < 1.5 ? (t / 0.4) | 0 : t > 2.3 ? 9 : 5; if (n !== this.step) { this.step = n; g.events.emit('cine:step', { rung: n < 9 }); }
    this._pose(cam, dt, 0.8); this.sheet = Math.max(0, 1.1 - t * 0.42); g.player.wet = clamp(0.75 - t * 0.22, 0, 1); const h = g.gun.vm; for (const s of ['left', 'right']) this._hand(h[s], GRIP[s], s === 'left' ? 1 : -1, t); h.root.visible = t < 2.5;
  }
  /** Bare hands on the ladder: the gun hangs on his back. */
  _grip(on) { const v = this.game.gun?.vm; if (!v) return; v.m.group.visible = !on; v.root.visible = true; if (!on || this.pose) return; const R = v.rig, tube = (p) => Math.hypot(p.x, p.z) - 0.0185, tread = (p) => Math.max(Math.abs(p.y) - 0.013, Math.abs(p.z) - 0.036); this.pose = {}; for (const s of [1, -1]) { const r0 = { p: V(0.0 * s, 0.040, 0.092), q: aimHand(0, -0.32, -1, 0.05 * s, -1, 0.3, s) }, r1 = { p: V(-0.034 * s, 0.0, 0.082), q: aimHand(0.30 * s, 0.05, -1, 1, 0, 0.3 * s, s) }; r0.f = R.grasp(tread, r0.p, r0.q, s); r1.f = R.grasp(tube, r1.p, r1.q, s); this.pose[s] = [r0, r1]; } }
  _hand(arm, G, side, t) {
    let i = 0; while (i < G.length - 1 && t > G[i + 1][0]) i++; const at = (j, o) => { const [, y, rail] = G[j], P = this.pose[side][rail]; o.set(LX + (rail ? -0.21 : -0.125) * side, y, LADDER.z + 0.155).add(P.p); return P; }; // boat space, looking inboard = camera axes
    const B = at(i, a), k = i ? sm(0, 0.30, t - G[i][0]) : 1; let A = B; if (k < 1) { A = at(i - 1, b); a.lerpVectors(b, a, k); a.z += Math.sin(k * Math.PI) * 0.09; } q.slerpQuaternions(A.q, B.q, k);
    q2.setFromEuler(E.set(K[5] + this.gy, yawOf(K[4]) + this.gx, 0)).invert(); a.sub(c.set(K[1], K[2], K[3])).applyQuaternion(q2); q.premultiply(q2); const gone = sm(1.95, 2.35, t); a.y -= gone * 0.7; const F = (this.f ??= new Float32Array(20)); for (let j = 0; j < 20; j++) F[j] = mix(A.f[j], B.f[j], k) * (1 - (j < 15 ? 0.45 : 0) * Math.sin(k * Math.PI)); arm.elbow.set(-0.30 * side, -0.62, 0.10); arm.set(a, q, F);
  }

  // ---- 3. the megalodon
  /** Before its first hunt it crosses overhead, between the diver and the light. */
  _watch(dt) {
    const g = this.game, P = g.player, p = g.predators.find((x) => x.boss); if (!p) return; if (this.show) return this._reveal(p, dt);
    if (this.seen || p.dead || P.dying || p.state !== 'patrol' || !P.under || P.depth < 11 || P.pos.x < 74) return; this.seen = true; this.t = 0; const W = g.world, S = WATER.uSunDir.value;
    // Across the bright patch as he sees it: towards the sun, but no more than 65 degrees off his view; from the side with more open water, high enough to clear the rock.
    const y = -5.4, az = P.yaw + clamp(wrap(Math.atan2(-S.x, -S.z) - P.yaw), -1.13, 1.13), R = clamp((P.depth + y) * Math.hypot(S.x, S.z) / S.y, 3.5, 9.5), f = a.set(-Math.sin(az), 0, -Math.cos(az)), r = b.set(-f.z, 0, f.x), clear = (s) => { let m = 99; for (let k = -36; k <= 44; k += 8) { const x = P.pos.x + f.x * R + r.x * k * s, z = P.pos.z + f.z * R + r.z * k * s; m = Math.min(m, y - W.height(x, z)); } return m; }, s = clear(1) >= clear(-1) ? 1 : -1;
    p.pos.copy(P.pos).addScaledVector(f, R + 2).addScaledVector(r, 37 * s); p.pos.y = y - 1.2; p.goal.copy(P.pos).addScaledVector(f, R - 1.5).addScaledVector(r, -62 * s); p.goal.y = y; p.dir.copy(p.goal).sub(p.pos).normalize(); p.sp = 7.4; p.vel.copy(p.dir).multiplyScalar(7.4); p.state = 'show'; p.seen = true; p.roll = 0; this.show = { p, push: 0 }; g.events.emit('boss:show', {});
  }
  _reveal(p, dt) {
    const g = this.game, P = g.player, S = this.show, t = (this.t += dt), I = g.input; this.hush = Math.min(1, t / 1.1); this.dim = sm(0.5, 3, t); a.copy(p.pos).sub(P.pos); const d = a.length();
    // A nudge, not a grip: it fades the moment the mouse disagrees.
    const mouse = Math.abs(I.dx) + Math.abs(I.dy); S.push = damp(S.push, mouse > 2 ? 0 : 1, mouse > 2 ? 12 : 0.9, dt); const yw = wrap(Math.atan2(-a.x, -a.z) - P.yaw), pt = Math.asin(clamp(a.y / d, -1, 1)) - P.pitch, k = S.push * sm(0.8, 2.4, t) * (d < 34 ? 1 : 0.4); P.yaw += clamp(yw * 0.9, -0.6, 0.6) * k * dt; P.pitch += clamp(pt * 1.1, -0.55, 0.55) * k * dt; if (d < 16) P.shake(0.16 * (1 - d / 16) + 0.05);
    const past = c.copy(p.dir).dot(b.copy(P.pos).sub(p.pos)) < -30; if (past || t > 13 || p.state !== 'show' || P.depth < 3) { this.show = null; if (p !== S.p) return; if (p.state === 'show') { p.state = 'stalk'; p.cool = 5; p.orb = undefined; } g.events.emit('boss:roar'); g.events.emit('msg', { from: 'sys', text: '……有什么东西在下面。' }); }
  }
  /** The end of it: the whole animal, once, slowly. The diver is held and safe; then the view flies back to his eyes. */
  bossDead(p) {
    const g = this.game, P = g.player; if (this.show) this.show = null; this.hold = true; this.t = 0; this.quit = false; g.input.clear(); const W = g.world, L = p.S.len; this.eye = V().copy(P.pos); a.copy(P.pos).sub(p.pos).setY(0); const base = Math.atan2(a.z, a.x); let best = -1e9; this.orb = null; // a side with room, near where the diver already is
    for (const da of [0, 0.5, -0.5, 1, -1, 1.6, -1.6]) for (const h of [-3.5, 0.5, 4]) { const x = p.pos.x + Math.cos(base + da) * L * 0.95, z = p.pos.z + Math.sin(base + da) * L * 0.95, y = p.pos.y + h; let room = Math.min(3, y - W.height(x, z) - 1.2) - Math.abs(da) * 0.7 - (h > 0 ? 0.8 : 0); if (W.ray(b.set(x, y, z), p.pos, 0.6) >= 0) room -= 5; if (room > best) { best = room; this.orb = [base + da, h]; } }
    this.dead = p; this.len = 6.2; this.from = { p: P.pos.clone(), q: g.camera.quaternion.clone(), fov: g.camera.fov };
  }
  _final(dt, cam) {
    const g = this.game, p = this.dead, P = g.player, t = (this.t += dt), L = p.S.len; if (this._pressed(0.8)) this.t = Math.max(t, this.len - 0.7); const T = this.t, k = sm(0, 1.5, T) * (1 - sm(this.len - 0.9, this.len, T)), an = this.orb[0] + (T - 2) * 0.055; if (T >= this.len) { this.hold = false; this.dead = null; g.input.clear(); return; }
    a.set(p.pos.x + Math.cos(an) * L * (1.0 - 0.02 * T), p.pos.y + this.orb[1], p.pos.z + Math.sin(an) * L * (1.0 - 0.02 * T)); a.y = Math.max(a.y, g.world.height(a.x, a.z) + 0.8); M.lookAt(a, b.copy(p.pos).addScaledVector(UP, 0.6), UP); q.setFromRotationMatrix(M); q2.setFromEuler(E.set(P.pitch, P.yaw, 0)); const F = T < 3 ? this.from.q : q2; cam.position.lerpVectors(P.pos, a, k); cam.quaternion.slerpQuaternions(F, q, k); const f = mix(this.from.fov, 44, k); cam.fov = f; cam.updateProjectionMatrix(); WATER.uTorch.value *= 1 - k; g.torch.intensity *= 1 - k; g.gun.view.visible = k < 0.02;
  }

  // ---- 4. running out: the gun sinks, one hand goes up for the light and gives up
  _drown(dt) {
    const g = this.game, P = g.player, v = g.gun.vm, k = P.dying; if (this._pressed(-1) && k > 0.25 && this.fresh) P.dying = 1; this.fresh = !g.input.held.up && !g.input.held.fire; const drop = sm(0.02, 0.5, k), grp = v.m.group; grp.position.y -= drop * 0.62; grp.position.z += drop * 0.12; a.copy(v.R.p); a.y -= drop * 0.66; v.right.set(a, v.R.q, v.R.f);
    const up = sm(0.06, 0.5, k), limp = sm(0.60, 1, k), s = Math.sin(g.time.now * 5.2) * 0.012 * (1 - limp); a.set(mix(-0.16, -0.045, up) - limp * 0.05, mix(-0.42, 0.055, up) - limp * 0.34 + s, mix(-0.30, -0.50, up) + limp * 0.05); q.copy(aimHand(0.10 - limp * 0.35, 0.86 - limp * 0.7, -0.50 - limp * 0.4, 0.55, 0.25, -0.80, 1, q2)); const F = (this.f ??= new Float32Array(20)); for (let i = 0; i < 5; i++) { const curl = 0.10 + 0.07 * i * 0.5 + limp * 0.42 + Math.sin(g.time.now * 3 + i) * 0.03; F[i * 3] = i ? curl * 0.7 : -0.1; F[i * 3 + 1] = i ? curl : 0.1; F[i * 3 + 2] = curl * 0.6; F[15 + i] = [0, 0.16, 0.04, -0.09, -0.22][i] * (1 - limp); } v.left.elbow.set(-0.20, -0.55, -0.12); v.knife.visible = false; if (k > 0.02) { b.copy(v.L.p); const w = sm(0.02, 0.22, k); a.lerpVectors(b, a, w); q.slerp(v.L.q, 1 - w); for (let i = 0; i < 20; i++) F[i] = mix(v.L.f[i], F[i], w); } v.left.set(a, q, F);
  }

  /** After player and gun, before the frame is drawn. raw: unslowed seconds. */
  update(raw, dt, cam) {
    const g = this.game, dive = g.state === 'dive'; if (g.state === 'cine' && this.run) this.run(dt, cam); else if (dive && dt > 0) { if (this.hold) this._final(raw, cam); else if (g.player.dying) this._drown(dt); else if (g.boom) this._watch(dt); }
    const now = g.state === 'dive'; if (g.state !== 'cine') { this.foam = Math.max(0, this.foam - raw * (this.foam > 0.8 ? 0.75 : 0.95)); if (now && this.foam < 0.75) this.mask = Math.max(0, this.mask - raw * 0.75); if (!now && g.state !== 'pause') this.mask = 0; this.sheet = 0; if (!this.show) { this.hush = Math.max(0, this.hush - raw * 0.9); this.dim = Math.max(0, this.dim - raw * 0.5); } }
  }
  /** Writes the screen effects. */
  post(P) { const g = this.game, k = g.state === 'dive' ? g.player.dying : 0; P.mask = this.mask < 0.02 ? 0 : this.mask; P.sheet = this.sheet; P.foam = this.foam < 0.03 ? 0 : this.foam; P.foamL = this.foamL ?? 1; P.exposure *= 1 - 0.26 * this.dim; if (this.dim || this.dimmed) { g.post.vol.u.uRays.value = g.weather.w.rays * (1 - 0.93 * this.dim); for (const p of g.predators) if (p.boss) { p.mat.color.setScalar(1 - 0.8 * this.dim); p.uni.uShade.value = 1 - 0.62 * this.dim; } this.dimmed = this.dim > 0; } /* fewer rays in front of a darker silhouette; the body also shades the water it is seen through */ if (g.state === 'ending') { P.exposure *= 0.74; P.sat = 1.34; P.vignette = 0.5; P.tint.set(1.05, 0.98, 0.94); } if (k) P.tunnel = sm(0.12, 1, k) * 0.95; }
}
