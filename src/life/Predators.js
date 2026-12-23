// Sharks and the megalodon. One mesh each, vertex-shader swimming; state machine: patrol → stalk → charge → (bite | miss | deflected) → leave.
import * as THREE from 'three';
import { swimMaterial } from './swim.js';
import { PREDATORS } from '../game/data.js';
import { PLACES, R_WORLD } from '../world/terrain.js';

const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), X = new THREE.Vector3(), Y = new THREE.Vector3(), M = new THREE.Matrix4(), UP = new THREE.Vector3(0, 1, 0);
const clamp = (x, l, h) => Math.min(h, Math.max(l, x)); const damp = (x, y, k, dt) => x + (y - x) * (1 - Math.exp(-k * dt)); const rnd = (l, h) => l + Math.random() * (h - l);
export const PRED_MODELS = ['blacktip', 'mako', 'hammerhead', 'greatwhite', 'megalodon'].map((k) => 'shark/' + k);

// Body spheres from 0.45 L (jaws) back in steps of 0.11 L: radius, and height off the axis. Measured on the meshes (shark_body.py prints SPHERES); `sim.mjs --rules` checks that spears aimed at a head hit it. wing: [x, z, r] of extra spheres along the hammer.
const HAMMER = { r: [0.040, 0.050, 0.060, 0.060, 0.053, 0.037, 0.024, 0.045, 0.045], y: [-0.004, -0.001, 0.004, 0.004, 0.002, 0.002, 0.001, 0.015, 0.015], wing: [[0.045, 0.46, 0.034], [0.078, 0.462, 0.030], [0.108, 0.460, 0.026]] }, BOSS = { r: [0.066, 0.108, 0.118, 0.12, 0.107, 0.079, 0.05, 0.036, 0.045], y: [-0.01, -0.002, 0, -0.001, -0.004, -0.006, -0.004, 0, 0.01] }, MAKO = { r: [0.036, 0.061, 0.073, 0.076, 0.068, 0.051, 0.034, 0.026, 0.045], y: [-0.008, -0.003, 0, 0, 0, 0, 0, 0, 0.01] }, BLACK = { r: [0.03, 0.058, 0.068, 0.066, 0.055, 0.039, 0.024, 0.045, 0.045], y: [-0.003, 0.002, 0.004, 0.004, 0.001, 0.001, 0.001, 0.016, 0.016] }, WHITE = { r: [0.048, 0.079, 0.092, 0.095, 0.084, 0.063, 0.041, 0.03, 0.045], y: [-0.008, -0.002, 0, -0.001, -0.003, -0.004, -0.002, 0, 0.01] };
const shape = (p) => (p.boss ? BOSS : p.kind === 'greatwhite' ? WHITE : p.kind === 'mako' ? MAKO : p.kind === 'blacktip' ? BLACK : HAMMER);
const count = (B) => 9 + (B.wing ? B.wing.length * 2 : 0), W0 = new THREE.Vector3();
/** Centre of sphere i into o, returns its radius in body lengths. 0–8 along the spine in half steps (slim heads had gaps between whole ones), then the wings, left and right in turn. */
const sphere = (p, B, i, o) => {
  const L = p.S.len; o.copy(UP).addScaledVector(p.dir, -p.dir.y).normalize(); if (i < 9) { const j = i | 0, f = i - j, k = f ? j + 1 : j; o.multiplyScalar((B.y[j] + (B.y[k] - B.y[j]) * f) * L).add(p.pos).addScaledVector(p.dir, (0.45 - i * 0.11) * L); return B.r[j] + (B.r[k] - B.r[j]) * f; }
  const w = B.wing[(i - 9) >> 1]; W0.crossVectors(o, p.dir); if (p.roll) W0.multiplyScalar(Math.cos(p.roll)).addScaledVector(o, Math.sin(p.roll)); o.copy(p.pos).addScaledVector(p.dir, w[1] * L).addScaledVector(W0, (i & 1 ? 1 : -1) * w[0] * L); return w[2];
};

/** How squarely the jaws point at the diver, 1 = dead on. */
const ahead0 = (p, P, mouth) => e0.copy(P.pos).sub(mouth).normalize().dot(p.dir), e0 = new THREE.Vector3();

// Spine points a wall is tested at: place along the body and radius, in body lengths.
const SPINE = [[0.43, 0.03], [0.24, 0.075], [0, 0.08], [-0.24, 0.05], [-0.42, 0.02]], s0 = new THREE.Vector3(), s1 = new THREE.Vector3(), n0 = new THREE.Vector3();

