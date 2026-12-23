// Speargun: aiming, ballistic spear with a real line, the fight, reload, knife. Owns the first-person model.
import * as THREE from 'three';
import { ViewModel } from './viewmodel.js';
import { TAIL } from './gunModel.js';
import { GEAR } from '../game/data.js';

const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), q = new THREE.Quaternion(), c5 = new THREE.Vector3(), Zn = new THREE.Vector3(0, 0, -1), Zp = new THREE.Vector3(0, 0, 1);
const damp = (x, y, k, dt) => x + (y - x) * (1 - Math.exp(-k * dt)); const clamp = (x, l, h) => Math.min(h, Math.max(l, x));
const N = 28;

export class Gun {
  constructor(game) { this.game = game; this.state = 'ready'; this.tension = 0; this.reload = 1; this.dist = 0; this.target = null; this.tip = new THREE.Vector3(); this.v = new THREE.Vector3(); this.fish = null; this.show = null; this.reeling = false; this.again = false; this.taut = 0; }

  build() {
    const g = this.game, vm = (this.vm = new ViewModel(this)); this.m = vm.m; this.view = vm.root; this.knife = vm.knife; g.camera.add(this.view); g.scene.add(g.camera); this.shaft = this.m.flying; this.shaft.visible = false; g.scene.add(this.shaft);
    const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 6), 3).setUsage(THREE.DynamicDrawUsage)); const ix = []; for (let i = 0; i < N - 1; i++) { const k = i * 2; ix.push(k, k + 1, k + 2, k + 2, k + 1, k + 3); } lg.setIndex(ix); this.line = new THREE.Mesh(lg, new THREE.MeshBasicMaterial({ color: 0xcfd6d0, side: THREE.DoubleSide })); this.line.frustumCulled = false; this.line.visible = false; g.scene.add(this.line);
  }

  reset() { if (this.fish) this.fish.hooked = false; this.state = 'ready'; this.reload = 1; this.tension = 0; this.fish = null; this.stuck = null; this.shaft.visible = this.line.visible = false; if (this.show) { this.show.f.gone = true; this.show = null; } this.reeling = this.again = false; this.taut = 0; this.m.tip.visible = !!this.game.boom; this.vm?.reset(); }
  /** The fish on the line has nothing left and is close enough to lift aboard. */
  get tired() { return !!this.fish && this.fish.stamina <= 0 && this.fish.pos.distanceTo(this.game.player.pos) < 12; }
  /** The left hand holds a catch or the knife: loading pauses, it takes both hands. */
  get busyHand() { return !!this.show || this.game.player.slashT >= 0; }
  get dmg() { return GEAR.gun.v[this.game.save.up.gun]; }
  get range() { return GEAR.gun.range[this.game.save.up.gun]; }

  /** World position of the loaded spear's point, exactly where it is drawn (the simulation has no model: a fixed spot). */
  muzzle(o) { const g = this.game, k = g.player.aimK; return (this.vm ? this.vm.tipLocal(o) : o.set(0.14 * (1 - k), -0.13 * (1 - k) - 0.055 * k, -1.15)).applyQuaternion(g.camera.quaternion).add(g.camera.position); }

  fire() {
    const g = this.game, P = g.player; this.state = 'flying'; this.muzzle(this.tip); a.copy(g.camera.position).addScaledVector(P.dir, Math.max(6, this.dist || 14)); this.v.copy(a).sub(this.tip).normalize(); const spread = (P.aiming ? 0.0015 : 0.016) + P.vel.length() * 0.0012; this.v.x += (Math.random() - 0.5) * spread; this.v.y += (Math.random() - 0.5) * spread; this.v.z += (Math.random() - 0.5) * spread; this.v.multiplyScalar(30 + this.range * 0.8); this.flown = 0; this.fresh = true; this.shaft.visible = this.line.visible = true; P.kickBack = 1; P.shake(0.16); P.vel.addScaledVector(P.dir, -0.35); g.fish.alarm(P.pos, 7, 0.7); g.fx.burst(this.tip, 10, 0.12); g.events.emit('shoot'); g.stats.shots++;
  }

  _hit(f, h) {
    const g = this.game, S = f.S; const fall = clamp(1.15 - this.flown / this.range * 0.45, 0.5, 1.1); const dmg = this.dmg * fall * { brain: 4, body: 1, tail: 0.6 }[h.part]; f.hp -= dmg; f.hooked = true; this.fish = f; this.at = clamp(b.copy(h.p).sub(f.pos).dot(f.dir), -f.len * 0.3, f.len * 0.3); this.aim = this.v.clone().normalize(); this.through = this.aim.clone().applyQuaternion(this._fishQ(f, q).invert()); f.q = f.dead ? Math.min(f.q ?? 1, 2) : { brain: 3, body: 2, tail: 1 }[h.part]; const kill = f.hp <= 0 || f.dead; f.stamina = kill ? 0 : clamp(f.hp / (S.hp * f.size), 0.2, 1); f.dead = kill; this.state = 'hooked'; this.fightT = 0; this.run = 0; this.rest = 0.5; this.tension = 0; this.len = this.tip.distanceTo(g.player.pos);
    g.fx.blood(h.p, 0.35 + Math.min(1, f.len) * 0.5); g.addBlood((h.part === 'brain' ? 0.1 : 0.2) + Math.min(0.3, f.kg / 60)); g.fish.alarm(f.pos, 9, 1); g.time.stop = h.part === 'brain' ? 0.09 : 0.05; g.events.emit('spear:hit', { sp: f.sp, part: h.part, pos: h.p }); if (!kill) g.events.emit('fight:start', { sp: f.sp }); g.stats.hits++;
  }

  update(dt) {
    const g = this.game, P = g.player, I = g.input; const busy = P.dying || g.busy; if (this.run === undefined) this.run = 0;
    // what is under the crosshair
    if (this.state === 'ready' || this.state === 'empty') { a.copy(P.pos).addScaledVector(P.dir, this.range * 1.4); const h = g.fish.hit(P.pos, a, 0.09), ph = g.pred.hit(P.pos, a, 0.05); const len = this.range * 1.4; if (ph && (!h || ph.t < h.t)) { this.target = ph.p.kind; this.dist = ph.t * len; } else if (h) { this.target = h.f.sp; this.dist = h.t * len; } else { this.target = null; const w = g.world.ray(P.pos, a, 0.6); this.dist = w >= 0 ? w * len : 0; } }
    if (I.hit('fire') && !busy) { if (this.state === 'ready' && P.under) this.fire(); else if (this.state === 'empty') this.again = true; } if (I.hit('reload') && this.state === 'empty') this.again = true;
    if (this.again && !this.busyHand) { this.again = false; if (this.state === 'empty') this._reload(); } // with a fish in the left hand the press waits until the fish is put away
    if (this.state === 'reloading' && !this.busyHand) { this.reload += dt / (1.35 - this.game.save.up.gun * 0.12); if (this.reload >= 1) { this.reload = 1; this.state = 'ready'; } }
    if (this.state === 'flying') this._fly(dt); else if (this.state === 'hooked') this._fight(dt, I.held.fire && !busy);
    if (this.state === 'empty' && this.shaft.visible) { if (this.stuck?.predator) { this.stuck.t -= dt; this.shaft.position.copy(this.stuck.predator.pos); if (this.stuck.t < 0) this.shaft.visible = this.line.visible = false; } }
    this.reeling = this.state === 'hooked' && I.held.fire && !busy; this._catchShow(dt); this.taut = damp(this.taut, this.state === 'flying' ? 0.7 : this.state !== 'hooked' ? 0.1 : this.reeling || this.run > 0 ? Math.max(this.tension, 0.99) : Math.max(this.tension, 0.55), 9, dt); this._pose(dt);
  }
  /** After the camera has moved: the line starts at the muzzle as it will be drawn. */
  late() { if (this.line.visible) this._rope(); if (this.show && this.game.player.torchK > 0.01) this._lampBack(this.show); }
  /** The torch beam starts in front of the hands; while a catch is held up it comes back over the mask, so the fish is lit too. */
  _lampBack(s) { const g = this.game, T = g.torch, k = clamp((s.age ?? 0) * 5, 0, 1) * clamp((1.5 - s.t) / 0.3, 0, 1); a.set(0, 0.2, 0.35).applyQuaternion(g.camera.quaternion).add(g.camera.position); T.position.lerp(a, k); T.updateMatrixWorld(); T.intensity *= 1 + (0.8 * Math.sqrt(60 / GEAR.torch.v[g.save.up.torch]) - 1) * k; }
  _reload() { this.state = 'reloading'; this.reload = 0; this.shaft.visible = this.line.visible = false; this.stuck = null; this.game.events.emit('reload'); }

  _fly(dt) {
    const g = this.game; const sp = this.v.length(); a.copy(this.fresh ? g.camera.position : this.tip); this.fresh = false; this.v.multiplyScalar(Math.exp(-dt * (0.9 + (this.flown > this.range ? 9 : 0)))); this.v.y -= dt * 1.4; this.tip.addScaledVector(this.v, dt); this.flown += sp * dt; const w = g.world.ray(a, this.tip, 0.2); const lim = w >= 0 ? w : 2, h = g.fish.hit(a, this.tip, 0.055), p = g.pred.hit(a, this.tip, 0.03);
    if (Math.random() < 0.7) g.fx.burst(this.tip, 1, 0.03);
    if (p && p.t < lim && (!h || p.t < h.t)) { this.tip.lerpVectors(a, this.tip, p.t); const r = g.pred.struck(p, this.dmg * (g.boom ? 1 : 1), this.tip.clone(), this.v); this.state = 'empty'; this.stuck = { predator: p.p, t: 1.6 }; g.stats.hits++; g.time.stop = 0.06; g.events.emit('spear:hit', { sp: p.p.kind, part: r, pos: this.tip.clone() }); return; }
    if (h && h.t < lim) { this.tip.lerpVectors(a, this.tip, h.t); this._hit(h.f, h); this._shaft(this.v); return; }
    if (w >= 0) { this.tip.lerpVectors(a, this.tip, w); this.state = 'empty'; g.fx.sand(this.tip, 0.5); g.events.emit('spear:miss', { pos: this.tip.clone() }); } else if (this.flown > this.range * 1.35 || sp < 5) { this.state = 'empty'; g.events.emit('spear:miss', {}); }
    this._shaft(this.v);
  }
  _shaft(v) { c.copy(v).normalize(); this.shaft.quaternion.setFromUnitVectors(Zn, c); this.shaft.position.copy(this.tip).addScaledVector(c, -0.997); } // the point ends up 0.2 m past the hit

  /** Line fight. Runs drain the fish but load the line; reeling works while it rests. */
  _fight(dt, reel) {
    const g = this.game, P = g.player, f = this.fish, S = f.S; if (f.gone) { this._lose(false); return; } this.fightT += dt; const line = GEAR.gun.line[g.save.up.gun]; const toP = a.copy(P.pos).addScaledVector(P.dir, 0.9); toP.y -= 0.25; b.copy(toP).sub(f.pos); const d = b.length(); b.multiplyScalar(1 / Math.max(d, 0.01)); const weight = Math.min(1, f.kg / 90), pow = S.fight * (0.35 + 0.65 * f.stamina); this.target = f.sp; this.dist = d;
    if (f.stamina > 0) {
      f.stamina = Math.min(1, f.stamina - dt * (this.run > 0 ? 0.045 : reel ? 0.05 + 0.08 * (0.6 + line * 0.4) : -0.05) / (0.45 + S.fight * 1.15)); this.rest -= dt; if (this.run > 0) { this.run -= dt; if (this.run <= 0) this.rest = 1.3 + Math.random() * 1.4 + (1 - f.stamina); } else if (this.rest <= 0 && S.fight > 0.08) { this.run = 1.0 + Math.random() * 1.3 * S.fight + 0.3; const an = Math.random() * 6.28; this.rd = (this.rd ?? new THREE.Vector3()).copy(b).multiplyScalar(-1).add(c.set(Math.cos(an) * 0.8, (Math.random() - 0.62) * 0.9, Math.sin(an) * 0.8)).normalize(); g.events.emit('fight:run'); }
      const run = this.run > 0; const want = c.copy(run ? this.rd : f.dir).multiplyScalar(run ? S.flee * (0.5 + 0.5 * f.stamina) : S.speed * 0.4); if (!run) { want.x += Math.sin(this.fightT * 5) * 0.8; want.y += Math.cos(this.fightT * 4.1) * 0.5; want.z += Math.cos(this.fightT * 5.7) * 0.8; } if (reel) want.addScaledVector(b, run ? 1.2 : 4.2 - weight * 1.7); f.vel.lerp(want, Math.min(1, dt * (run ? 4 : 5))); f.dir.lerp(c.copy(f.vel).normalize(), Math.min(1, dt * 5)).normalize();
      const load = run ? (reel ? 0.85 : d > this.range * 1.7 ? 0.55 : 0.06) : reel ? 0.14 + pow * 0.16 : -0.8; this.tension = clamp(this.tension + dt * load * (load > 0 ? (0.45 + pow * 0.85) / line : 1), 0, 1.02); const tug = run || reel ? this.tension : 0; P.pull.addScaledVector(b, -tug * (1.2 + weight * 11) * (run ? 1 : 0.35)); if (run) P.shake(0.05 + weight * 0.16);
      if (Math.random() < dt * 5) g.fx.blood(f.pos, 0.16); g.addBlood(dt * 0.018); f.amp = run ? 1.2 : 0.7; if (this.tension >= 1 && !g.god) { g.events.emit('line:snap'); f.hooked = false; f.alarm = 1.5; f.threat = P.pos; f.hp = Math.max(4, f.hp); this._lose(true); return; }
    } else { if (!f.dead) { f.dead = true; f.t = 0; g.events.emit('fight:tired', {}); } this.tension = damp(this.tension, reel ? 0.22 : 0.05, 6, dt); f.vel.lerp(c.copy(b).multiplyScalar(reel ? 6.4 - weight * 3.4 : 1.1), dt * 4); f.amp = damp(f.amp, 0.08, 2, dt); f.roll = damp(f.roll, 1.2, 1, dt); f.dir.lerp(c.copy(b), dt * 2).normalize(); }
    f.pos.addScaledVector(f.vel, dt); g.world.collide(f.pos, 0.15); f.bend = Math.sin(this.fightT * 9) * 0.35 * f.stamina; this._skewer(f, dt);
    if (d < 1.15 + f.len * 0.3 && (f.stamina <= 0.02 || f.kg < 5)) this._land(f);
  }
  _fishQ(f, o) { return o.setFromUnitVectors(Zp, f.dir); }
  /** The spear stays where it went in and turns with the fish, but the taut line keeps its tail towards the muzzle: the fish can only lever it a little aside.
   *  Only that sideways part is smoothed; the pull itself never lags, or the line would run past the fish. */
  _skewer(f, dt) {
    this.tip.copy(f.pos).addScaledVector(f.dir, this.at ?? f.len * 0.2); this.muzzle(a); b.copy(this.tip).sub(a).normalize(); const o = (this.lean ??= new THREE.Vector3());
    if (this.aim) { o.copy(this.aim).sub(b); this.aim = null; } if (this.through) { c.copy(this.through).applyQuaternion(this._fishQ(f, q)); c.addScaledVector(b, -c.dot(b)).clampLength(0, 0.16 - 0.08 * this.taut); } else c.set(0, 0, 0);
    o.lerp(c, 1 - Math.exp(-9 * dt)); this._shaft(b.add(o));
  }
  _lose() { this.game.events.emit('fight:end', { ok: false }); this.fish = null; this.state = 'empty'; this.tension = 0; this.shaft.visible = this.line.visible = false; }
  /** A predator tears the fish off the line. */
  stolen() { const f = this.fish; if (!f) return; this.game.events.emit('stolen', { sp: f.sp }); this.game.fx.blood(f.pos, 1.3); this.game.addBlood(0.3); f.gone = true; f.hooked = false; this._lose(); }
  _land(f) { const g = this.game; if (this.show) g.catchFish(this.show.f); f.dead = true; g.events.emit('fight:end', { ok: true }); this.state = 'empty'; this.fish = null; this.tension = 0; this.shaft.visible = this.line.visible = false; this.show = { f, t: 0 }; }

  /** The caught fish is held up for a moment, then goes into the bag (or onto the tow line). */
  _catchShow(dt) {
    const s = this.show; if (!s) return; const g = this.game, P = g.player, f = s.f, vm = this.vm; if (!s.age) { vm?.hold(f); s.age = 0; } s.age += dt; const big = f.len > 1.3, cut = P.slashT >= 0; s.t += cut ? dt * 5 : dt; if (s.t < 1.15 && (cut || (s.age > 0.45 && (this.again || this.state === 'reloading')))) s.t = 1.15; const out = clamp((s.t - 1.15) / 0.4, 0, 1), H = vm?.held, flap = Math.exp(-s.age * 1.7); // the knife or a reload hurries it into the bag
    if (vm) vm.camQ(q); else q.copy(g.camera.quaternion); b.set(big ? 0.62 : 1, 0.12 + Math.sin(s.age * 17) * 0.16 * flap, (big ? -0.8 : -0.22) + Math.sin(s.age * 21 + 1) * 0.12 * flap).applyQuaternion(q).normalize(); f.dir.lerp(b, Math.min(1, dt * (9 + s.age * 40))).normalize(); if (vm) vm.fishAnchor(a, out, big); else a.set(-0.02, -0.16, -0.75);
    a.applyQuaternion(q).add(P.pos).addScaledVector(f.dir, H ? -H.at : 0); f.pos.lerp(a, Math.min(1, dt * (8 + s.age * 90))); f.roll = damp(f.roll, 0, 8, dt); f.amp = 0.05 * Math.min(1, 0.6 / f.len); f.bend = 0; f.hooked = true; // held by the wrist of the tail, so the head does the thrashing
    if (s.t > (big ? 1.7 : 1.5)) { this.show = null; g.catchFish(f); }
  }

  _pose(dt) { const s = this.game.state; if ((this.view.visible = s === 'dive' || s === 'pause')) this.vm.update(dt); }
  /** Camera-facing ribbon from the reel to the spear, sagging when slack. */
  _rope() {
    const g = this.game, cam = g.camera.position; this.vm.muzzleWorld(a); const e = c5.set(0, 0, TAIL).applyQuaternion(this.shaft.quaternion).add(this.shaft.position), tight = Math.min(1, this.taut), L = a.distanceTo(e), sag = (1 - tight) * Math.min(1.4, L * 0.13), P = this.line.geometry.attributes.position, t = g.time.now; let px = a.x, py = a.y, pz = a.z;
    for (let i = 0; i < N; i++) { const u = i / (N - 1), s = Math.sin(u * Math.PI); const x = a.x + (e.x - a.x) * u + Math.sin(u * 9 + t * 2) * 0.05 * sag * s, y = a.y + (e.y - a.y) * u - sag * s, z = a.z + (e.z - a.z) * u + Math.cos(u * 7 + t * 1.7) * 0.05 * sag * s; b.set(x - px || 1e-4, y - py, z - pz); c.set(x - cam.x, y - cam.y, z - cam.z); const d = c.length(); b.cross(c).normalize().multiplyScalar(Math.max(0.0011, d * 0.0009)); P.setXYZ(i * 2, x - b.x, y - b.y, z - b.z); P.setXYZ(i * 2 + 1, x + b.x, y + b.y, z + b.z); px = x; py = y; pz = z; } P.needsUpdate = true;
  }
}
