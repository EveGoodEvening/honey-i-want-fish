// The fishing boat: floats on the swell, solid to swimmers, ladder + anchor line, dressed deck, gulls, and the menu cameras around it.
// Boat space: +x bow, +z starboard, y = 0 at the water line; the deck lies at DECK, the diver boards at LADDER and jumps from beside it.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { injectWater, WATER } from '../gfx/water.js';
import { HULL } from '../gfx/Surface.js';

const v = new THREE.Vector3(), q = new THREE.Vector3(), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), ONE = new THREE.Vector3(1, 1, 1);
export const DECK = 0.57, LADDER = new THREE.Vector3(-4.62, 1.04, 1.86), BOX = new THREE.Vector3(-3.3, DECK, 1.2);
// the dead megalodon alongside: centre, roll towards the hull, tail (over the bow) higher than the head
const TOW = { x: 0.6, y: 0.36, z: -4.6, roll: 0.42, pitch: 0.028 };
const SINK = 0.13; // how far below its own zero line the hull settles
// what lies on deck: [node, x, y, z, turn]
const DRESS = [['ladder', LADDER.x, LADDER.y, LADDER.z, 0], ['fishbox', BOX.x, DECK, BOX.z, 0.06], ['ice', BOX.x, DECK, BOX.z, 0.06], ['rack', -2.95, DECK, -1.32, 0], ['tank', -3.215, DECK + 0.085, -1.32, 0], ['valve', -3.215, DECK + 0.085, -1.32, 0.4], ['boot', -3.215, DECK + 0.085, -1.32, 0], ['tank', -2.95, DECK + 0.085, -1.32, 1], ['valve', -2.95, DECK + 0.085, -1.32, -0.5], ['pony', -2.685, DECK + 0.085, -1.32, 0], ['bucket', -5.45, DECK, 1.2, 0.7], ['coil', -4.05, DECK, -1.15, 2.1], ['thermos', -2.36, DECK, -0.98, 1.2]];

