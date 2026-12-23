// The game's ears: owns the AudioContext, turns events and polled state into sound.
// Safe to construct anywhere (no context until unlock()); every entry point is guarded, so a missing or
// broken Web Audio leaves a silent but working game. The last failure is kept in `error` for tools.
import { Bank, clamp01, num } from './dsp.js';
import { Pool } from './voice.js';
import { Mixer } from './mixer.js';
import { Ambience } from './ambience.js';
import { Diver } from './diver.js';
import { Sfx } from './sfx.js';
import { Music } from './music.js';

const vol = (x, d) => clamp01(num(x, d)) ** 1.6; // slider position → gain, roughly even loudness steps

export class Audio {
  constructor(game) {
    this.game = game; this.bank = new Bank(); this.ctx = null; this.error = null; this.failed = false;
    this.under = false; this.beat = 0; this.base = 'boot'; this.fog = 0; this.last = 0; this.crossT = -9; this.o2T = 0; this.opened = 0;
    // reused snapshot for the subsystems
    this.s = { state: '', dive: false, on: false, under: false, underAmt: 0, airAmt: 1, depth: 0, danger: 0, kick: 0, speed: 0, air: 1, hp: 1, storm: false, weather: '', reef: 1, gun: null, predators: null, bossOn: false };
    this.amb = { air: 0, under: 0, depth: 0, storm: false, weather: '', reef: 1 };
    const on = (name, fn) => game?.events?.on?.(name, (d) => {
      if (!this.ctx || this.failed || !this.running()) return;
      try { fn(d || {}); } catch (e) { this.fail(e); }
    });
    const S = (k) => (d) => this.sfx[k](d);
    game?.events?.on?.('state', (d) => { try { this.state(d?.to); } catch (e) { this.fail(e); } });
    for (const [ev, k] of [['shoot', 'shoot'], ['spear:hit', 'hit'], ['spear:miss', 'miss'], ['reload', 'reload'], ['fight:start', 'fight'], ['fight:run', 'run'], ['line:snap', 'snap'],
      ['catch', 'caught'], ['deposit', 'deposit'], ['bag:full', 'full'], ['stolen', 'stolen'], ['grab', 'grab'], ['slash', 'slash'], ['dodge', 'slash'], ['deflect', 'deflect'], ['hurt', 'hurt'],
      ['shark:spot', 'spot'], ['shark:charge', 'charge'], ['shark:hit', 'bite'], ['shark:flee', 'flee'], ['boss:roar', 'roar'], ['o2:refill', 'refill'], ['msg', 'msg'], ['ui:move', 'move'], ['ui:ok', 'ok'], ['buy', 'buy'], ['toast', 'toast'], ['boom', 'boom']]) on(ev, S(k));
    on('dive', () => { this.crossT = this.ctx.currentTime; this.sfx.plunge(); this.diver.reset(); this.diver.breathT = 2.6; });
    on('cine', (d) => { if (d.name === 'aboard') this.sfx.breach(true); }); on('cine:step', (d) => this.sfx.step(!!d.rung)); on('cine:leap', () => this.sfx.leap()); on('boss:show', () => this.sfx.loom());
    on('thunder', () => { this.ambience.strike = 0.4 + Math.random() * 1.6; });
    on('surface', (d) => this.surfaced(!!d.out));
    on('fight:end', (d) => { if (d.ok) this.sfx.latch(); });
    on('boss:phase', (d) => this.music.setPhase(d.n)); on('boss:dead', () => { this.sfx.bossDead(); this.music.bossOver(); this.slain = true; });
    on('o2:low', () => { this.sfx.beeps(2, 2489, 0.16, 0.09); }); on('o2:critical', () => { this.o2T = 5; this.sfx.beeps(4, 2794, 0.12, 0.12); });
    on('blackout', () => { this.fog = 1; this.sfx.calm(); this.sfx.blackout(); });
    on('cook:act', (d) => this.sfx.act(d));
    on('cook:beat', (d) => { this.beat = (num(d.i, 0) | 0) + 1; this.sfx.beat(d); });
    on('result', (d) => { this.sfx.ding(); this.sfx.result(d); });
    this.onHide = () => { const c = this.ctx; if (!c) return; try { (document.hidden ? c.suspend() : c.resume())?.catch?.(() => {}); } catch { /* closed */ } };
  }

  running() { return this.ctx.state === 'running' || this.ctx.currentTime - this.opened < 0.05 && performance.now() - this.openedAt < 1500; }
  fail(e) { if (!this.error) console.warn('[audio]', e); this.error = e; if ((this.errors = (this.errors || 0) + 1) > 50) this.failed = true; }

  /** Call from any user gesture, as often as you like. */
  unlock() {
    if (this.failed) return;
    try {
      if (!this.ctx) {
        const C = globalThis.AudioContext || globalThis.webkitAudioContext; if (!C) { this.failed = true; return; }
        const ctx = new C({ latencyHint: 'interactive' }); this.ctx = ctx; this.bank.ctx = ctx; this.opened = this.last = ctx.currentTime; this.openedAt = performance.now();
        this.mix = new Mixer(ctx); this.pool = new Pool(ctx, this.bank, 44); this.sfx = new Sfx(this); this.diver = new Diver(this); this.ambience = new Ambience(this); this.music = new Music(this);
        this.state(this.game?.state); globalThis.document?.addEventListener?.('visibilitychange', this.onHide);
      }
      if (this.ctx.state !== 'running' && this.ctx.state !== 'closed' && !globalThis.document?.hidden) this.ctx.resume()?.catch?.(() => {});
    } catch (e) { this.failed = true; this.error = e; console.warn('[audio] unavailable', e); }
  }

