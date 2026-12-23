// The diver: swimming with momentum and fin strokes, breath, health, torch, first-person camera feel.
import * as THREE from 'three';
import { GEAR, airRate } from '../game/data.js';
import { WATER } from '../gfx/water.js';
import { R_WORLD } from '../world/terrain.js';

const UP = new THREE.Vector3(0, 1, 0), w = new THREE.Vector3(), r = new THREE.Vector3(), t = new THREE.Vector3(), E = new THREE.Euler(0, 0, 0, 'YXZ');
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
const LID = 0.1; // the eye never rests nearer the surface than this: the near plane would cut it, and half a face in the water is no place to look from

export class Diver {
  constructor(game) {
    this.game = game; this.pos = new THREE.Vector3(6, -1.2, 5); this.vel = new THREE.Vector3(); this.dir = new THREE.Vector3(0, 0, -1); this.pull = new THREE.Vector3();
    this.yaw = 0; this.pitch = 0; this.kick = 0; this.under = true; this.aiming = false; this.torch = false; this.shakes = 0; this.kickBack = 0; this.phase = 0; this.reset();
  }
  get depth() { return Math.max(0, -this.pos.y); }
  reset() {
    const up = this.game.save.up; this.o2Max = GEAR.tank.v[up.tank]; this.o2 = this.o2Max; this.hpMax = GEAR.suit.v[up.suit]; this.hp = this.hpMax; this.vel.set(0, 0, 0); this.pull.set(0, 0, 0); this.kick = 0; this.lowAt = 2; this.dying = 0; this.hurtAt = -99; this.slashT = -1; this.slashCd = 0; this.dodgeCd = 0; this.dodging = false; this.roll = 0; this.fovK = 0; this.look = { x: 0, y: 0 }; this.breath = 0; this.wet = 0; this.shakes = 0; this.torch = this.game.night; this.aimK = 0; this.air = 0; this.lid = 0;
  }

  hurt(amount, kind, from) {
    const g = this.game; if (this.dying || g.state !== 'dive') return; if (g.god) amount = 0; this.hp -= amount; this.hurtAt = g.time.now; this.shake(Math.min(1, amount / 30 + 0.2)); if (from) { t.copy(this.pos).sub(from).normalize(); this.vel.addScaledVector(t, Math.min(9, 2 + amount * 0.14)); }
    if (amount > 0) { g.fx?.blood(this.pos.clone().addScaledVector(this.dir, 0.5), 0.5); g.addBlood(amount / 90); } g.events.emit('hurt', { amount, kind }); if (this.hp <= 0) { this.hp = 0; this.dying = 0.001; this.why = 'hurt'; }
  }
  shake(k) { this.shakes = Math.min(1.2, Math.max(this.shakes, k)); }