export class BoatScene {
  constructor(game) { this.game = game; this.pos = new THREE.Vector3(0, 0, 0); this.g = new THREE.Group(); this.g.name = 'boat'; game.scene.add(this.g); this.heading = 0.35; this.sail = 0; this.glow = { value: 0 }; }
  build() {
    const g = this.game, A = g.assets.models.boat; A.material.side = THREE.DoubleSide; A.material.roughness = 0.55; this._paint(A.material, A.lods[0].boundingBox.min.y + 1.9); for (const geo of A.lods) unrig(geo); const m = new THREE.LOD(); A.lods.forEach((geo, i) => { const x = new THREE.Mesh(geo, A.material); x.castShadow = x.receiveShadow = true; m.addLevel(x, i ? 45 : 0); }); this.g.add(m); const bb = A.lods[0].boundingBox; this.half = new THREE.Vector3((bb.max.x - bb.min.x) / 2, 0, (bb.max.z - bb.min.z) / 2); this.draft = bb.min.y; m.position.y = -bb.min.y - 1.9; /* keel depth */ m.updateMatrix(); this.outline(0, A.lods[1] ?? A.lods[0], m.matrix);
    const rope = (this.rope = new THREE.MeshStandardMaterial({ color: 0xc9b98a, roughness: 0.95 })); this._dress();
    const anc = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 1, 6), rope); g.scene.add(anc); this.anchor = anc; this.moveTo(0, 0);
    const lamp = (this.lamp = new THREE.PointLight(0xffc98a, 0, 30, 1.8)); lamp.position.set(-1, 4.2, 0); this.g.add(lamp);
    const F = g.assets.models.buoy; if (F) { this.buoy = new THREE.Mesh(F.lods[0], F.material); this.buoy.castShadow = true; g.scene.add(this.buoy); }
    if (g.assets.gear?.gull) this.gulls = new Gulls(g, g.assets.gear);
  }
  /** Two things the scan lacks at arm's length: grain in the deck boards, and a light behind the dark blue panes. */
  _paint(m, base) {
    const glow = this.glow, y0 = { value: base }; m.onBeforeCompile = (s) => {
      injectWater(s); s.uniforms.uGlow = glow; s.uniforms.uY0 = y0; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vB; varying vec3 vBn;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvB = position; vBn = normal;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vB; varying vec3 vBn; uniform float uGlow, uY0; float bh(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); } float bn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(bh(i), bh(i+vec2(1,0)), f.x), mix(bh(i+vec2(0,1)), bh(i+vec2(1,1)), f.x), f.y); }`)
        .replace('#include <map_fragment>', `#include <map_fragment>
  float nearK = smoothstep(7., 1.5, length(vViewPosition)); vec3 lin = diffuseColor.rgb; { float y = vB.y - uY0 - .13, n = bn(vec2(vB.x + vB.z, vB.y) * vec2(2.3, .7)) * .22, wet = smoothstep(.34 + n, .10 + n * .5, y) * step(2.2, max(abs(vB.z) * 1.35, abs(vB.x) * .36)); diffuseColor.rgb *= mix(1., .40, wet); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.012, .020, .012), wet * smoothstep(.10, -.05, y) * .75); } // the hull is wet, and weedy, where the sea keeps washing it
  if (nearK > 0.) { bool up = abs(vBn.y) > .75; vec2 g = up ? vB.xz * vec2(1., 1.) : abs(vBn.x) > .7 ? vB.yz : vB.xy; float wood = up ? smoothstep(.02, .09, lin.r - lin.b) : 0.; float row = floor(g.y / .118), y = fract(g.y / .118); // caulked boards run fore and aft
    float gr = bn(vec2(g.x * 3.1 + row * 7., g.y * 95.)) * .6 + bn(vec2(g.x * 11. + row * 3., g.y * 260.)) * .4, wear = bn(g * 23.) * .6 + bn(g * 71.) * .4;
    diffuseColor.rgb *= mix(1., mix(.80 + .40 * wear, (.66 + .62 * gr) * (.86 + .28 * bh(vec2(row, 3.))) * mix(.34, 1., smoothstep(0., .045, y) * smoothstep(1., .955, y)), wood), nearK); }`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n { vec3 w = vec3(vB.x, vB.y - uY0, abs(vB.z)); float pane = max(smoothstep(.075, .035, max(lin.r, max(lin.b, lin.g))), smoothstep(1.2, 1.7, (lin.b + .0015) / (lin.r + .0015)) * smoothstep(.10, .05, lin.g)) * step(abs(vBn.y), .5) * step(1.75, w.y) * step(w.y, 2.9) * step(-1.45, w.x) * step(w.x, 3.9) * step(w.z, 1.75); totalEmissiveRadiance += vec3(1., .40, .11) * pane * uGlow * (.45 + .75 * bn(vec2(vB.x + vB.z, vB.y) * vec2(1.9, 2.6))) * mix(.8, 1.15, fract(vB.y * .5)); }`);
    }; m.customProgramCacheKey = () => 'boat';
  }
  /** Everything loose on deck in one mesh (one atlas); a boat without the kit keeps a bare deck. */
  _dress() {
    const K = this.game.assets.gear; if (!K) return; const geo = mergeGeometries(DRESS.map(([n, x, y, z, a]) => K[n].clone().applyMatrix4(M.compose(v.set(x, y, z), Q.setFromEuler(E.set(0, a, 0)), ONE)))); const m = (this.dress = new THREE.Mesh(geo, K.material)); m.castShadow = m.receiveShadow = true; this.g.add(m);
  }
  /** The day's catch, laid out for the look over the rail: small ones on the ice, long ones on the boards. Returns where the biggest lies. */
  lay(items) {
    this.unlay(); const G = (this.catch = new THREE.Group()), A = this.game.assets.models; let n = 0, big = 0; for (const { sp } of [...items].sort((a, b) => b.kg - a.kg)) {
      const S = A[sp]; if (sp === 'megalodon' || !S?.lods) continue; const geo = S.lods[0], b = geo.boundingBox, L = b.max.z - b.min.z, w = b.max.x - b.min.x; if (n > 9) break; const m = new THREE.Mesh(geo, (this.wet ??= {})[sp] ??= wet(S.material)); m.castShadow = m.receiveShadow = true; const bug = sp === 'lobster';
      if (L > 1.3) { m.position.set(-4.0 + big * 0.12, DECK + w * 0.5, -0.78 + big * 0.5); m.rotation.set(0, -Math.PI / 2 + 0.12, Math.PI / 2, 'YXZ'); big++; if (big > 2) continue; }
      else { const row = n % 5, up = (n / 5) | 0; m.position.set(BOX.x + (n % 2 ? 0.05 : -0.04), DECK + 0.25 + w * 0.42 + up * 0.075 + (L > 0.9 ? 0.07 : 0), BOX.z - 0.17 + row * 0.085 + up * 0.03); m.rotation.set(0.04 * (n % 3 - 1), (n % 2 ? 1 : -1) * (Math.PI / 2 - 0.16 + 0.11 * (n % 3)), bug ? 0 : Math.PI / 2 * (n % 2 ? 1 : -1), 'YXZ'); n++; } G.add(m);
    } this.g.add(G); return big ? 'big' : 'box';
  }
  unlay() { if (this.catch) { this.g.remove(this.catch); this.catch = null; } }
  /** The dead megalodon, towed the way it is done: tail first, lashed to the port bow, the head trailing past the stern. Blown up and rolled a little
   *  towards the hull, so eye, gills and jaw line show on the open side and the stalk of the tail stays clear of the water. toDeck: rolled the other way, for the man on deck. */
  trophy(on, toDeck = false) {
    if (this.meg && this.meg.toDeck !== toDeck) this.trophy(false, this.meg.toDeck); if (!on) { if (this.meg) { const p = this.meg; this.g.remove(p.mesh, p.ropes); p.ropes.geometry.dispose(); p.mat.dispose(); p.mat.userData.depth.dispose(); this.meg = null; this.outline(1, null); } return; } if (this.meg) return;
    const g = this.game, p = (this.meg = g.pred.spawn('megalodon', v.set(0, 0, 0))), L = p.S.len, m = p.mesh; g.pred.list.pop(); g.scene.remove(m); this.g.add(m); m.position.set(TOW.x, TOW.y, TOW.z); p.toDeck = toDeck; m.rotation.set(toDeck ? -TOW.roll : TOW.roll, -Math.PI / 2, TOW.pitch, 'ZXY'); m.visible = true; m.updateMatrix(); p.uni.uSwim.value.set(0, 0, 0.10, 0.42); p.uni.uAct.value.set(0, 0.5, -0.4, 0); p.uni.uWound.value = 0.22; p.mat.color.setRGB(0.84, 0.92, 1.0);
    const R = [], P = (x, y, z) => new THREE.Vector3(x, y, z), tie = (a, b, sag) => { const pts = []; for (let i = 0; i <= 10; i++) { const k = i / 10; pts.push(P(0, 0, 0).lerpVectors(a, b, k).setY(a.y + (b.y - a.y) * k - Math.sin(k * Math.PI) * sag)); } R.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 18, 0.026, 6)); };
    const geo = m.levels[0].object.geometry, at = geo.attributes.position; for (const [u, rx, rz, turns] of [[-0.345, 5.6, -1.0, 3], [-0.13, 2.7, -1.95, 1], [0.19, -4.9, -2.0, 1]]) { // turns round the body where it really is, then up to the rail
      let y0 = 9, y1 = -9, x1 = 0; for (let i = 0; i < at.count; i++) { if (Math.abs(at.getZ(i) - u * L) > 0.22) continue; const X = Math.abs(at.getX(i)), Y = at.getY(i); if (X > L * 0.13 || (Y > 0 && X < 0.12 && u > -0.2)) continue; x1 = Math.max(x1, X); y0 = Math.min(y0, Y); y1 = Math.max(y1, Y); }
      const cy = (y0 + y1) / 2, ry = (y1 - y0) / 2, bx = 0.10 * Math.abs(0.5 - u - 0.3) * (0.5 - u - 0.3) * L * 0.62; for (let k = 0; k < turns; k++) { const pts = []; for (let i = 0; i < 28; i++) { const a = i / 28 * Math.PI * 2; pts.push(P(bx + Math.cos(a) * (x1 + 0.025), cy + Math.sin(a) * (ry + 0.025), u * L + Math.sin(a) * 0.05 + k * 0.075).applyMatrix4(m.matrix)); } R.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true), 48, 0.03, 6, true)); }
      const rail = this._rail(P(rx, 1.05 + Math.max(0, rx - 1) * 0.19, rz)); let to = P(bx + x1 * 0.30, cy + ry * 0.95, u * L).applyMatrix4(m.matrix); if (toDeck) for (let i = 0, d = 1e9; i < 24; i++) { const a = i / 24 * Math.PI * 2, e = P(bx + Math.cos(a) * x1, cy + Math.sin(a) * ry, u * L).applyMatrix4(m.matrix), w = e.distanceToSquared(rail); if (e.y > rail.y - 0.25 && w < d) { d = w; to = e; } } tie(rail, to, 0.10); }
    p.ropes = new THREE.Mesh(mergeGeometries(R), this.rope); for (const r of R) r.dispose(); p.ropes.castShadow = true; this.g.add(p.ropes); this.outline(1, m.levels[1].object.geometry, m.matrix);
  }
  /** Nearest point of the hull itself, so a rope ends on wood. */
  _rail(p) { const m = this.g.children.find((o) => o.isLOD), A = m.levels[0].object.geometry.attributes.position; let d = 9; for (let i = 0; i < A.count; i++) { v.fromBufferAttribute(A, i).add(m.position); if (v.y < p.y - 0.25) continue; const e = v.distanceTo(p); if (e < d) { d = e; q.copy(v); } } return p.copy(q); }
  /** Writes the distance to a mesh's outline at the water line into the map the sea reads (Surface uHull): channel 0 hull, 1 what is tied alongside. */
  outline(ch, geo, at) {
    const [W, H] = [128, 96], u = this.game.surface.u.uHull, D = (this.sdf ??= new Uint16Array(W * H * 2).fill(THREE.DataUtils.toHalfFloat(99))), N = 128, lo = new Float32Array(N).fill(99), hi = new Float32Array(N).fill(-99), sx = 2 * HULL[0] / N;
    if (geo) { const P = geo.attributes.position, I = geo.index.array, w = (i, o) => o.fromBufferAttribute(P, i).applyMatrix4(at), T = [v, q, new THREE.Vector3()]; for (let i = 0; i < I.length; i += 3) { for (let k = 0; k < 3; k++) { w(I[i + k], T[k]); T[k].y -= SINK; } for (let k = 0; k < 3; k++) { const a = T[k], b = T[(k + 1) % 3]; if (a.y * b.y > 0) continue; const s = a.y / (a.y - b.y || 1), z = a.z + (b.z - a.z) * s, c = ((a.x + (b.x - a.x) * s + HULL[0]) / sx) | 0; if (c < 0 || c >= N) continue; lo[c] = Math.min(lo[c], z); hi[c] = Math.max(hi[c], z); } } let a = 0, b = N - 1; while (a < b && hi[a] < lo[a]) a++; while (b > a && hi[b] < lo[b]) b--; for (let i = a + 1; i < b; i++) if (hi[i] < lo[i]) { let n = i; while (hi[n] < lo[n]) n++; const k = 1 / (n - i + 1); lo[i] = lo[i - 1] + (lo[n] - lo[i - 1]) * k; hi[i] = hi[i - 1] + (hi[n] - hi[i - 1]) * k; } } // widest cut per station, gaps between coarse vertices bridged
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const x = ((i + 0.5) / W - 0.5) * 2 * HULL[0], z = ((j + 0.5) / H - 0.5) * 2 * HULL[1]; let d = 99; for (let c = 0; c < N; c++) { if (hi[c] < lo[c]) continue; const dx = Math.max(0, Math.abs(x - ((c + 0.5) * sx - HULL[0])) - sx / 2), dz = Math.max(lo[c] - z, z - hi[c]); d = Math.min(d, dx > 0 ? Math.hypot(dx, Math.max(0, dz)) : dz); } D[(j * W + i) * 2 + ch] = THREE.DataUtils.toHalfFloat(d); }
    if (!u.value) { const t = (u.value = new THREE.DataTexture(D, W, H, THREE.RGFormat, THREE.HalfFloatType)); t.minFilter = t.magFilter = THREE.LinearFilter; } u.value.needsUpdate = true;
  }
  /** Under way towards the sun, or back at anchor. */
  voyage(on) { this.sail = on ? 2.6 : 0; this.anchor.visible = !on; if (this.buoy) this.buoy.visible = !on; const s = this.game.weather.air; this.heading = on ? Math.atan2(-s.z, s.x) + 0.16 : 0.35; this.game.surface.u.uWakeK.value = on ? 1 : 0; }
  /** Anchors at a mission's site. */
  moveTo(x, z) { this.pos.set(x, this.pos.y, z); this.g.position.x = x; this.g.position.z = z; const y = this.game.world.height(x + 7, z + 3), L = Math.abs(y) + 0.4; this.anchor.scale.y = L; this.anchor.position.set(x + 5.9, y / 2 - 0.4, z - 1.2); }
  update(dt) {
    const s = this.game.surface, t = this.game.time.now, w = this.game.weather.name; const c = Math.cos(this.heading), n = Math.sin(this.heading); if (this.sail) { this.pos.x = this.g.position.x += c * this.sail * dt; this.pos.z = this.g.position.z -= n * this.sail * dt; } s.u.uWake.value.set(this.pos.x, this.pos.z, c, -n);
    const h = (x, z) => s.height(this.pos.x + x * c + z * n, this.pos.z - x * n + z * c); const f = h(4.5, 0), b = h(-4.5, 0), l = h(0, 2), r = h(0, -2); const y = (f + b + l + r) / 4; this.pos.y = this.g.position.y = y * 0.8 - SINK; this.g.rotation.set(Math.atan2(l - r, 4) * -0.55 + Math.sin(t * 0.7) * 0.012, this.heading, Math.atan2(f - b, 9) * 0.75, 'YXZ'); this.lamp.intensity = this.game.night ? 55 : w === 'dusk' || w === 'storm' ? 22 : 0; this.glow.value = (this.game.night ? 0.55 : w === 'dusk' ? 0.9 : w === 'storm' ? 0.5 : w === 'morning' ? 0.12 : 0) * (0.94 + 0.06 * Math.sin(t * 7.3) * Math.sin(t * 2.1)); if (this.buoy) { { const x = this.pos.x - 9, z = this.pos.z + 11; this.buoy.position.set(x, s.height(x, z) - 0.35, z); } this.buoy.rotation.set(Math.sin(t * 0.9) * 0.1, 0, Math.cos(t * 0.7) * 0.12); }
    this.gulls?.update(dt, this);
  }
  /** Hull as an ellipsoid in boat space. */
  collide(p, r) { const c = Math.cos(-this.heading), n = Math.sin(-this.heading); const X = p.x - this.pos.x, Z = p.z - this.pos.z; v.set(X * c + Z * n, p.y - this.g.position.y, -X * n + Z * c); q.set(this.half.x * 0.98 + r, 1.95 + r, this.half.z * 0.96 + r); if (v.y > 1.4) return false; const e = Math.hypot(v.x / q.x, Math.max(-1, v.y < 0 ? v.y / q.y : 0), v.z / q.z); if (e >= 1 || e < 1e-3) return false; if (v.y < -1.1) v.y = -Math.sqrt(Math.max(0, 1 - (v.x / q.x) ** 2 - (v.z / q.z) ** 2)) * q.y; else { const k = 1 / Math.max(1e-3, Math.hypot(v.x / q.x, v.z / q.z)); v.x *= k; v.z *= k; } p.set(v.x * c - v.z * n + this.pos.x, v.y + this.g.position.y, v.x * n + v.z * c + this.pos.z); return true; }
  near(p) { return Math.hypot(p.x - this.pos.x, p.z - this.pos.z) < 9.5 && p.y > -4.2; }
  /** Slow drone-like cameras. title: drifts round the stern quarter and back · order: off the bow · ending: rises from the fin to a wide shot. */
  shot(cam, t, mode) {
    const sun = this.game.weather.air, back = Math.atan2(sun.z, sun.x) + Math.PI, H = this.game.surface; let fov = 42; cam.up.set(0, 1, 0);
    if (mode === 'ending') {
      const k = THREE.MathUtils.smootherstep(t, 0, 46), R = 15 + k * 22.5, a = back + 0.86 - k * 0.62, x = this.pos.x + Math.cos(a) * R, z = this.pos.z + Math.sin(a) * R; cam.position.set(x, Math.max(H.height(x, z) + 0.9, 2.6 + k * 13.5) + Math.sin(t * 0.4) * 0.1, z); cam.lookAt(v.set(this.pos.x, 1.2 + k * 1.2, this.pos.z).addScaledVector(q.set(sun.x, 0, sun.z).normalize(), k * 9)); fov = 46;
    } else {
      const o = mode === 'order', a = o ? back + 2.15 + Math.sin(t * 0.03) * 0.12 : back - 0.10 + Math.sin(t * 0.05) * 0.15, R = o ? 15 : 21 + Math.cos(t * 0.05) * 1.4; const x = this.pos.x + Math.cos(a) * R, z = this.pos.z + Math.sin(a) * R; const s = H.height(x, z); cam.position.set(x, Math.max(1.15, s + 0.75) + (o ? 1.6 : 0.55 + Math.sin(t * 0.037) * 0.3) + Math.sin(t * 0.21) * 0.15, z); v.set(o ? 1 : -3.2, 2.1, 0); q.set(-Math.sin(a), 0, Math.cos(a)).multiplyScalar(o ? 1.6 : 6.6); cam.lookAt(v.add(q).add(q.set(this.pos.x, 0, this.pos.z)));
    } if (Math.abs(cam.fov - fov) > 0.01) { cam.fov = fov; cam.updateProjectionMatrix(); }
  }
}
/** The two starboard wires cross the way to the ladder at neck height: unhooked while divers are out. */
const WIRES = [[[-5.25, 2.1, 1.8], [-1.6, 1.4, 0.55]], [[-5.2, 2.37, 1.7], [0.5, 4.2, 0]]].map((w) => new THREE.Line3(...w.map((p) => new THREE.Vector3(p[0], p[1], p[2]))));
function unrig(geo) { const I = geo.index?.array, P = geo.attributes.position; if (!I || geo.userData.unrigged) return; geo.userData.unrigged = true; const y0 = geo.boundingBox.min.y + 1.9, near = new Int8Array(P.count); for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i); v.y -= y0; WIRES.forEach((w, k) => { if (w.closestPointToPoint(v, true, q).distanceTo(v) < 0.09) near[i] |= 1 << k; }); } const out = []; for (let i = 0; i < I.length; i += 3) { const [a, b, c] = [I[i], I[i + 1], I[i + 2]]; if (near[a] & near[b] & near[c]) { v.fromBufferAttribute(P, a); q.fromBufferAttribute(P, b); let l = v.distanceTo(q); q.fromBufferAttribute(P, c); l = Math.max(l, v.distanceTo(q)); if (l > 0.5) continue; } out.push(a, b, c); } geo.setIndex(out); }
const wet = (m) => { const o = m.clone(); o.metalness = 0; o.metalnessMap = null; o.roughnessMap = null; o.roughness = 0.32; return o; };