export class Predators {
  constructor(game) { this.game = game; this.list = game.predators = []; this.pool = []; this.close = 99; }
  /** Distance from the diver to the nearest skin, for the torch. */
  _close(p, P) { const L = p.S.len, u = clamp(a.copy(P).sub(p.pos).dot(p.dir), -L * 0.4, L * 0.5); return Math.max(0, a.addScaledVector(p.dir, -u).length() - L * 0.09 * Math.sqrt(clamp(2.5 - 5 * u / L, 0, 1))); }

  /** Steers round big solid things (World.keep): bends the wish `w` along their flank before the nose gets there. */
  _skirt(p, w) {
    const L = p.S.len, R = L * (p.boss ? 0.9 : 0.75); for (const k of this.game.world.keep) {
      n0.copy(k.b).sub(k.a); s0.copy(p.pos).addScaledVector(p.dir, L * 0.3).sub(k.a); const t = clamp(s0.dot(n0) / n0.lengthSq(), 0, 1); s0.addScaledVector(n0, -t); const d = s0.length(), near = clamp((k.r + L * (p.boss ? 0.2 : 0.12) + R - d) / R, 0, 1); if (!near || d < 1e-3) continue;
      s0.multiplyScalar(1 / d); const into = w.dot(s0); if (into < 0) { w.addScaledVector(s0, -into * near); s1.crossVectors(UP, s0).normalize(); w.addScaledVector(s1, near * -into * (Math.sign(s1.dot(p.dir)) || p.side)); } w.addScaledVector(s0, near * near * 0.7); // keeps going the way it is already turning
    }
  }
  /** Is there a plate or a crag across the body? A room counts as solid from the gills back: a head may come in at a window, the shark would never get out again. */
  _pierced(p, W) { if (W._indoors(p.pos.x, p.pos.z, p.pos.y)) return true; s0.copy(p.pos).addScaledVector(p.dir, p.S.len * 0.46); s1.copy(p.pos).addScaledVector(p.dir, p.S.len * -0.44); return W.solid(s0, s1) >= 0; }
  /** Room for the whole body on the way to the diver, not only for a line. */
  _clear(p, W, to) { if (W.ray(p.pos, to, 1) >= 0) return false; const r = p.S.len * 0.085; for (let i = 0; i < 4; i++) { n0.crossVectors(UP, p.dir).normalize(); if (i > 1) n0.cross(p.dir); n0.multiplyScalar(i & 1 ? r : -r); if (W.solid(s0.copy(p.pos).add(n0), s1.copy(to).add(n0)) >= 0) return false; } return true; }
  /** Thin steel: the body slides along it and never ends a frame with a plate through it. p.o, p.d hold the pose before the move. */
  _hull(p, W, dt) {
    const L = p.S.len; if (!W.nearWalls(p.pos, L)) return; let nose = 0; for (const [u, r] of SPINE) { s0.copy(p.pos).addScaledVector(p.dir, u * L); s1.copy(s0); if (W.touch(s0, r * L)) { s0.sub(s1); p.pos.add(s0); if (u > 0.2) nose += s0.length(); } }
    const bad = this._pierced(p, W) || W.solid(p.o, p.pos) >= 0;
    if (bad) { // give way: back off the way it came and turn along the side that is free
      const w = Math.min(1, dt * 2.2), back = Math.min(p.sp, 1.6) * dt; p.nudge ??= p.side; let ok = false; for (let i = 0; i < 6 && !ok; i++) { const q = (i & 1 ? -1 : 1) * p.nudge; p.dir.copy(p.d); if (i < 4) p.dir.applyAxisAngle(UP, q * w); p.pos.copy(p.o).addScaledVector(p.dir, i < 2 ? -back : i < 4 ? 0 : i === 4 ? -back : back); ok = !this._pierced(p, W) && W.solid(p.o, p.pos) < 0; if (ok && i < 4) p.nudge = q; } for (let i = 0; i < 10 && !ok && p.jam > 0.6; i++) { n0.randomDirection(); s0.copy(p.o).sub(W.nearKeep(p.o, s1)).normalize().add(n0).normalize(); p.pos.copy(p.o).addScaledVector(s0, dt * 1.8); p.dir.copy(p.d).applyAxisAngle(n0.randomDirection(), w); p.dir.y = clamp(p.dir.y, -0.75, 0.75); p.dir.normalize(); ok = !this._pierced(p, W) && W.solid(p.o, p.pos) < 0; } if (!ok) { p.pos.copy(p.o); p.dir.copy(p.d); } // wedged: wriggles free, outward
      p.vel.multiplyScalar(1 - Math.min(1, dt * 6)); p.sp *= 1 - Math.min(1, dt * 2); p.jam = (p.jam ?? 0) + dt; } else { p.nudge = null; p.jam = Math.max(0, (p.jam ?? 0) - dt); }
    if (p.state === 'charge' && (bad || nose > 0.04)) this._break(p, 3); // rammed the hull: that one is over
    if (p.jam > 3 && p.dist > 9 && W.solid(this.game.player.pos, p.pos) >= 0) { p.jam = 0; for (let i = 0; i < 12; i++) { const q = i * 0.52 + p.phase; s0.set(p.pos.x + Math.cos(q) * 24, 0, p.pos.z + Math.sin(q) * 24); s0.y = Math.min(-3, W.height(s0.x, s0.z) + 5); if (!W.nearWalls(s0, L) && s0.distanceTo(this.game.player.pos) > 20) { p.pos.copy(s0); break; } } } // wedged in a corner nobody sees: it has left
  }

