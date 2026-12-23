// All catchable and ambient fish: one InstancedMesh per species and LOD, individual brains on the CPU.
import * as THREE from 'three';
import { swimMaterial } from './swim.js';
import { GEAR, SPECIES } from '../game/data.js';
import { rng, R_WORLD, PLACES } from '../world/terrain.js';

const LEN = { redseabream: 0.62, crimsonbream: 0.4, sevenband: 1.05, hkgrouper: 0.5, redgrouper: 0.45, bluefin: 2.1, amberjack: 1.15, knifejaw: 0.55, mackerel: 0.4, sardine: 0.2, squid: 0.55, lobster: 0.55, moray: 1.3, lionfish: 0.35, parrot: 0.6, wrasse: 0.28, trevally: 0.65, barracuda: 0.6 };
const KIND = { squid: 'squid', moray: 'eel', bluefin: 'tuna', amberjack: 'tuna', trevally: 'tuna' };
const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), M = new THREE.Matrix4();
export const FISH_MODELS = Object.keys(LEN).map((k) => 'fish/' + k);

export class Fish {
  constructor(game) { this.game = game; this.list = []; this.kinds = {}; this.schools = []; this.r = rng(99); this.sph = new THREE.Sphere(); }

  build() {
    for (const k of Object.keys(LEN)) {
      const A = this.game.assets.models[k]; const still = k === 'lobster'; const mat = swimMaterial(A.material, { kind: KIND[k] ?? 'fish', L: LEN[k], instanced: true, env: still || k === 'moray' || k === 'lionfish' ? 1 : /sardine|mackerel|bluefin|amberjack|trevally|barracuda/.test(k) ? 2 : 1.4 }); if (k === 'squid') mat.color.setScalar(0.32); const cap = k === 'sardine' ? 900 : 140;
      const lods = A.lods.map((g, i) => { const geo = g.clone(); const at = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4); at.setUsage(THREE.DynamicDrawUsage); geo.setAttribute('aSwim', at); const m = new THREE.InstancedMesh(geo, mat, cap); m.customDepthMaterial = mat.userData.depth; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.frustumCulled = false; m.count = 0; m.castShadow = i < 2; m.receiveShadow = true; this.game.scene.add(m); return { m, at }; }); this.kinds[k] = { lods, L: LEN[k], cap };
    }
  }

  spawn(sp, pos, o = {}) { const r = this.r, S = SPECIES[sp]; const s = o.size ?? 0.85 + r() ** 1.5 * 0.4; const f = { sp, S, pos: pos.clone(), vel: new THREE.Vector3(r() - 0.5, 0, r() - 0.5).normalize().multiplyScalar(S.speed * 0.3), dir: new THREE.Vector3(0, 0, 1), size: s, kg: S.kg * s ** 3, len: LEN[sp] * s, hp: S.hp * s, home: (o.home ?? pos).clone(), yaw: o.yaw ?? r() * 6.28, state: 'idle', t: r() * 5, phase: r() * 6.28, amp: 0.3, bend: 0, alarm: 0, school: o.school ?? null, seed: r(), goal: pos.clone(), stamina: 1, roll: 0, hooked: false, dead: false, gone: false, quiet: 0 }; f.dir.copy(f.vel).normalize(); this.list.push(f); return f; }

  school(sp, n, at, rad, o = {}) { const sc = { sp, at: at.clone(), home: at.clone(), rad, t: 0, vel: new THREE.Vector3(1, 0, 0), wander: o.wander ?? 26, deep: o.deep ?? 0, panic: 0, orbit: o.orbit ?? 0, spd: o.spd ?? SPECIES[sp].speed * 0.45 }; this.schools.push(sc); for (let i = 0; i < n; i++) { const r = this.r; b.set(r() - 0.5, (r() - 0.5) * 0.5, r() - 0.5).multiplyScalar(rad * 1.6).add(at); this.spawn(sp, b, { school: sc }); } return sc; }

  clear() { this.list.length = 0; this.schools.length = 0; }

  /** Stocks the sea for a mission. */
  populate(mission) {
    this.clear(); const r = (this.r = rng(1000 + (mission?.day ?? 7) * 17 + ((this.game.save.seed ?? 0) | 0))), W = this.game.world, H = W.homes, P = (x, y, z) => new THREE.Vector3(x, y, z); const pick = (l) => l[(r() * l.length) | 0]; const day = mission?.day ?? 7;
    const at = (h, up = 0.6) => P(h[0], Math.max(h[1] || W.height(h[0], h[2]) + 0.12, W.height(h[0], h[2]) + 0.1) + up, h[2]);
    const near = [...H.reef].sort((p, q) => Math.hypot(p[0] - 20, p[2]) - Math.hypot(q[0] - 20, q[2]));
    const reef = (sp, n, k = near.length) => { for (let i = 0; i < n; i++) { const h = near[(r() * Math.min(k, near.length)) | 0]; this.spawn(sp, at(h, 0.4 + r() * 1.6), { home: at(h, 0.8) }); } };
    const hole = (sp, n, o = {}) => { for (let i = 0; i < n; i++) { const h = pick(o.near ? H.ambush.filter((q) => Math.hypot(q[0] - o.near[0], q[2] - o.near[1]) < 75) : H.ambush); const p = P(h[0], W.height(h[0], h[2]) + 0.5, h[2]); this.spawn(sp, p, { home: p, yaw: h[3], ...o }); } };
    reef('redseabream', 26, 130); reef('knifejaw', 18, 170); reef('parrot', 34); reef('wrasse', 130); reef('lionfish', 14);
    hole('redgrouper', 9); hole('hkgrouper', 9); hole('sevenband', day === 2 ? 5 : 2, { size: 0.9 + r() * 0.35, near: [70, 0] }); for (const h of H.moray.slice(0, 14)) this.spawn('moray', at(h, 0), { yaw: h[3] });
    for (const h of H.crawl) if (r() < 0.8) this.spawn('lobster', P(h[0], W.height(h[0], h[2]) + 0.1, h[2]), { yaw: r() * 6.28 });
    this.school('sardine', 420, P(26, -7, -14), 4.5, { wander: 34 }); this.school('sardine', 240, P(70, -14, 34), 4, { wander: 30 }); this.school('crimsonbream', 22, P(36, -10, 12), 3); this.school('crimsonbream', 16, P(-30, -10, -20), 3); for (let i = 0; i < 9; i++) { const h = pick(H.reef); this.school(i % 3 ? 'crimsonbream' : 'trevally', 9 + ((r() * 8) | 0), P(h[0], h[1] + 2, h[2]), 2.4, { wander: 14 }); } for (let i = 0; i < 4; i++) { const h = pick(H.reef); this.school('sardine', 60, P(h[0], h[1] + 3, h[2]), 2.4, { wander: 12 }); } this.school('mackerel', 40, P(-10, -6, 30), 4); this.school('barracuda', 26, P(78, -12, -26), 3.6, { orbit: 5 }); this.school('trevally', 18, P(94, -18, 10), 4, { wander: 30 }); this.school('trevally', 14, P(-26, -24, -118), 4, { orbit: 9 }); this.school('amberjack', 6, P(100, -24, -30), 5, { wander: 45 });
    if (day === 4 || day > 6) { for (let i = 0; i < 5; i++) { const x = PLACES.wreck[0] + (r() - 0.5) * 70, z = PLACES.wreck[1] + 20 + r() * 45; this.school('squid', 4, P(x, W.height(x, z) + 4 + r() * 4, z), 2, { wander: 14 }); } } else this.school('squid', 5, P(-50, -9, 20), 2);
    if (day >= 5) { this.school('bluefin', day === 5 ? 5 : 3, P(36, -18, 128), 7, { wander: 40, spd: 2.6 }); this.school('bluefin', 3, P(125, -22, 60), 6, { wander: 40, spd: 2.8 }); this.school('sardine', 40, P(40, -9, 118), 4, { wander: 20 }); }
  }

  /** Scares fish around a point (shot, kick, predator). */
  alarm(p, rad, k = 1) { for (const f of this.list) { const d = f.pos.distanceTo(p); if (d < rad) { f.alarm = Math.max(f.alarm, k * (1 - d / rad) * 1.4); f.threat = p.clone(); } } }

  update(dt) {
    const g = this.game, W = g.world, pl = g.player, cam = g.camera, t = g.time.now; if (!W?.hg) return; const under = pl.under && g.state === 'dive';
    for (const s of this.schools) { s.t -= dt; s.panic = Math.max(0, s.panic - dt * 0.35); if (s.t <= 0) { s.t = 4 + this.r() * 5; const an = this.r() * 6.283; b.set(Math.cos(an), 0, Math.sin(an)).multiplyScalar(s.spd); if (s.at.distanceTo(s.home) > s.wander) b.copy(s.home).sub(s.at).setLength(s.spd); s.want = b.clone(); } s.vel.lerp(s.want, dt * 0.5); if (s.orbit) { s.at.x = s.home.x + Math.sin(t * 0.05) * 6; s.at.z = s.home.z; } else s.at.addScaledVector(s.vel, dt * (1 + s.panic * 2)); const fl = W.height(s.at.x, s.at.z) + s.rad * 0.6 + 1.2; if (s.at.y < fl) s.at.y += (fl - s.at.y) * dt; else s.at.y += (s.home.y - s.at.y) * dt * 0.1; s.at.y = Math.min(s.at.y, -2.5); }
    // how alarming the diver is right now: speed, light, closeness
    const fins = this.game.save.up.fins, noise = under ? 0.45 + Math.min(1.6, pl.vel.length() * 0.8 / GEAR.fins.v[fins] * (1 - fins * 0.07)) + pl.kick * (0.55 - fins * 0.07) : 0;
    const squidLight = pl.torch && g.night;
    for (let i = this.list.length - 1; i >= 0; i--) {
      const f = this.list[i]; if (f.gone) { this.list.splice(i, 1); continue; } if (f.hooked) { this._anim(f, dt); continue; } const S = f.S; const dp = f.pos.distanceTo(pl.pos); f.dp = dp; if (dp > 75 && !f.school && (i + g.time.frame) % 20) { this._anim(f, dt); continue; }
      if (f.dead) { f.vel.multiplyScalar(1 - dt * 1.4); f.vel.y += dt * 0.05; f.pos.addScaledVector(f.vel, dt); W.collide(f.pos, 0.12); f.roll += (Math.PI * 0.9 - f.roll) * dt * 0.7; f.amp *= 1 - dt * 3; this._anim(f, dt); if ((f.t -= dt) < -90) f.gone = true; continue; }
      f.alarm = Math.max(0, f.alarm - dt * 0.28); f.t -= dt; let sp = S.speed * 0.35;
      const seen = under ? S.wary * noise * (1 - 0.35 * f.quiet) : 0; if (noise < 1 && dp < seen * 2.2 && dp > seen) f.quiet = Math.min(1, f.quiet + dt * 0.25); else f.quiet = f.alarm > 0.3 ? 0 : Math.max(0, f.quiet - dt * 0.12);
      if (dp < seen && S.style !== 'crawl' && S.style !== 'moray' && !(S.style === 'squid' && squidLight)) { f.alarm = Math.min(1.5, f.alarm + dt * (1 + (seen - dp) * 1.2)); f.threat = pl.pos; }
      const flee = f.alarm > 0.35;
      a.set(0, 0, 0);
      if (flee && f.threat && S.style !== 'crawl' && S.style !== 'moray') { a.copy(f.pos).sub(f.threat); a.y *= 0.35; a.normalize(); if (S.style === 'ambush' || S.style === 'reef') { b.copy(f.home).sub(f.pos); if (f.pos.distanceTo(f.home) > (S.style === 'reef' ? 13 : 7)) a.addScaledVector(b.normalize(), 0.7); } sp = S.flee * Math.min(1, 0.45 + f.alarm * 0.6); if (f.school) f.school.panic = Math.min(1, f.school.panic + dt * 0.6); a.x += Math.sin(t * 7 + f.phase) * 0.25; a.z += Math.cos(t * 6 + f.phase) * 0.25; } else if (f.school) {
        const s = f.school; const q = f.seed * 6.283, w = t * (0.35 + f.seed * 0.15) + q, R = s.rad * (0.55 + 0.45 * Math.sin(q * 7)); b.set(Math.cos(w) * R * 1.2, Math.sin(q * 3 + t * 0.4) * s.rad * 0.38, Math.sin(w) * R).add(s.at).sub(f.pos); if (s.orbit) { const wa = t * 0.24 + q * 0.35 + f.seed; b.set(Math.cos(wa) * s.orbit, Math.sin(q * 5) * 1.6, Math.sin(wa) * s.orbit).add(s.at).sub(f.pos); } const d = b.length(); a.copy(b).multiplyScalar(1 / Math.max(1, d)).addScaledVector(s.vel, 0.7); sp = Math.min(S.flee * 0.7, S.speed * (0.5 + d * 0.16) + s.panic * 1.2); if (S.style === 'squid' && squidLight && dp < 26) { b.copy(pl.pos).addScaledVector(pl.dir, 5.5 + f.seed * 2.5).sub(f.pos); b.y += Math.sin(q + t * 0.4) * 1.2; b.x += Math.cos(q * 3) * 1.8; const e = b.length(); a.copy(b).multiplyScalar(1 / Math.max(0.6, e)); sp = Math.min(1.7, e * 0.5); }
      } else if (S.style === 'reef') { if (f.t <= 0) { f.t = 2 + this.r() * 5; const q = this.r() * 6.283; f.goal.copy(f.home).add(b.set(Math.cos(q) * 3.2, (this.r() - 0.25) * 1.6, Math.sin(q) * 3.2)); } a.copy(f.goal).sub(f.pos); const d = a.length(); a.multiplyScalar(1 / Math.max(0.6, d)); sp = S.speed * Math.min(0.55, d * 0.4); } else if (S.style === 'ambush') { a.copy(f.home).sub(f.pos); const d = a.length(); a.multiplyScalar(1 / Math.max(0.5, d)); sp = Math.min(S.speed, d * 0.7); if (d < 0.4) { sp = 0.02; const yw = f.yaw + Math.sin(t * 0.2 + f.phase) * 0.7; f.dir.lerp(b.set(Math.sin(yw), 0.05, Math.cos(yw)), dt * 0.8).normalize(); } } else if (S.style === 'moray' && f.pos.distanceToSquared(f.home) > 2) { a.copy(f.home).sub(f.pos).normalize(); f.dir.lerp(a, dt * 5).normalize(); f.pos.addScaledVector(f.dir, dt * 2.4); f.amp = 0.8; f.phase += dt * 9; this._write(f); continue; } else if (S.style === 'moray') { const out = dp < 3.4 && under ? 1 : 0.35 + 0.15 * Math.sin(t * 0.5 + f.phase); f.ext = (f.ext ?? 0.3) + (out - (f.ext ?? 0.3)) * dt * (out > 0.9 ? 7 : 1); b.copy(pl.pos).sub(f.home).normalize(); c.set(Math.sin(f.yaw), 0.25, Math.cos(f.yaw)); if (dp < 5) c.lerp(b, 0.75).normalize(); f.dir.lerp(c, dt * 4).normalize(); f.pos.lerp(a.copy(f.home).addScaledVector(f.dir, f.ext * 0.9 - 0.4), Math.min(1, dt * 8)); f.vel.set(0, 0, 0); if (out === 1 && f.ext > 0.85 && dp < 1.5 && f.t <= 0) { f.t = 3; pl.hurt(S.bite, 'moray', f.pos); } f.amp = 0.35; f.phase += dt * 3; this._write(f); continue; } else if (S.style === 'crawl') { if (dp < 2.4 && noise > 1) { a.copy(f.pos).sub(pl.pos).setY(0).normalize(); sp = 1.2; } else sp = 0; }
      // steer
      if (S.style === 'crawl') { f.vel.lerp(a.multiplyScalar(sp), dt * 3); f.pos.addScaledVector(f.vel, dt); if (sp) W.touch(f.pos, 0.2); f.pos.y = W.height(f.pos.x, f.pos.z) + 0.15; f.dir.set(Math.sin(f.yaw), 0, Math.cos(f.yaw)); f.amp = 0; this._write(f); continue; }
      const h = W.height(f.pos.x, f.pos.z), clr = f.pos.y - h; if (clr < 0.7 + f.len * 0.4) a.y += (1 - clr) * 0.9; if (f.pos.y > -1.6) a.y -= 1.4; const rr = Math.hypot(f.pos.x, f.pos.z); if (rr > R_WORLD) { a.x -= f.pos.x / rr * 2; a.z -= f.pos.z / rr * 2; }
      if (sp > 0.05) { const l = a.length() || 1; a.multiplyScalar(sp / l); a.y *= 0.8; f.vel.lerp(a, Math.min(1, dt * (flee ? 6 : 1.9))); } else f.vel.multiplyScalar(1 - dt * 2);
      const pyaw = Math.atan2(f.dir.x, f.dir.z); f.pos.addScaledVector(f.vel, dt); if ((i + g.time.frame) % 3 === 0 || flee) if (dp < 50) W.collide(f.pos, 0.1 + f.len * 0.16); const v = f.vel.length(); if (v > 0.06) { b.copy(f.vel).multiplyScalar((S.style === 'squid' && !flee ? -1 : 1) / v); f.dir.lerp(b, Math.min(1, dt * (flee ? 9 : 3.2))).normalize(); }
      let dy = Math.atan2(f.dir.x, f.dir.z) - pyaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)) / Math.max(dt, 1e-3); f.bend += (Math.max(-0.9, Math.min(0.9, -dy * 0.22)) - f.bend) * Math.min(1, dt * 6); f.amp += (Math.min(1, 0.22 + v / (S.speed * 1.6) * 0.6) - f.amp) * dt * 4; f.phase += dt * (3.2 + v / f.len * 5.2) * (S.style === 'pelagic' ? 0.75 : 1); this._write(f);
    }
    this._flush();
  }
  _anim(f, dt) { f.phase += dt * (f.hooked ? 24 : 4) * (f.dead ? 0.3 : 1); this._write(f); }

  _write(f) { (this._vis ??= {})[f.sp] ??= []; this._vis[f.sp].push(f); }
  _flush() {
    const g = this.game, cam = g.camera, fr = g.world.frustum, q = { low: 0.6, medium: 1, high: 1.5 }[g.quality];
    M.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); fr.setFromProjectionMatrix(M);
    for (const k in this.kinds) {
      const K = this.kinds[k], n = K.lods.map(() => 0); for (const f of this._vis?.[k] ?? []) {
        const d = f.pos.distanceTo(cam.position); if (d > 58) continue; this.sph.center.copy(f.pos); this.sph.radius = f.len * 0.7 + (d < 20 ? 3 : 0); if (!fr.intersectsSphere(this.sph)) continue; const e = d / f.len / q; let l = e < 7 ? 0 : e < 22 ? 1 : 2; if (n[l] >= K.cap) continue; const o = K.lods[l], j = n[l]++;
        Z.copy(f.dir); X.crossVectors(UP, Z).normalize(); Y.crossVectors(Z, X); if (f.roll) { const s = Math.sin(f.roll), co = Math.cos(f.roll); a.copy(X); X.multiplyScalar(co).addScaledVector(Y, s); Y.multiplyScalar(co).addScaledVector(a, -s); } const s = f.size, A = o.m.instanceMatrix.array, z = j * 16; A[z] = X.x * s; A[z + 1] = X.y * s; A[z + 2] = X.z * s; A[z + 3] = 0; A[z + 4] = Y.x * s; A[z + 5] = Y.y * s; A[z + 6] = Y.z * s; A[z + 7] = 0; A[z + 8] = Z.x * s; A[z + 9] = Z.y * s; A[z + 10] = Z.z * s; A[z + 11] = 0; A[z + 12] = f.pos.x; A[z + 13] = f.pos.y; A[z + 14] = f.pos.z; A[z + 15] = 1; const w = o.at.array; w[j * 4] = f.phase; w[j * 4 + 1] = f.amp; w[j * 4 + 2] = f.bend; w[j * 4 + 3] = +(g.gun.show?.f === f);
      }
      K.lods.forEach((o, l) => { o.m.count = n[l]; o.m.visible = n[l] > 0; if (!n[l]) return; o.m.instanceMatrix.clearUpdateRanges(); o.m.instanceMatrix.addUpdateRange(0, n[l] * 16); o.m.instanceMatrix.needsUpdate = true; o.at.clearUpdateRanges(); o.at.addUpdateRange(0, n[l] * 4); o.at.needsUpdate = true; }); if (this._vis?.[k]) this._vis[k].length = 0;
    }
  }

  /** Swept test of a spear tip a→b. Returns { f, t, part } for the nearest fish, using a tapered capsule along the body. */
  hit(p0, p1, rad = 0.05) {
    let best = null; const d = X.copy(p1).sub(p0), L2 = d.lengthSq() || 1e-9; for (const f of this.list) { if (f.gone || f.hooked) continue; const reach = f.len + Math.sqrt(L2) + 0.3; if (f.pos.distanceToSquared(p0) > reach * reach) continue; for (let i = 0; i <= 6; i++) { const u = 0.46 - i * 0.145; a.copy(f.pos).addScaledVector(f.dir, u * f.len); const t = Math.max(0, Math.min(1, b.copy(a).sub(p0).dot(d) / L2)); c.copy(p0).addScaledVector(d, t); const r = rad + f.len * [0.06, 0.13, 0.17, 0.17, 0.13, 0.07, 0.07][i] * (f.sp === 'moray' ? 0.45 : 1) + 0.02; if (c.distanceToSquared(a) < r * r && (!best || t < best.t)) best = { f, t, part: i <= 1 ? 'brain' : i >= 5 ? 'tail' : 'body', p: c.clone() }; } } return best;
  }
  nearest(sp, p) { let m = null, md = 1e9; for (const f of this.list) if (f.sp === sp && !f.dead && !f.gone && !f.hooked) { const d = f.pos.distanceTo(p); if (d < md) { md = d; m = f; } } return m; }
}