  update(dt) {
    const g = this.game, I = g.input, up = g.save.up, S = g.settings; const surf = g.surface.height(this.pos.x, this.pos.z);
    // look
    const zoom = 1 - this.aimK * 0.42, sens = 0.0021 * S.sens * zoom; const lx = I.dx * sens, ly = I.dy * sens * (S.invertY ? -1 : 1); this.yaw -= lx; this.pitch = Math.max(-1.5, Math.min(1.5, this.pitch - ly)); this.look.x = damp(this.look.x, lx / Math.max(dt, 1e-3), 14, dt); this.look.y = damp(this.look.y, ly / Math.max(dt, 1e-3), 14, dt);
    const cp = Math.cos(this.pitch); this.dir.set(-Math.sin(this.yaw) * cp, Math.sin(this.pitch), -Math.cos(this.yaw) * cp); r.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    // swim
    const h = this.dying ? {} : I.held; w.set(0, 0, 0).addScaledVector(this.dir, (h.f ? 1 : 0) - (h.b ? 0.65 : 0)).addScaledVector(r, ((h.r ? 1 : 0) - (h.l ? 1 : 0)) * 0.8); w.y += (h.up ? 0.85 : 0) - (h.down ? 0.85 : 0); const moving = w.lengthSq() > 0.01; if (moving) w.normalize();
    const kicking = moving && h.kick && this.air > -1; this.kick = damp(this.kick, kicking ? 1 : 0, kicking ? 5 : 2.2, dt); const vmax = GEAR.fins.v[up.fins] * (1 + this.kick * 0.95) * (this.aiming ? 0.62 : 1) * (g.tow ? 0.62 : 1) * (g.gun.state === 'hooked' ? 0.55 : 1);
    this.phase += dt * (moving ? 2.6 + this.kick * 5.2 : 0.9); const stroke = 0.78 + 0.3 * Math.max(0, Math.sin(this.phase * 2)); // thrust comes in fin strokes
    const dodge = kicking && !h.f && !h.b && !this.aiming; this.dodgeCd -= dt; if (dodge && !this.dodging && this.dodgeCd <= 0 && this.under) { this.dodgeCd = 1.6; this.vel.addScaledVector(w, 4.4 * (g.tow ? 0.7 : 1) * (g.gun.state === 'hooked' ? 0.7 : 1)); if (!g.god) this.o2 = Math.max(0, this.o2 - 1.2); g.fx?.burst(this.pos, 10, 0.3); g.events.emit('dodge', {}); } this.dodging = dodge; // sideways / up / down + kick: one hard burst
    const drag = 1.15; if (moving) this.vel.addScaledVector(w, vmax * drag * stroke * dt * 1.12); this.vel.multiplyScalar(Math.exp(-drag * dt)); this.vel.addScaledVector(this.pull, dt); this.pull.set(0, 0, 0);
    const above = this.pos.y - (surf + 0.12); if (above > 0) { this.vel.y -= (3 + above * 26) * dt; this.vel.y *= Math.exp(-3 * dt); } else if (!moving && surf - this.pos.y < 1.4) { this.vel.y += (surf + 0.16 - this.pos.y) * 9 * dt; this.vel.y *= Math.exp(-1.5 * dt); } // floats at the surface
    // slow current and swell surge
    const tt = g.time.now, surge = Math.exp(-this.depth * 0.09) * g.weather.w.amp; t.set(Math.sin(tt * 0.62) * 0.42 * surge, 0, Math.cos(tt * 0.5) * 0.3 * surge); this.pos.addScaledVector(this.vel, dt).addScaledVector(t, dt);
    const R = Math.hypot(this.pos.x, this.pos.z); if (R > R_WORLD) { const k = (R - R_WORLD) * 0.9; this.vel.x -= this.pos.x / R * k * dt * 4; this.vel.z -= this.pos.z / R * k * dt * 4; if (!this.edgeMsg || tt - this.edgeMsg > 20) { this.edgeMsg = tt; g.events.emit('toast', { text: '洋流太急，再远就回不来了' }); } }
    const vy = this.vel.length(); if (g.world.collide(this.pos, 0.42)) { this.vel.multiplyScalar(1 - Math.min(1, dt * 3)); if (vy > 3) this.shake(0.15); } g.boatScene.collide(this.pos, 0.45); if (g.predators) g.pred.push(this.pos, 0.5);
    // breath
    const wasUnder = this.under; this.under = this.pos.y < surf + (wasUnder ? 0.04 : -0.06); if (this.under !== wasUnder) { g.events.emit('surface', { out: !this.under }); if (!this.under) this.wet = 1; }
    if (this.under) { const rate = airRate(this.depth, up.suit) * (0.86 + this.kick * 0.9 + (moving ? 0.16 : 0)); if (!g.god) this.o2 = Math.max(0, this.o2 - dt * rate); this.breath += dt * (0.26 + this.kick * 0.2); const f = this.o2 / this.o2Max; if (f < 0.3 && this.lowAt > 1) { this.lowAt = 1; g.events.emit('o2:low'); } if (f < 0.12 && this.lowAt > 0) { this.lowAt = 0; g.events.emit('o2:critical'); } if (this.breath > 1) { this.breath -= 1; g.fx.exhale(this); g.events.emit('exhale', {}); } if (this.o2 <= 0 && !this.dying) { this.air = (this.air ?? 0) + dt / 9; if (this.air > 1) { this.dying = 0.001; this.why = 'air'; } } } else { this.air = Math.max(0, this.air - dt * 0.6); }
    if (this.o2 > 0) this.air = Math.max(0, this.air - dt * 0.6); if (g.time.now - this.hurtAt > 9 && this.hp > 0) this.hp = Math.min(this.hpMax, this.hp + dt * 2.4);
    if (this.dying) { this.dying += dt * 0.40; this.pitch = damp(this.pitch, 0.95 - this.dying * 0.35, 1.5, dt); /* the head tips back to the light */ if (this.dying >= 1) { g.blackout(this.why); return; } }
    // tools
    this.aiming = !!I.held.aim && g.gun.state !== 'hooked' && !this.dying; this.aimK = damp(this.aimK, this.aiming ? 1 : 0, 9, dt); if (I.hit('torch')) { this.torch = !this.torch; g.events.emit('torch', { on: this.torch }); }
    this.slashCd -= dt; if (this.slashT >= 0) { this.slashT += dt; if (this.slashLive && this.slashT < 0.38 && g.pred.slash(this)) this.slashLive = false; if (this.slashT > 0.55) this.slashT = -1; } if (I.hit('knife') && this.slashCd <= 0 && !this.dying) { this.slashT = 0; this.slashCd = 0.8; g.events.emit('slash'); this.slashLive = !g.pred.slash(this); } // a press slightly early still meets the jaws
  }