  spawn(kind, pos, home) {
    const g = this.game, S = PREDATORS[kind], A = g.assets.models[kind]; const mat = swimMaterial(A.material, { kind: kind === 'blacktip' || kind === 'hammerhead' ? 'shark' : 'lamnid', L: S.len, rig: A.lods[0].getAttribute('aRig') ? kind : null, wound: true, env: 1.15 }); const mesh = new THREE.LOD(); A.lods.forEach((geo, i) => { const m = new THREE.Mesh(geo, mat); m.customDepthMaterial = mat.userData.depth; m.castShadow = i < 2; m.receiveShadow = true; m.frustumCulled = false; mesh.addLevel(m, [0, 14, 34][i] * Math.min(2.2, S.len / 4)); }); g.scene.add(mesh);
    const p = { kind, S, pos: pos.clone(), vel: new THREE.Vector3(1, 0, 0), dir: new THREE.Vector3(1, 0, 0), hp: S.hp, hpMax: S.hp, boss: !!S.boss, state: 'patrol', t: rnd(3, 8), home: (home ?? pos).clone(), mesh, uni: mat.userData.uni, mat, phase: Math.random() * 6, amp: 0.4, bend: 0, jaw: 0, roll: 0, sp: S.speed, side: Math.random() < 0.5 ? -1 : 1, hits: 0, eye: 0, flare: 0, pec: 0, shake: 0, snap: 0, grip: 0, cool: rnd(4, 10), seen: false, goal: pos.clone(), o: pos.clone(), d: new THREE.Vector3(1, 0, 0), dist: 999, phaseN: 1, rage: 0, dead: 0 }; p.pos.y = Math.max(p.pos.y, g.world.height(p.pos.x, p.pos.z) + S.len * 0.16 + 0.8); this.list.push(p); return p;
  }
  clear() { this.fed = -1; this.close = 99; for (const p of this.list) this._drop(p); this.list.length = 0; }
  _drop(p) { this.game.scene.remove(p.mesh); p.mat.dispose(); p.mat.userData.depth.dispose(); }

  populate(mission) {
    this.clear(); const V = (x, y, z) => new THREE.Vector3(x, y, z); const spots = { blacktip: [V(86, -10, -30), V(92, -14, 40), V(60, -8, 60)], hammerhead: [V(-60, -24, -112), V(12, -26, -150)], greatwhite: [V(-10, -24, -175)], mako: [V(80, -16, 150), V(-20, -20, 165)], megalodon: [V(PLACES.meg[0], -72, PLACES.meg[1])] }; const n = {}; const list = mission ? mission.predators : ['blacktip', 'blacktip', 'mako', 'hammerhead', 'greatwhite']; for (const k of list) { n[k] = n[k] ?? 0; this.spawn(k, spots[k][n[k]++ % spots[k].length]); }
  }