  state(to) {
    if (!to || to === 'pause') return;
    if (to !== this.base) { // not merely back from the pause menu
      if (to === 'cook') this.beat = 0;
      if (to === 'dive' || to === 'order') this.slain = false;
      if (this.ctx && to !== 'dive') { this.sfx.calm(); this.music.phase = 0; }
      if (to === 'blackout') this.fog = 1;
    }
    this.base = to;
  }
  surfaced(out) { const t = this.ctx.currentTime; if (!out && t - this.crossT < 0.6) return; this.crossT = t; this.sfx.breach(out); }
  boss() { const l = this.game.predators; if (Array.isArray(l)) for (const p of l) if (p?.boss) return p; return null; }

  update(dt) {
    if (this.failed) return;
    try {
      const paused = this.game?.state === 'pause';
      this.bank.step(this.ctx && !paused && this.base === 'dive' ? 1.2 : 3);
      if (this.ctx) this.tick(paused);
    } catch (e) { this.fail(e); }
  }
  tick(paused) {
    const { ctx, game, mix, s } = this; const now = ctx.currentTime; const dt = Math.min(0.25, Math.max(0, now - this.last)); if (!(dt > 0)) return; this.last = now; // the audio clock drives everything
    const p = game.player; const st = this.base; const dive = st === 'dive'; const depth = Math.max(0, num(p?.depth));
    const under = dive && !!(p && (p.under ?? depth > 0.1));
    if (under !== this.under) { this.under = under; if (dive && now - this.crossT > 1) { this.crossT = now; if (under) this.sfx.submerge(); else this.sfx.breach(false); } }
    this.fog = st === 'blackout' ? Math.max(0, this.fog - dt / 7) : Math.max(0, this.fog - dt / 1.5); const hush = dive ? clamp01(game.dir?.hush) : 0; // the sea holds its breath
    const set = game.settings || {}; mix.master.set(vol(set.volume, 0.8), now, 0.05); mix.musicVol.set(vol(set.music, 0.7) * (paused ? 0.4 : 1.4) * (1 - hush), now, 0.2); mix.cutM.set(paused ? 900 : 14000, now, 0.15);
    mix.medium(now, under, depth, Math.max(this.fog, hush * 0.86, dive ? clamp01(p?.dying) * 0.9 : 0), paused); mix.pump(this.bank); this.listen(ctx.listener);

    this.pool.spatial = set.quality === 'low' ? 3 : 12;
    const w = (dive && game.weather?.name) || game.mission?.weather || 'morning'; const v = p?.vel;
    s.state = st; s.dive = dive; s.on = dive && !!p && !paused; s.under = under; s.depth = depth; s.danger = dive ? clamp01(game.danger) : 0;
    s.kick = clamp01(p?.kick); s.speed = v ? num(Math.sqrt(v.x * v.x + v.y * v.y + v.z * v.z)) : 0; s.air = p?.o2Max > 0 ? clamp01(p.o2 / p.o2Max) : 1; s.hp = p?.hpMax > 0 ? clamp01(p.hp / p.hpMax) : 1;
    s.weather = w; s.storm = w === 'storm' && st !== 'title' && st !== 'cook' && st !== 'result' && st !== 'shop' && st !== 'ending'; s.gun = game.gun; s.predators = game.predators;
    const boss = dive ? this.boss() : null; const alive = !!boss && !this.slain && !(boss.hp <= 0); s.bossOn = (alive && hush < 0.05) || (dive && !Array.isArray(game.predators));
    if (alive && this.music.phase === 0 && !hush && num(boss.dist, 999) < 45 && s.danger > 0.4) this.music.setPhase(1); // it arrived without an announcement
    if (paused) s.kick = 0;
    const px = p?.pos; const a = this.amb; const galley = st === 'cook' || st === 'result';
    a.air = under || st === 'boot' ? 0 : galley ? 0.35 : st === 'shop' || st === 'order' ? 0.6 : 1; a.under = under ? 1 : 0; a.depth = depth; a.storm = s.storm; a.weather = w; a.reef = px ? 1 - clamp01((Math.hypot(num(px.x), num(px.z)) - 60) / 90) * 0.8 : 1;
    if (paused) { this.pool.sweep(now); this.music.update(now, dt, s); return; } // held under the pause duck; no new events
    this.ambience.update(now, dt, a); this.diver.update(now, dt, s); this.sfx.update(now, dt, s); this.music.update(now, dt, s);
    if (under && s.air > 0 && s.air < 0.12) { if ((this.o2T -= dt) < 0) { this.o2T = 5; this.sfx.beeps(3, 2794, 0.12, 0.08); } } else this.o2T = Math.max(this.o2T, 1);
    this.pool.sweep(now);
  }
  listen(l) {
    const e = this.game.camera?.matrixWorld?.elements; if (!l || !e || !Number.isFinite(e[0] + e[5] + e[10] + e[12] + e[13] + e[14])) return;
    if (l.positionX) {
      l.positionX.value = e[12]; l.positionY.value = e[13]; l.positionZ.value = e[14]; l.forwardX.value = -e[8]; l.forwardY.value = -e[9]; l.forwardZ.value = -e[10]; l.upX.value = e[4]; l.upY.value = e[5]; l.upZ.value = e[6];
    } else { l.setPosition(e[12], e[13], e[14]); l.setOrientation(-e[8], -e[9], -e[10], e[4], e[5], e[6]); }
  }
  dispose() {
    globalThis.document?.removeEventListener?.('visibilitychange', this.onHide); this.pool?.dispose(); this.music?.dispose(); this.failed = true;
    try { this.ctx?.close?.()?.catch?.(() => {}); } catch { /* already closed */ } this.ctx = null;
  }
}
export default Audio;