  /** Places the camera: bob, strafe roll, recoil, shake, breathing sway while aiming. */
  camera(cam, dt) {
    const g = this.game, S = g.settings.shake, tt = g.time.now; r.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw)); const side = this.vel.dot(r); this.roll = damp(this.roll, -side * 0.028 - this.look.x * 0.012, 4, dt); this.shakes = Math.max(0, this.shakes - dt * 1.7); this.kickBack = damp(this.kickBack, 0, 9, dt); this.wet = Math.max(0, this.wet - dt * 0.5);
    const s2 = this.shakes ** 2 * 0.09 * S, sp = this.vel.length(), bob = Math.min(1, sp / 3) * S, sway = (this.aiming ? 0.0016 : 0.004) * (1 + this.kick);
    E.set(this.pitch + Math.sin(tt * 0.9) * sway + Math.sin(this.phase * 2) * 0.004 * bob + this.kickBack * 0.05 + Math.sin(tt * 51) * s2, this.yaw + Math.cos(tt * 0.63) * sway + Math.sin(this.phase) * 0.006 * bob + Math.sin(tt * 43 + 2) * s2, this.roll + Math.sin(this.phase) * 0.009 * bob + Math.sin(tt * 37 + 5) * s2 * 0.8 + this.dying * 0.5); cam.quaternion.setFromEuler(E);
    cam.position.copy(this.pos); cam.position.y += Math.sin(this.phase * 2) * 0.022 * bob + Math.sin(tt * 0.8) * 0.012; { const s = g.surface.height(this.pos.x, this.pos.z), d = cam.position.y - s; this.lid = damp(this.lid, this.under ? 0 : 1, 13, dt); if (Math.abs(d) < 0.5) { const lo = Math.min(d, -LID); cam.position.y = s + lo + (Math.max(d, LID) - lo) * this.lid; } } const fast = Math.max(0, this.kick * Math.min(1, sp / 4)); this.fovK = damp(this.fovK, fast, 4, dt); const fov = g.settings.fov * (1 - this.aimK * 0.3) + this.fovK * 7; if (Math.abs(cam.fov - fov) > 0.01) { cam.fov = fov; cam.updateProjectionMatrix(); }
    WATER.uTorchPos.value.copy(this.pos).addScaledVector(this.dir, 0.5); WATER.uTorchDir.value.copy(this.dir); const lum = GEAR.torch.v[g.save.up.torch]; const on = this.torch && this.under ? 1 : 0; this.torchK = damp(this.torchK ?? 0, on, 14, dt); WATER.uTorch.value = this.torchK * lum; const L = g.torch, skin = Math.min(9, g.pred?.close ?? 9), near = (this.lampK = Math.min(skin, damp(this.lampK ?? 9, skin, 6, dt))); // the lamp hangs ahead of the gun so it does not blind it, but draws back before a snout can swim past it and go black, and dims like an eye adapting so pale skin keeps its detail
    L.intensity = this.torchK * lum * 0.13 * Math.min(1, 0.28 + near * 0.2); L.position.copy(this.pos).addScaledVector(this.dir, Math.min(1.25, Math.max(0, near - 0.7) * 0.5)).addScaledVector(r, 0.2).addScaledVector(UP, -0.05); L.target.position.copy(this.pos).addScaledVector(this.dir, 10); L.target.updateMatrixWorld();
  }
}