  /** Scripted beat: the lights have been noticed. */
  lure() { const P = this.game.player; const p = this.list.find((q) => q.kind === 'greatwhite') ?? this.list[0]; if (!p || p.state !== 'patrol' || p.lured) return; p.lured = true; if (p.pos.distanceTo(P.pos) > 32) { const W = this.game.world; for (let i = 0; i < 9; i++) { const a0 = P.yaw + Math.PI + (i % 2 ? 1 : -1) * i * 0.28, x = P.pos.x - Math.sin(a0) * 30, z = P.pos.z - Math.cos(a0) * 30, floor = W.height(x, z) + p.S.len * 0.35, y = Math.max(Math.min(P.pos.y + 3, -3), floor); if (y > -2 && i < 8) continue; if (W.nearWalls(s0.set(x, y, z), p.S.len) && i < 8) continue; p.pos.set(x, Math.min(y, -2), z); if (W.ray(P.pos, p.pos, 1.5) < 0) break; } } p.state = 'stalk'; p.cool = 9; p.orb = undefined; }

  /** Keeps the diver out of bodies. */
  push(p, r) { for (const s of this.list) { if (s.dead) continue; const L = s.S.len, B = shape(s); for (let i = 0; i < count(B); i += i < 8 ? 0.5 : 1) { const R = L * sphere(s, B, i, a) + r, d = a.distanceTo(p); if (d < R && d > 1e-4) p.addScaledVector(b.copy(p).sub(a), (R - d) / d); } } }

  hit(p0, p1, rad) {
    let best = null; const d = b.copy(p1).sub(p0), L2 = d.lengthSq() || 1e-9; for (const p of this.list) { if (p.dead) continue; const L = p.S.len, B = shape(p); for (let i = 0; i < count(B); i += i < 8 ? 0.5 : 1) { const r = rad + L * sphere(p, B, i, a); const t = clamp(c.copy(a).sub(p0).dot(d) / L2, 0, 1); c.copy(p0).addScaledVector(d, t); if (c.distanceToSquared(a) < r * r && (!best || t < best.t)) best = { p, t, i: i > 8 ? 0 : Math.round(i) }; } } return best;
  }

  /** A spear landed. Returns the part name for sound/UI. */
  struck(h, dmg, at, v) {
    const g = this.game, p = h.p, S = p.S; let part = h.i <= 1 ? 'brain' : h.i >= 6 ? 'tail' : 'body', k = { brain: 1.7, body: 1, tail: 0.6 }[part];
    if (p.boss) { const head = b.copy(v).normalize().dot(p.dir) < -0.45, mouth = h.i <= 1 && head && p.jaw > 0.35, gill = h.i === 2 || (h.i === 1 && !head); const lv = 1 + g.save.up.gun * 0.12; dmg = p.hpMax * lv * (mouth ? 0.125 : gill ? 0.085 : 0.014); k = 1; part = mouth || gill ? 'brain' : 'body'; g.fx.boom(at); g.events.emit('boom', { pos: at, weak: mouth || gill }); g.player.shake(0.5); if (mouth && p.state === 'charge') this._break(p, 3); else if (!mouth && !gill) g.events.emit('toast', { text: '皮太厚了，打嘴里或者鳃' }); }
    const over = this._wound(p, dmg * k); g.fx.blood(at, p.boss ? 2.2 : 0.9); g.addBlood(0.12); p.rage = Math.min(1, p.rage + 0.3); p.flinch = 0.5; p.shake = Math.max(p.shake, 0.6);
    if (p.boss || over) return part;
    if (p.hp < p.hpMax * (1 - S.courage)) this._flee(p, p.hp <= 0 ? 999 : 55); else if (p.state === 'charge') this._break(p, 3); else { p.cool = 0.6; p.state = 'stalk'; } return part;
  }
  /** All damage goes through here. True when it killed the boss. */
  _wound(p, dmg) { const g = this.game; p.hp -= dmg; p.uni.uWound.value = clamp(1 - p.hp / p.hpMax, 0, 1); if (!p.boss) return false; if (p.hp <= 0) { this._kill(p); return true; } const n = p.hp < p.hpMax * 0.3 ? 3 : p.hp < p.hpMax * 0.65 ? 2 : 1; if (n > p.phaseN) { p.phaseN = n; g.events.emit('boss:phase', { n }); g.events.emit('boss:roar'); this._break(p, 2.2); } return false; }
  _kill(p) { const g = this.game; p.hp = 0; p.dead = 0.001; p.state = 'dead'; g.time.slow = 2.6; g.fx.boom(p.pos); g.fx.blood(p.pos, 5); g.events.emit('boss:dead'); g.hold.push({ sp: 'megalodon', kg: 48000, q: 3 }); g.events.emit('msg', { from: 'me', text: '老婆……家里的锅，到底有多大？' }); g.events.emit('toast', { text: '浮力袋挂上了，它会自己浮上去。回船吧' }); }
  _flee(p, t) { p.state = 'flee'; p.t = t; p.goal.copy(p.pos).sub(this.game.player.pos).setY(-6).normalize().multiplyScalar(130).add(p.pos); this.game.events.emit('shark:flee', { kind: p.kind }); }
  _break(p, t) { if (p.state === 'charge') this.game.events.emit('shark:flee', { kind: p.kind, miss: true }); p.state = 'leave'; p.t = t + rnd(0, 1.5); p.cool = p.boss ? rnd(2.4, 4) / p.phaseN : rnd(7, 13) * (1 - this.game.blood * 0.5); const P = this.game.player.pos; a.copy(p.dir).setY(p.dir.y * 0.3 + (Math.random() - 0.4) * 0.3).normalize(); b.crossVectors(a, UP).multiplyScalar(p.side * 0.7); p.goal.copy(P).addScaledVector(a.add(b).normalize(), p.boss ? 52 : 24); }