/** A handful of gulls over the stern: one draw, wings bend in the vertex shader, now and then a glide. */
class Gulls {
  constructor(game, K) {
    const n = (this.n = 9), geo = K.gull.clone(), at = (this.at = new THREE.InstancedBufferAttribute(new Float32Array(n), 1)); at.setUsage(THREE.DynamicDrawUsage); geo.setAttribute('aFlap', at); const m = K.material.clone(); m.side = THREE.DoubleSide; m.onBeforeCompile = (s) => { injectWater(s); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aFlap;').replace('#include <begin_vertex>', '#include <begin_vertex>\n{ float w = abs(position.x), o = max(w - .30, 0.); transformed.y += aFlap * (w * .55 + o * .9) - w * w * .10; transformed.x *= 1. - abs(aFlap) * .16; transformed.z -= o * aFlap * .25; }'); }; m.customProgramCacheKey = () => 'gull';
    this.m = new THREE.InstancedMesh(geo, m, n); this.m.frustumCulled = false; this.m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); game.scene.add(this.m); this.game = game;
    this.b = Array.from({ length: n }, (_, i) => ({ r: 5 + i * 2.3 % 11, h: 4.4 + (i * 1.7) % 6.5, a: i * 2.4, w: (i % 3 ? 1 : -1) * (0.30 + (i * 0.37 % 1) * 0.14), p: i * 1.3, x: -5 + (i * 3.1) % 7 }));
  }
  update(dt, boat) {
    const g = this.game, t = g.time.now, day = g.weather.name; this.m.visible = !WATER.uUnder.value && day !== 'night' && (g.state === 'title' || g.state === 'boot' || g.state === 'cine' || g.state === 'ending' || g.state === 'order'); if (!this.m.visible) return; const c = Math.cos(boat.heading), s = Math.sin(boat.heading);
    for (let i = 0; i < this.n; i++) { const b = this.b[i], a = b.a + t * b.w, sq = 0.62, x = b.x + Math.cos(a) * b.r, z = Math.sin(a) * b.r * sq, dx = -Math.sin(a) * b.w, dz = Math.cos(a) * sq * b.w; v.set(boat.pos.x + x * c + z * s, b.h + Math.sin(t * 0.5 + b.p) * 0.7, boat.pos.z - x * s + z * c); q.set(dx * c + dz * s, 0, -dx * s + dz * c); E.set(-Math.cos(t * 0.5 + b.p) * 0.12, Math.atan2(q.x, q.z), -Math.sign(b.w) * 0.42, 'YXZ'); this.m.setMatrixAt(i, M.compose(v, Q.setFromEuler(E), ONE)); const glide = THREE.MathUtils.smoothstep(Math.sin(t * 0.34 + b.p * 2.1), -0.35, 0.25); this.at.array[i] = 0.12 + Math.sin(t * 8.6 + b.p * 5) * 0.62 * glide; }
    this.m.instanceMatrix.needsUpdate = this.at.needsUpdate = true;
  }
}