  /** Knife: a well-timed slash on a charging shark turns it away. */
  slash(P) { let done = false; for (const p of this.list) { if (p.dead) continue; a.copy(p.pos).addScaledVector(p.dir, p.S.len * 0.44); const d = a.distanceTo(P.pos); if (d < (p.boss ? 9.5 : 4.6) && this.game.world.solid(P.pos, a) < 0 && a.sub(P.pos).normalize().dot(P.dir) > 0.25) { if (p.state === 'charge' || p.state === 'steal') { this._deflect(p); done = true; } else if (d < 2.4) { if (this._wound(p, p.boss ? p.hpMax * 0.004 : 14)) return true; const beaten = !p.boss && (p.state === 'flee' || p.hp < p.hpMax * (1 - p.S.courage)); this.game.fx.blood(a.multiplyScalar(d).add(P.pos), 0.4); if (beaten) this._flee(p, p.hp <= 0 ? 999 : 55); else this._break(p, 2); done = true; } } } return done; }
  _deflect(p) { const g = this.game, P = g.player; p.state = 'leave'; g.events.emit('deflect', { kind: p.kind }); g.time.stop = 0.1; g.time.slow = 0.35; P.shake(p.boss ? 0.9 : 0.6); g.fx.burst(P.pos.clone().addScaledVector(P.dir, 1), 26, 0.4); if (this._wound(p, p.boss ? p.hpMax * 0.02 : 22)) return; b.crossVectors(p.dir, UP).normalize().multiplyScalar(p.side * 5); P.vel.add(b); p.vel.addScaledVector(b, -0.8); p.snap = 0.2; if (!p.boss && p.hp < p.hpMax * (1 - p.S.courage)) this._flee(p, p.hp <= 0 ? 999 : 40); else this._break(p, 3.5); }

  _charge(p) { const g = this.game, P = g.player; p.state = 'charge'; p.t = 0; p.lined = false; p.locked = false; p.near = 1e9; const d = p.pos.distanceTo(P.pos); p.eta = Math.max(0.8, (d - p.S.len * 0.54 - 0.75) / (p.S.charge * 0.85)); g.events.emit('shark:charge', { kind: p.kind, eta: p.eta }); if (p.boss) g.events.emit('boss:roar'); }

  update(dt) {
    const g = this.game, P = g.player, W = g.world, now = g.time.now; this.close = 99; let danger = 0, charging = this.list.filter((p) => p.state === 'charge').length; const prey = g.gun.fish ?? (g.tow ? g.tow.f : null);
    for (let i = this.list.length - 1; i >= 0; i--) {
      const p = this.list[i], S = p.S, L = S.len; const d = (p.dist = p.pos.distanceTo(P.pos)); this.close = Math.min(this.close, this._close(p, P.pos)); p.flinch = Math.max(0, (p.flinch ?? 0) - dt); p.cool -= dt; p.t -= p.state === 'charge' ? 0 : dt; let sp = S.speed, turn = S.turn, jaw = 0, goal = p.goal; const aware = P.under && !P.dying && P.depth > 1.2; const near = g.blood * 60 + 26 + (g.night && P.torch ? 14 : 0) + (P.kick > 0.5 ? 8 : 0);
      if (!p.seen && d < 26 && b.copy(p.pos).sub(P.pos).normalize().dot(P.dir) > 0.5) { p.seen = true; g.events.emit('shark:spot', { kind: p.kind }); }
      if (p.dead) { p.dead += dt; p.vel.multiplyScalar(1 - dt * 0.7); p.vel.y += dt * (p.pos.y < -7 ? 0.35 : -0.3); p.pos.addScaledVector(p.vel, dt); p.roll += (Math.PI - p.roll) * dt * 0.35; p.amp *= 1 - dt; p.jaw = damp(p.jaw, 0.5, 1, dt); if (Math.random() < dt * 6) g.fx.blood(a.copy(p.pos).addScaledVector(p.dir, rnd(-4, 6)), 1.2); this._place(p, dt); continue; }
      switch (p.state) {
        case 'patrol': if (p.t <= 0 || p.pos.distanceTo(goal) < 5) { p.t = rnd(9, 18); const q = Math.random() * 6.283, R = p.boss ? 30 : 34; goal.set(p.home.x + Math.cos(q) * R, 0, p.home.z + Math.sin(q) * R); goal.y = p.boss ? -62 : clamp(W.height(goal.x, goal.z) + rnd(4, 9), -80, -4); if (g.blood > 0.25) goal.lerp(P.pos, 0.6); } sp *= 0.6; if (aware && (d < near || (p.boss && P.pos.x > 78 && P.depth > 14)) && !(p.boss && g.dir && !g.dir.seen) /* its entrance comes first, see Director */) { p.state = 'stalk'; p.cool = p.boss ? 5 : rnd(5, 9) * (1.2 - g.blood); if (p.boss) { g.events.emit('boss:roar'); g.events.emit('msg', { from: 'sys', text: '……有什么东西在下面。' }); } } break;
        case 'stalk': { // circles at the edge of sight, closing in
          const R = p.boss ? 30 - p.phaseN * 3 : clamp(6 + p.cool * 0.9 + L * 0.8, 6, 17); p.orb = (p.orb ?? Math.atan2(p.pos.z - P.pos.z, p.pos.x - P.pos.x)) + dt * p.side * (S.speed * 0.8 / R); a.set(P.pos.x + Math.cos(p.orb) * R, P.pos.y + Math.sin(now * 0.23 + p.phase * 0.01) * R * 0.25 - (p.boss ? 5 : 0), P.pos.z + Math.sin(p.orb) * R); if (p.boss) a.y = Math.max(a.y, W.height(a.x, a.z) + L * 0.3); goal.copy(a); sp = S.speed * (p.boss ? 1.6 : 1) * clamp(p.pos.distanceTo(goal) / 6, 0.7, 1.8); if (p.boss && d > 42) { goal.copy(P.pos); turn *= 3; } if (!aware || d > near + 40) { if (!p.boss || P.depth < 5) { p.state = 'patrol'; p.t = 0; } break; }
          if (prey && !p.boss && !(now < (this.fed ?? -1)) && g.blood > 0.22 && p.pos.distanceTo(prey.pos) < 32 && p.cool < 6 && !this.list.some((q) => q.state === 'steal')) { p.state = 'steal'; p.t = 12; break; }
          if (p.cool <= 0 && charging === 0 && d < (p.boss ? 62 : 32) && d > L * 0.9 + 3 && now - (this.last ?? -9) > (p.boss ? 0.5 : 3)) { const bold = p.boss || g.blood > 0.16 || p.rage > 0 || p.kind === 'greatwhite' || p.kind === 'mako' || Math.random() < 0.3; if (c.copy(P.pos).sub(p.pos).normalize().dot(p.dir) < 0.55) { goal.copy(P.pos); turn *= 1.8; } else if (bold && this._clear(p, W, P.pos)) { this._charge(p); charging++; } else { p.cool = rnd(3, 6); if (Math.random() < 0.4) p.side *= -1; } } break; }
        case 'charge': { p.t += dt; sp = S.charge * clamp(0.45 + p.t * 0.9, 0.45, 1) * (p.boss ? 0.92 + p.phaseN * 0.08 : 1); a.copy(P.pos).addScaledVector(P.vel, clamp(d / S.charge, 0, 0.6)); goal.copy(a); const mouth = b.copy(p.pos).addScaledVector(p.dir, L * 0.43), md = mouth.distanceTo(P.pos); p.eta = Math.max(0, md - L * 0.11 - 0.75) / Math.max(p.sp, S.charge * 0.7); if (p.eta < 0.95 && ahead0(p, P, mouth) > 0.9) p.locked = true; turn = S.turn * (p.locked ? 0.06 : 1.55); jaw = clamp(1.25 - (md - 0.8) / Math.max(L * (p.boss ? 1.1 : 0.8), 3.6), 0, 1); const ahead = c.copy(P.pos).sub(mouth).dot(p.dir); if (W.solid(mouth, P.pos) >= 0) { this.last = now; this._break(p, 3); } /* the diver has put steel or rock between them */ else if (md < L * 0.11 + 0.75) { const amount = S.dmg * (p.boss ? 1 : 1 - (P.hp < 30 ? 0.3 : 0)); g.events.emit('shark:hit', { kind: p.kind }); P.hurt(amount, p.kind, mouth); p.snap = 0.2; p.shake = 1; p.state = 'leave'; this.last = now; this._break(p, 3); } else if (((p.lined ||= ahead > 2) && ahead < -0.6) || md > (p.near = Math.min(p.near, md)) + 4 || p.t > 7) { this.last = now; g.fx.wake?.(mouth); this._break(p, p.boss && p.phaseN > 1 && !p.again ? 0.4 : 2.5); if (p.boss) { p.again = !p.again; if (p.again && p.phaseN > 1) p.cool = 0.4; } } if (!aware && !P.dying) { this._break(p, 3); } break; }
        case 'steal': { if (!prey || prey.gone || p.t <= 0) { p.state = 'stalk'; p.cool = 4; break; } goal.copy(prey.pos); sp = S.charge * 0.62; turn *= 1.8; const m = b.copy(p.pos).addScaledVector(p.dir, L * 0.4), e = m.distanceTo(prey.pos); jaw = clamp(1.4 - e / 3, 0, 1); if (e < 0.7 + L * 0.1 + prey.len * 0.2 && W.solid(m, prey.pos) < 0) { if (g.gun.fish === prey) g.gun.stolen(); else g.stealTow(); p.rage = 0; p.cool = 16; this._break(p, 6); this.fed = now + 150; } break; }
        case 'show': sp = 7.4; break; // crossing overhead, see Director
        case 'leave': sp = S.speed * (p.boss ? 2.6 : 2); if (p.t <= 0 || p.pos.distanceTo(goal) < 4) { p.state = 'stalk'; p.orb = undefined; } break;
        case 'flee': sp = S.charge * 0.7; if (p.hp <= 0 && d > 70) { this._drop(p); this.list.splice(i, 1); continue; } if (p.t <= 0) { p.state = 'patrol'; p.t = 0; p.hp = Math.max(p.hp, p.hpMax * 0.55); p.rage = 0; } break;
      }
      if (p.boss && p.phaseN > 1 && p.state === 'stalk') p.cool -= dt * 0.6;
      // steer: limited turn rate; a charge locks its line for the last second, so a well-timed side kick dodges it
      p.o.copy(p.pos); p.d.copy(p.dir); b.copy(goal).sub(p.pos); const gd = b.length(); b.multiplyScalar(1 / Math.max(gd, 0.01)); if (p.state !== 'charge' && p.state !== 'show') { const w = b.dot(p.dir); this._skirt(p, b); if (b.dot(p.dir) < w - 0.05) turn *= 1.5; } const ground = W.height(p.pos.x + p.dir.x * L * 0.6, p.pos.z + p.dir.z * L * 0.6) + L * 0.16 + 0.5; if (p.pos.y < ground) b.y += clamp((ground - p.pos.y) * 0.5, 0, 1.5); const top = -L * 0.12 - 0.4; if (p.pos.y > top) b.y -= clamp((p.pos.y - top) * 0.8, 0, 2); if (Math.hypot(p.pos.x, p.pos.z) > R_WORLD + 20) b.addScaledVector(c.set(-p.pos.x, 0, -p.pos.z).normalize(), 1.5); b.normalize(); const ang = Math.acos(clamp(b.dot(p.dir), -1, 1)); const py = Math.atan2(p.dir.x, p.dir.z); c.crossVectors(p.dir, b); if (c.lengthSq() < 0.02 && ang > 1) c.copy(UP).multiplyScalar(p.side); if (ang > 1e-4) p.dir.applyAxisAngle(c.normalize(), Math.min(ang, turn * dt)); p.dir.y = clamp(p.dir.y, -0.75, clamp((top - p.pos.y) / (L * 0.5), -0.4, 0.75)); p.dir.normalize(); let dy = Math.atan2(p.dir.x, p.dir.z) - py; dy = Math.atan2(Math.sin(dy), Math.cos(dy)) / Math.max(dt, 1e-3);
      if (p.flinch) sp *= 0.6; p.sp = damp(p.sp, sp, p.state === 'charge' ? 2.6 : 1.4, dt); p.vel.lerp(c.copy(p.dir).multiplyScalar(p.sp), Math.min(1, dt * 3.4)); p.pos.addScaledVector(p.vel, dt); if (p.pos.y > top) p.pos.y += (top - p.pos.y) * Math.min(1, dt * 6); if (p.boss) { let up = 0; for (let k = -1; k < 2; k++) { const u = k * L * 0.35; up = Math.max(up, W.height(p.pos.x + p.dir.x * u, p.pos.z + p.dir.z * u) + L * 0.1 - p.pos.y - p.dir.y * u); } if (up > 0) p.pos.y += up * Math.min(1, dt * 5); } else { a.copy(p.pos).addScaledVector(p.dir, L * 0.25); b.copy(a); if (W.collide(a, L * 0.1)) p.pos.add(a.sub(b).multiplyScalar(0.6)); this._hull(p, W, dt); }
      p.bend = damp(p.bend, clamp(-dy * 0.42, -0.75, 0.75), 4, dt); p.rollT = clamp(-dy * 0.3, -0.5, 0.5); p.roll = damp(p.roll, p.rollT, 3, dt); p.snap = Math.max(0, p.snap - dt); p.jaw = p.snap ? damp(p.jaw, 0, 26, dt) : damp(p.jaw, jaw, jaw > p.jaw ? 7 : 5, dt); const v = p.sp / S.speed; p.amp = damp(p.amp, clamp(0.34 + v * 0.16, 0.3, 0.95), 3, dt); p.phase += dt * (1.6 + p.sp / L * 3.6);
      const bite = (p.state === 'charge' && p.jaw > 0.55) || p.snap ? 1 : 0; p.grip = p.snap ? Math.max(p.grip, p.jaw) : p.state === 'charge' ? p.jaw : damp(p.grip, 0, 7, dt); // the jaws clap shut in a tenth of a second while gums and eyes still hold the bite. The eyes stay black until just before contact, then roll back
      const shut = p.snap || (p.state === 'charge' && p.eta < 0.28) ? 1 : 0; p.eye = damp(p.eye, shut, shut ? 14 : 2.5, dt); p.flare = damp(p.flare, p.jaw > 0.3 ? 1 : 0.16 + 0.12 * Math.sin(now * 1.7 + p.home.x), p.jaw > 0.3 ? 7 : 2, dt); p.pec = damp(p.pec, bite ? -1 : p.state === 'charge' ? -0.45 : 0.12 * Math.sin(p.phase * 0.5), 4, dt); p.shake = Math.max(0, p.shake - dt * 0.85);
      danger = Math.max(danger, p.state === 'charge' ? 1 : p.state === 'stalk' || p.state === 'steal' ? clamp(1.15 - d / 30, 0.25, 0.8) : clamp(0.6 - d / 45, 0, 0.4)); this._place(p, dt);
    }
    g.danger = damp(g.danger, aware2(g) ? danger : 0, 1.6, dt);
  }
  _place(p) { X.crossVectors(UP, p.dir).normalize(); Y.crossVectors(p.dir, X); if (p.roll) { const s = Math.sin(p.roll), co = Math.cos(p.roll); a.copy(X); X.multiplyScalar(co).addScaledVector(Y, s); Y.multiplyScalar(co).addScaledVector(a, -s); } M.makeBasis(X, Y, p.dir); p.mesh.quaternion.setFromRotationMatrix(M); p.mesh.position.copy(p.pos); const U = p.uni; // sharks breathe with the mouth ajar; after a bite they shake their prey, and a big head shakes slowly
    U.uSwim.value.set(p.phase, p.amp, p.bend + Math.sin(p.shake * (p.boss ? 17 : 26)) * p.shake * 0.42, U.uAct && !p.dead ? p.jaw + (1 - p.jaw) * (0.12 + 0.03 * Math.sin(p.phase * 0.31)) : p.jaw); if (U.uAct) { U.uAct.value.set(p.eye, p.flare, p.pec, p.roll * -0.7); U.uGrip.value = p.grip; } p.mesh.visible = p.pos.distanceTo(this.game.camera.position) < 95; }
}
const aware2 = (g) => g.player.under;
