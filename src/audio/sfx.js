// One-shot sounds and the continuous gun / predator / kitchen layers.
import { Bed, chain } from './voice.js';
import { clamp, clamp01, num, rand, smooth } from './dsp.js';

const SIZE = { blacktip: 0.25, mako: 0.4, hammerhead: 0.45, greatwhite: 0.65, megalodon: 1, moray: 0.12 };
const size = (k) => SIZE[k] ?? 0.4;

export class Sfx {
  constructor(a) {
    this.a = a; this.tails = new WeakMap(); this.rush = []; this.ratT = 0; this.dist = NaN; this.vel = 0; this.gunWas = ''; this.click = 0; this.growlT = 6;
    const { pool, mix } = a;
    this.strain = new Bed(pool, mix.close, (v, out, t) => { // the line sings and creaks as it nears its limit
      const s = v.noise('strain', t, null, 0.8); const lp = v.lp(3200); chain(s, lp, out);
      const o = v.osc('triangle', 196, t, null); const o2 = v.osc('sawtooth', 197.3, t, null); const h = v.gain(0.05); chain(o, h); chain(o2, v.lp(900), h); h.connect(out);
      return [s.playbackRate, o.frequency, o2.frequency];
    }, 'strain#0');
    this.pan = new Bed(pool, mix.air, (v, out, t) => {
      chain(v.noise('sizzle', t, null, 1), out); chain(v.noise('sizzle', t, null, 0.63), v.lp(5200), v.gain(0.7), out);
      chain(v.noise('pink', t, null), v.bp(3600, 0.5), v.gain(0.12), out); chain(v.noise('brown', t, null, 1.4), v.lp(260), v.gain(0.35), out); // the burner
    }, 'sizzle#0');
    this.pouring = new Bed(pool, mix.close, (v, out, t) => { // rises as the bowl fills
      const f = v.bp(800, 3.2); const f2 = v.bp(1500, 5); const n = v.noise('white', t, null, 0.7); const am = v.gain(0.75); chain(v.osc('sine', 19, t, null), v.gain(0.22), am.gain); chain(n, f, am, out); chain(n, f2, v.gain(0.5), am); return [f.frequency, f2.frequency];
    });
    this.steam = new Bed(pool, mix.air, (v, out, t) => {
      const g = v.gain(0.6); chain(v.osc('sine', 0.31, t, null), v.gain(0.3), g.gain); chain(v.noise('white', t, null), v.hp(4200, 0.5), g, out);
    });
  }
  /** What happens in the galley, heard when it is seen (CookScene emits `cook:act`). */
  act(d) {
    const v = this.v('close', 6); if (!v) return; const t = v.t0; const s = clamp01(num(d.score, 0.6)); const k = d.kind;
    if (k === 'cut') { v.puff(t + 0.05, 'pink', 'bandpass', 2400, 900, 0.9, 0.03, 0.09, 0.28); this.chop(v, t + 0.14, 0.7); }
    else if (k === 'drop') v.smp(t + 0.18, 'drops', 0.35, 1.15);
    else if (k === 'puff' || k === 'lid') { v.puff(t, 'white', 'highpass', 2400, 3600, 0.6, 0.04, k === 'lid' ? 1.5 : 0.5, k === 'lid' ? 0.34 : 0.2); for (let i = 0; i < (k === 'lid' ? 2 : 4); i++) v.puff(t + i * 0.07, 'pink', 'bandpass', 620, 420, 2.2, 0.001, 0.05, 0.5); }
    else if (k === 'baste' || k === 'oil') { const o = k === 'oil' ? 1.5 : 1; this.clang(v, t + 0.1, 0.05); v.puff(t + 0.32, 'white', 'highpass', 1900, 4200, 0.6, 0.05, 1.1, 0.26 * o); v.smp(t + 0.34, 'drops', 0.2, 1.4); }
    else if (k === 'toss') { v.puff(t, 'pink', 'bandpass', 240, 900, 0.6, 0.1, 0.7, 0.6 + s * 0.3); this.clang(v, t + 0.02, 0.09); this.clang(v, t + 0.66, 0.12); v.puff(t + 0.6, 'white', 'highpass', 2200, 4200, 0.6, 0.03, 0.8, 0.34); }
    else if (k === 'flip') { v.puff(t, 'pink', 'bandpass', 180, 520, 0.7, 0.12, 0.6, 0.6); v.puff(t + 0.1, 'white', 'highpass', 1800, 3400, 0.6, 0.05, 1, 0.3); }
    else if (k === 'thud') { v.thump(t, 92, 32, 0.4, 1.1); v.puff(t, 'brown', 'lowpass', 420, 90, 0.7, 0.002, 0.3, 0.9); for (let i = 0; i < 4; i++) this.tick(v, t + 0.04 + i * 0.05, 2100 + i * 370, 0.1); } // the crockery jumps
    else if (k === 'plate') { v.puff(t + 0.1, 'pink', 'bandpass', 1900, 1200, 1, 0.01, 0.12, 0.2); this.tick(v, t + 0.12, 2600, 0.1); }
  }
  clang(v, t, k) { for (const [f, a, l] of [[610, 1, 0.32], [1430, 0.8, 0.24], [2380, 0.6, 0.16]]) { const g = v.gain(); v.perc(g.gain, t, 0.001, l, k * a); chain(v.osc('sine', f, t, l + 0.1), g, v.out); } }
  v(bus = 'close', prio = 5) { return this.a.pool.voice(this.a.mix[bus], prio); }

  // ---- continuous layers ----
  update(now, dt, s) {
    const { gun, dive } = s; const st = dive && gun ? gun.state : '';
    // line and reel
    const ten = st === 'hooked' ? clamp01(gun.tension) : 0;
    this.strain.level(ten > 0.55 ? smooth(0.55, 1, ten) * 0.3 : 0, now, 0.08);
    if (this.strain.ctl && ten > 0) { const [r, f, f2] = this.strain.ctl; r.setTargetAtTime(0.65 + ten * 0.8, now, 0.08); f.setTargetAtTime(150 + ten * 130, now, 0.08); f2.setTargetAtTime(151 + ten * 131, now, 0.08); }
    if (st === 'hooked') {
      const d = num(gun.dist, this.dist); if (Number.isFinite(this.dist) && dt > 0) this.vel += (clamp((d - this.dist) / dt, -14, 14) - this.vel) * Math.min(1, dt * 9); this.dist = d;
      const sp = Math.abs(this.vel);
      if ((this.ratT -= dt) < 0) {
        if (sp > 0.12 || ten > 0.3) { this.ratT = 1 / clamp(3 + sp * 6 + ten * 7, 3, 26); this.ratchet(ten, this.vel > 0.12); } else this.ratT = 0.1;
      }
    } else { this.dist = NaN; this.vel = 0; }
    // reload: the ratchet and the bands follow the actual progress
    if (st === 'reloading') {
      const k = clamp01(gun.reload); const n = Math.floor(k * 9);
      if (this.gunWas !== 'reloading') { this.click = 0; this.handle(); }
      if (n > this.click) { this.click = n; this.stretch(k); }
    } else if (this.gunWas === 'reloading' && st === 'ready') this.latch();
    this.gunWas = st;
    // predators
    const list = dive && Array.isArray(s.predators) ? s.predators : null;
    if (list) for (let i = 0; i < list.length && i < 8; i++) this.tail(list[i], dt, s);
    for (let i = this.rush.length - 1; i >= 0; i--) if (this.rush[i].done || this.rush[i].leaving) this.rush.splice(i, 1);
    // galley
    const cook = s.state === 'cook';
    // the hob answers to the flame the player sees; the liquid pours while the key is held
    const pl = cook ? this.a.game.cook?.play : null; const day = this.a.game.mission?.day; const i = pl ? pl.i : Math.min(2, this.a.beat); const raw = day === 5; const hot = i === 1 && !raw ? 0.18 + clamp01(num(pl?.v, 0.5)) * 0.2 : raw ? 0 : 0.07;
    this.pan.level(cook ? (day === 1 ? hot * 0.4 : hot) : 0, now, i === 1 ? 0.12 : 0.5); this.steam.level(cook && !raw ? (i === 1 && day === 1 ? 0.09 : 0.04) : 0, now, 0.6);
    const pour = !!pl && pl.i === 0 && pl.held; this.pouring.level(pour ? 0.3 : 0, now, pour ? 0.06 : 0.09); if (pour) { const [a, b] = this.pouring.ctl ?? []; const f = 700 + clamp01(num(pl.level)) * 900; a?.setTargetAtTime(f, now, 0.05); b?.setTargetAtTime(f * 1.9, now, 0.05); }
  }

  // ---- speargun ----
  shoot() {
    const v = this.v('close', 9); if (!v) return; v.trim(0.75); const t = v.t0;
    v.puff(t, 'white', 'highpass', 1800, 900, 0.7, 0.0008, 0.035, 1.6); // sear and band leaving
    v.thump(t, 210, 62, 0.16, 0.8); // recoil through the handle
    const o = v.osc('triangle', 340, t, 0.3); v.sweep(o.frequency, t, 340, 118, 0.09); const g = v.gain(); v.perc(g.gain, t, 0.001, 0.2, 0.42); // rubber slap
    const am = v.gain(0.6); chain(v.osc('square', 62, t, 0.3), v.gain(0.4), am.gain); chain(o, am, g, v.shaper(2.5), v.out);
    v.puff(t + 0.012, 'pink', 'bandpass', 2600, 480, 0.9, 0.012, 0.42, 0.62); // shaft whoosh, moving away
    v.puff(t + 0.05, 'white', 'bandpass', 4300, 2300, 3, 0.04, 0.5, 0.16); // line zipping off the muzzle
    v.smp(t + 0.03, 'trickle', 0.22, 1.2); v.send(this.a.mix.dark, this.a.under ? 0.35 : 0);
  }
  hit(d) {
    const v = this.v('close', 9); if (!v) return; v.trim(2.5); v.at(d.pos, { ref: 5, roll: 0.6 }); const t = v.t0; const part = d.part;
    v.thump(t, part === 'tail' ? 190 : 150, 48, part === 'tail' ? 0.1 : 0.2, part === 'body' ? 0.95 : 0.5);
    v.puff(t, 'pink', 'lowpass', 1500, 280, 0.7, 0.001, 0.12, 0.7); v.puff(t + 0.02, 'pink', 'bandpass', 620, 300, 1.4, 0.01, 0.16, 0.4); // wet
    if (part === 'brain') { // one clean, dry crack
      v.puff(t, 'white', 'bandpass', 3000, 2300, 0.9, 0.0005, 0.035, 2.8); v.smp(t, 'crunch', 0.8, 1.7);
      const o = v.osc('sine', 1480, t, 0.12); const g = v.gain(); v.perc(g.gain, t, 0.001, 0.07, 0.3); chain(o, g, v.out);
    } else { v.smp(t, 'crunch', part === 'tail' ? 0.16 : 0.3, 0.8); v.smp(t + 0.08, 'trickle', 0.2, 0.9); }
  }
  /** The explosive tip going off against the boss. */
  boom(d) {
    const v = this.v('sfx', 10); if (!v) return; v.trim(1.6); v.at(d.pos, { ref: 9, roll: 0.5 }); const t = v.t0;
    v.puff(t, 'white', 'lowpass', 5200, 260, 0.6, 0.0006, 0.16, 1.2); v.thump(t, 120, 26, 0.55, 1.3); v.puff(t + 0.02, 'brown', 'lowpass', 700, 60, 0.7, 0.01, 1.4, 1.2); v.smp(t + 0.1, 'burst', d.weak ? 0.5 : 0.3, 0.6); v.send(this.a.mix.dark, 0.7);
  }
  miss(d) {
    if (!d.pos) return; // open water: the shaft simply fades out
    const v = this.v('close', 6); if (!v) return; v.trim(1.6); v.at(d.pos, { ref: 5, roll: 0.7 }); const t = v.t0; const b = rand(0.92, 1.1);
    for (const [f, k, dur] of [[2350, 0.5, 0.34], [3790, 0.34, 0.24], [5480, 0.2, 0.13], [910, 0.22, 0.09]]) { const o = v.osc('sine', f * b, t, dur + 0.08); const g = v.gain(); v.perc(g.gain, t, 0.0008, dur, k); chain(o, g, v.out); }
    v.puff(t, 'white', 'bandpass', 2600, 1600, 1, 0.0006, 0.04, 0.8); v.smp(t + 0.03, 'sand', 0.4, 0.9); v.send(this.a.mix.dark, 0.4);
  }
  handle() { const v = this.v(); if (!v) return; const t = v.t0; v.puff(t, 'white', 'bandpass', 1500, 700, 1.5, 0.03, 0.25, 0.16); v.smp(t, 'sand', 0.12, 1.4); this.tick(v, t + 0.12, 1700, 0.22); }
  tick(v, t, f, k, out = v.out) {
    const o = v.osc('sine', f, t, 0.07); const g = v.gain(); v.perc(g.gain, t, 0.0006, 0.035, k); chain(o, g, out);
    v.puff(t, 'white', 'bandpass', f * 1.7, f * 1.4, 2, 0.0004, 0.014, k * 1.5, out);
  }
  stretch(k) {
    const v = this.v(); if (!v) return; const t = v.t0; this.tick(v, t, 1150 + k * 500, 0.24);
    const o = v.osc('sawtooth', 70, t, 0.24); v.sweep(o.frequency, t, 66 + k * 60, 84 + k * 90, 0.16); const g = v.gain(); v.ahr(g.gain, t, 0.03, 0.09, 0.09, 0.1 + k * 0.09); // rubber under load
    chain(o, v.bp(520 + k * 520, 3), g, v.out);
  }
  latch() { const v = this.v('close', 6); if (!v) return; const t = v.t0; this.tick(v, t, 900, 0.42); this.tick(v, t + 0.045, 1900, 0.36); v.thump(t, 240, 110, 0.07, 0.3); }
  /** No progress to follow: play the whole motion on a clock. */
  reload() {
    const g = this.a.game.gun; if (g && Number.isFinite(g.reload)) return;
    const v = this.v(); if (!v) return; for (let i = 0; i < 7; i++) this.tick(v, v.t0 + 0.15 + i * 0.13, 1150 + i * 60, 0.22);
  }
  ratchet(ten, out) {
    const v = this.v('close', 3); if (!v) return; const f = (out ? 1500 : 1050) * (1 + ten * 0.85) * rand(0.98, 1.02);
    this.tick(v, v.t0, f, (out ? 0.12 : 0.17) * (0.7 + ten * 0.5)); if (!out) v.puff(v.t0, 'pink', 'bandpass', 420, 360, 2, 0.001, 0.03, 0.16);
  }
  snap() {
    const v = this.v('close', 9); if (!v) return; v.trim(0.75); const t = v.t0; v.puff(t, 'white', 'highpass', 1500, 2600, 0.7, 0.0005, 0.05, 1);
    for (const [f, k] of [[392, 0.55], [787, 0.3], [1190, 0.16]]) { const o = v.osc('triangle', f, t, 0.75); v.sweep(o.frequency, t, f * 1.35, f * 0.5, 0.5); const g = v.gain(); v.perc(g.gain, t, 0.001, 0.6, k); chain(o, g, v.out); }
    v.puff(t + 0.02, 'pink', 'bandpass', 2400, 500, 1.5, 0.02, 0.35, 0.4); v.thump(t, 130, 50, 0.2, 0.5);
  }
  fight() { const v = this.v('close', 6); if (!v) return; const t = v.t0; v.thump(t, 110, 42, 0.35, 0.6); v.puff(t, 'pink', 'bandpass', 260, 900, 0.8, 0.09, 0.5, 0.45); v.smp(t, 'burst', 0.16, 0.9); }
  run() { const v = this.v('close', 5); if (!v) return; const t = v.t0; v.puff(t, 'pink', 'bandpass', 400, 1300, 0.8, 0.15, 0.7, 0.36); for (let i = 0; i < 9; i++) this.tick(v, t + 0.05 + i * 0.034, 1500 + i * 45, 0.11); }

  // ---- catch, bag, boat ----
  rustle(v, t, k) { v.smp(t, 'rustle', k, rand(0.85, 1.1)); v.puff(t + 0.05, 'pink', 'bandpass', 700, 400, 1, 0.05, 0.3, k * 0.6); }
  caught(d) {
    const v = this.v('close', 7); if (v) { this.rustle(v, v.t0, 0.42); v.thump(v.t0 + 0.12, 130, 60, 0.12, 0.35); }
    const q = clamp(Math.round(num(d.q, 2)), 1, 3); this.chime([74, 78, 81, 86].slice(0, q + 1), 0.085, 0.24, 0.1);
  }
  /** Soft bell + plucked string, the reward voice shared by catch, purchase and result. */
  chime(notes, step, k, at = 0) {
    const v = this.v('ui', 8); if (!v) return; const lp = v.lp(6500); lp.connect(v.out);
    for (let i = 0; i < notes.length; i++) {
      const t = v.t0 + at + i * step; chain(v.note('bell', notes[i], t, 2.6), v.gain(k * 0.55), lp); chain(v.note('zheng', notes[i], t, 2.4), v.gain(k), lp);
    }
    v.send(this.a.mix.hall, 0.5);
  }
  deposit(d) {
    const v = this.v('close', 6); if (!v) return; const n = clamp(Math.round(num(d.count, 1)), 1, 6); let t = v.t0 + 0.05;
    for (let i = 0; i < n; i++) { v.thump(t, rand(120, 160), 58, 0.16, 0.65); v.puff(t, 'pink', 'bandpass', rand(700, 1100), 380, 1, 0.002, 0.09, 0.6); v.puff(t + 0.03, 'white', 'bandpass', 2600, 1600, 0.9, 0.003, 0.05, 0.16); v.smp(t + 0.05, 'drops', 0.05, 1.3); t += rand(0.2, 0.32); }
  }
  full() { const v = this.v('close', 5); if (!v) return; const t = v.t0; for (const d of [0, 0.16]) v.thump(t + d, 170, 95, 0.12, 0.4, 'triangle'); this.rustle(v, t, 0.2); }
  stolen() {
    const v = this.v('close', 8); if (!v) return; const t = v.t0; v.smp(t, 'crunch', 0.6, 0.75); v.puff(t, 'pink', 'bandpass', 300, 1100, 0.7, 0.12, 0.8, 0.6); this.rustle(v, t + 0.05, 0.3);
    const u = this.v('ui', 6); if (!u) return; [81, 78, 74, 69, 66].forEach((m, i) => chain(u.note('zheng', m, u.t0 + 0.25 + i * 0.075, 1.4), u.gain(0.13), u.out)); u.send(this.a.mix.hall, 0.5);
  }
  grab() { const v = this.v('close', 6); if (!v) return; const t = v.t0; v.smp(t, 'sand', 0.5, 0.9); for (let i = 0; i < 6; i++) this.tick(v, t + 0.05 + i * rand(0.035, 0.06), rand(1300, 2400), 0.2); v.puff(t + 0.02, 'pink', 'bandpass', 300, 600, 1, 0.03, 0.25, 0.45); }

  // ---- knife and teeth ----
  slash() { const v = this.v('close', 7); if (!v) return; v.trim(3.6); const t = v.t0; v.puff(t, 'white', 'bandpass', 900, 3600, 1.3, 0.05, 0.16, 0.5); v.puff(t, 'pink', 'bandpass', 350, 700, 0.8, 0.06, 0.25, 0.4); const o = v.osc('sine', 4150, t, 0.4); const g = v.gain(); v.perc(g.gain, t + 0.04, 0.004, 0.25, 0.035); chain(o, g, v.out); }
  deflect(d) {
    this.calm(d.kind); const v = this.v('close', 9); if (!v) return; v.trim(0.75); const t = v.t0; const k = size(d.kind);
    v.thump(t, 150, 34, 0.45, 1); v.thump(t, 320, 90, 0.09, 0.6, 'triangle'); v.puff(t, 'pink', 'lowpass', 2600, 240, 0.7, 0.001, 0.25, 0.9);
    for (const [f, a] of [[1870, 0.2], [2930, 0.12]]) { const o = v.osc('sine', f, t, 0.5); const g = v.gain(); v.perc(g.gain, t, 0.001, 0.35, a); chain(o, g, v.out); }
    v.puff(t + 0.05, 'pink', 'bandpass', 700, 200, 0.6, 0.05, 0.9, 0.35 + k * 0.3); v.smp(t + 0.04, 'burst', 0.4, 0.85); v.send(this.a.mix.dark, 0.5);
  }
  hurt(d) { const v = this.v('close', 8); if (!v) return; const t = v.t0; const k = clamp01(num(d.amount, 15) / 45); v.thump(t, 120, 40, 0.25, 0.5 + k * 0.4); v.puff(t, 'pink', 'lowpass', 1200, 300, 0.7, 0.001, 0.12, 0.5); if (this.a.under) v.smp(t + 0.04, 'burst', 0.25 + k * 0.2, 1.25); }
  bite(d) {
    this.calm(d.kind); const v = this.v('close', 10); if (!v) return; v.trim(0.72); const t = v.t0; const k = size(d.kind);
    v.smp(t, 'crunch', 0.9, 1.05 - k * 0.45); v.smp(t + 0.09, 'crunch', 0.55, 0.85 - k * 0.3); v.thump(t, 105, 28, 0.5 + k * 0.4, 1);
    v.puff(t, 'pink', 'lowpass', 1800, 160, 0.6, 0.02, 0.9, 0.9); v.puff(t + 0.1, 'pink', 'bandpass', 900, 240, 0.7, 0.1, 1, 0.4); v.smp(t + 0.05, 'burst', 0.5, 0.75); v.send(this.a.mix.dark, 0.5);
  }

  // ---- sharks ----
  find(kind) {
    const l = this.a.game.predators; if (!Array.isArray(l)) return null; let b = null; let bs = Infinity;
    for (const p of l) { if (!p?.pos || (kind && p.kind !== kind)) continue; const s = num(p.dist, 60) - (/charge|attack|rush/.test(p.state) ? 1000 : 0); if (s < bs) { bs = s; b = p; } }
    return b;
  }
  /** Rising rush of water that peaks exactly at impact; its last quarter second opens up — the cue to act. */
  charge(d) {
    const eta = clamp(num(d.eta, 1.5), 0.25, 8); const k = size(d.kind); const p = this.find(d.kind); this.calm(d.kind);
    const v = this.v('close', 10); if (!v) return; v.at(p?.pos, { ref: 14, roll: 0.5, follow: true }); const t = v.t0; const hit = t + eta; v.kind = d.kind;
    const grow = (peak, tail = 0.35) => { const g = v.gain(); g.gain.setValueAtTime(peak * 0.03, t); g.gain.exponentialRampToValueAtTime(peak, hit); g.gain.setTargetAtTime(0, hit, tail / 5); return g; };
    const len = eta + 0.5; const f = v.bp(180, 0.7); v.sweep(f.frequency, t, 170, 950 - k * 350, eta); chain(v.noise('pink', t, len), f, grow(1), v.out);
    chain(v.noise('brown', t, len, 1.2), v.lp(200 - k * 60), grow(0.8 + k * 0.5), v.out);
    const o = v.osc('sawtooth', 40, t, len); v.sweep(o.frequency, t, 50 - k * 18, 92 - k * 34, eta); chain(o, v.lp(300), grow(0.3), v.out);
    const w = Math.min(0.28, eta * 0.5); v.puff(hit - w, 'white', 'bandpass', 1400, 3800, 0.9, w, 0.12, 0.6); // the cue
    this.rush.push(v); if (this.rush.length > 6) this.rush.shift().release(0.1);
  }
  calm(kind) { for (const v of this.rush) if (!kind || v.kind === kind) v.release(0.14); }
  flee(d) { this.calm(d.kind); const v = this.v('sfx', 4); if (!v) return; v.at(this.find(d.kind)?.pos, { ref: 8, roll: 0.8, follow: true }); v.puff(v.t0, 'pink', 'bandpass', 700, 180, 0.7, 0.1, 1.3, 0.7); v.smp(v.t0, 'burst', 0.25, 0.8); }
  /** Something large, over there. */
  spot(d) {
    const v = this.v('music', 8); if (!v) return; const t = v.t0; const k = size(d.kind); const lp = v.lp(240, 1); lp.frequency.linearRampToValueAtTime(900, t + 0.9); lp.frequency.linearRampToValueAtTime(160, t + 3); const g = v.gain(); const len = v.ahr(g.gain, t, 0.7, 0.35, 2, 0.4); chain(lp, g, v.out);
    for (const m of [31, 32, 43 - Math.round(k * 5), 49]) chain(v.note('brass', m, t, len), v.gain(0.55), lp);
    v.thump(t + 0.68, 62, 30, 0.9, 0.45); v.send(this.a.mix.hall, 0.3);
  }
  tail(p, dt, s) {
    if (!p?.pos || (Number.isFinite(p.hp) && p.hp <= 0)) return; let m = this.tails.get(p); if (!m) this.tails.set(p, m = { t: rand(0, 1.5) });
    const boss = !!p.boss; const d = num(p.dist, 99); const k = boss ? 1 : size(p.kind); if (d > (boss ? 95 : 10 + k * 16)) return;
    const fast = /charge|attack|rush|flee/.test(p.state || '');
    if ((m.t -= dt) < 0) {
      m.t = (boss ? (fast ? 0.75 : 1.7) : (fast ? 0.32 : 0.55 + k * 0.7)) * rand(0.94, 1.06); const v = this.v('sfx', boss ? 6 : 2); if (!v) return;
      v.at(p.pos, { ref: boss ? 16 : 4, roll: boss ? 0.8 : 1.1, follow: true }); const t = v.t0;
      if (boss) { v.thump(t + 0.08, 58, 24, 0.75, 1); v.puff(t, 'brown', 'lowpass', 130, 260, 0.7, 0.16, 0.8, 1.6); v.puff(t + 0.05, 'pink', 'bandpass', 170, 420, 0.7, 0.2, 0.7, 0.5); } else v.puff(t, 'pink', 'bandpass', 210 - k * 60, 480 - k * 160, 0.7, 0.12, 0.4, 0.4 + k * 0.4);
    }
    if (boss && d < 60 && (this.growlT -= dt) < 0) { this.growlT = rand(11, 24); this.growl(p.pos, 0.35, rand(0.62, 0.8)); }
  }
  growl(pos, k, rate) {
    if (!this.a.bank.has('roar#0')) { this.a.bank.want('roar#0'); if (k < 0.6) return; }
    const v = this.v('sfx', k > 0.6 ? 10 : 5); if (!v) return; v.at(pos, { ref: 22, roll: 0.7, follow: true }); const t = v.t0; const s = v.sample('roar', t, rate);
    s.playbackRate.setValueAtTime(rate * 0.92, t); s.playbackRate.linearRampToValueAtTime(rate, t + 0.5); s.playbackRate.linearRampToValueAtTime(rate * 0.8, t + 4);
    chain(s, v.shaper(2), v.gain(k * 0.2), v.out); v.send(this.a.mix.dark, 0.8); return v;
  }
  roar() {
    const p = this.a.boss(); const v = this.growl(p?.pos, 0.61, 0.9); if (!v) return; const t = v.t0;
    const o = v.osc('sine', 38, t, 4); v.sweep(o.frequency, t, 46, 25, 3.4); const g = v.gain(); v.ahr(g.gain, t, 0.3, 1.4, 1.8, 0.16); chain(o, g, v.out); // felt more than heard
    v.puff(t + 0.1, 'brown', 'lowpass', 500, 120, 0.6, 0.4, 3, 0.2); const c = this.v('close', 6); if (c) { c.smp(c.t0 + 0.25, 'rustle', 0.2, 0.5); c.smp(c.t0 + 0.4, 'burst', 0.25, 0.6); }
  }
  bossDead() {
    this.calm(); const p = this.a.boss(); const v = this.growl(p?.pos, 0.61, 0.55); if (v) { v.thump(v.t0 + 2.2, 70, 20, 2.4, 0.4); v.puff(v.t0 + 2.1, 'brown', 'lowpass', 400, 60, 0.6, 0.2, 4, 0.3); }
    const c = this.v('close', 7); if (c) for (let i = 0; i < 4; i++) c.smp(c.t0 + 1 + i * 0.7, 'burst', 0.35 - i * 0.06, 0.8 - i * 0.12);
  }

  // ---- staged moments ----
  /** Neoprene boots on boards, or on an aluminium rung. */
  step(rung) { const v = this.v('close', 5); if (!v) return; const t = v.t0; if (rung) { v.thump(t, 300, 170, 0.06, 0.3); const o = v.osc('sine', rand(760, 900), t, 0.4); const g = v.gain(); v.perc(g.gain, t, 0.001, 0.26, 0.07); chain(o, g, v.out); v.smp(t + 0.05, 'drops', 0.2, 1.1); } else { v.thump(t, 150, 70, 0.11, 0.55); v.smp(t, 'wood', 0.13, rand(0.7, 0.85)); v.puff(t + 0.01, 'pink', 'bandpass', 900, 500, 1, 0.004, 0.08, 0.2); } }
  /** Air past the ears on the way down. */
  leap() { const v = this.v('close', 6); if (!v) return; v.puff(v.t0, 'pink', 'bandpass', 320, 1100, 0.7, 0.6, 0.18, 0.5); this.a.diver.gasp?.(0.5, 0.2, 1); }
  /** Something the size of a bus goes by: pressure more than sound. */
  loom() { const v = this.v('music', 9); if (!v) return; const t = v.t0; const o = v.osc('sine', 34, t, 8.5); v.sweep(o.frequency, t + 1.5, 40, 27, 6); const g = v.gain(); v.ahr(g.gain, t + 0.8, 3, 1, 3.4, 0.55); chain(o, g, v.out); const h = this.v('body', 8); if (h) for (let i = 0; i < 6; i++) { h.thump(h.t0 + 0.6 + i * 1.02, 64, 40, 0.2, 0.42); h.thump(h.t0 + 0.9 + i * 1.02, 72, 44, 0.16, 0.26); } }

  // ---- crossing the surface ----
  plunge() {
    const v = this.v('body', 10); const c = this.v('close', 10); if (!v || !c) { v?.dispose(); c?.dispose(); return; } const t = c.t0; v.trim(0.6); c.trim(0.6);
    const dry = this.v('ui', 9); // the slap is heard with ears still in the air
    if (dry) { dry.trim(0.6); dry.puff(t, 'white', 'bandpass', 2600, 700, 0.4, 0.004, 0.35, 0.8); dry.puff(t + 0.03, 'pink', 'highpass', 900, 500, 0.5, 0.02, 0.6, 0.5); dry.smp(t + 0.05, 'drops', 0.3, 1); }
    v.thump(t + 0.02, 95, 26, 0.8, 1.2);
    c.puff(t + 0.05, 'pink', 'lowpass', 3400, 190, 0.6, 0.06, 1.9, 1.1); c.puff(t + 0.08, 'brown', 'lowpass', 420, 90, 0.6, 0.05, 2, 1.3); // the roar of white water closing overhead
    c.smp(t + 0.08, 'burst', 0.95, 0.72); c.smp(t + 0.3, 'burst', 0.7, 0.95); c.smp(t + 0.9, 'exhale', 0.4, 0.9); c.smp(t + 1.7, 'trickle', 0.3, 0.9); c.smp(t + 2.5, 'trickle', 0.18, 1.2);
  }
  submerge() { const v = this.v('close', 7); if (!v) return; const t = v.t0; v.puff(t, 'pink', 'lowpass', 2400, 260, 0.6, 0.02, 0.7, 0.55); v.smp(t, 'burst', 0.4, 0.95); v.smp(t + 0.1, 'glug', 0.35, 1); }
  breach(out) {
    const v = this.v('close', 9); if (!v) return; const t = v.t0; v.puff(t, 'white', 'bandpass', 700, 2600, 0.5, 0.05, 0.7, 0.4); v.puff(t, 'pink', 'highpass', 600, 1200, 0.5, 0.03, 0.9, 0.3); v.smp(t + 0.05, 'drops', 0.35, 1); v.smp(t + 0.5, 'drops', 0.2, 1.25);
    if (out) { v.thump(t + 0.55, 120, 55, 0.2, 0.6); v.thump(t + 0.85, 140, 60, 0.14, 0.45); v.smp(t + 0.9, 'wood', 0.12, 0.8); v.smp(t + 1.1, 'drops', 0.24, 0.9); }
    this.a.diver.gasp(0.9, 0.38, 1); const d = this.a.diver; d.out = true; d.breathT = 1.05;
  }

  // ---- dive computer, phone, menus ----
  beeps(n, f, gap, k) { const v = this.v('ui', 7); if (!v) return; const lp = v.lp(5200); lp.connect(v.out); for (let i = 0; i < n; i++) { const t = v.t0 + i * gap; for (const [m, a] of [[1, 1], [3, 0.18]]) { const g = v.gain(); v.ahr(g.gain, t, 0.003, 0.055, 0.03, k * a); chain(v.osc('sine', f * m, t, 0.12), g, lp); } } }
  refill() { const v = this.v('close', 5); if (!v) return; const t = v.t0; v.puff(t, 'white', 'highpass', 2600, 4200, 0.7, 0.05, 1.3, 0.28); v.puff(t, 'pink', 'bandpass', 700, 1500, 3, 0.1, 1.2, 0.3); this.tick(v, t, 1300, 0.3); this.tick(v, t + 1.25, 1000, 0.36); this.beeps(2, 2093, 0.11, 0.06); }
  msg(d) {
    const v = this.v('ui', 6); if (!v) return; const t = v.t0;
    if (d.from === 'me') { const o = v.osc('sine', 520, t, 0.16); v.sweep(o.frequency, t, 440, 880, 0.07); const g = v.gain(); v.perc(g.gain, t, 0.004, 0.09, 0.11); chain(o, g, v.out); v.puff(t, 'white', 'bandpass', 1600, 4000, 1, 0.03, 0.09, 0.05); return; }
    if (d.from === 'sys') { this.beeps(1, 1760, 0.1, 0.05); return; }
    for (const [at, f] of [[0, 1174.7], [0.11, 1760]]) for (const [m, k, l] of [[1, 0.17, 0.4], [2.76, 0.05, 0.1], [4, 0.02, 0.06]]) { const g = v.gain(); v.perc(g.gain, t + at, 0.002, l, k); chain(v.osc('sine', f * m, t + at, l + 0.08), g, v.out); }
    const b = v.gain(); const l = v.ahr(b.gain, t, 0.01, 0.16, 0.05, 0.05); chain(v.osc('square', 158, t, l), v.lp(700), b, v.out); v.send(this.a.mix.hall, 0.12); // buzz on the table
  }
  move() { const v = this.v('ui', 2); if (!v) return; const t = v.t0; const o = v.osc('sine', 760, t, 0.08); v.sweep(o.frequency, t, 820, 600, 0.03); const g = v.gain(); v.perc(g.gain, t, 0.001, 0.035, 0.07); chain(o, g, v.out); v.puff(t, 'white', 'bandpass', 2600, 2000, 2, 0.0005, 0.012, 0.09); }
  ok() { const v = this.v('ui', 4); if (!v) return; const t = v.t0; v.thump(t, 420, 230, 0.08, 0.14); if (this.a.bank.has('zheng#74')) chain(v.note('zheng', 74, t, 0.9), v.gain(0.11), v.out); v.puff(t, 'white', 'bandpass', 2200, 1500, 1.5, 0.0005, 0.02, 0.12); v.send(this.a.mix.hall, 0.2); }
  buy() { const v = this.v('ui', 6); if (!v) return; const t = v.t0; [0, 0.06, 0.13].forEach((d, i) => { for (const f of [3520, 5140, 6930]) { const g = v.gain(); v.perc(g.gain, t + d, 0.0008, 0.16, 0.035); chain(v.osc('sine', f * (1 + i * 0.04), t + d, 0.24), g, v.out); } }); this.chime([69, 74, 78], 0.07, 0.17, 0.16); }
  toast() { this.beeps(1, 1318, 0.1, 0.035); }

  // ---- kitchen ----
  chop(v, t, k) { v.thump(t, 230, 120, 0.07, 0.5 * k); v.puff(t, 'pink', 'bandpass', 1500, 800, 1.2, 0.0006, 0.045, 0.8 * k); v.puff(t, 'white', 'highpass', 3500, 3500, 0.7, 0.0004, 0.012, 0.3 * k); }
  beat(d) {
    const i = num(d.i, 0) | 0; const s = clamp01(num(d.score, 0.5)); const v = this.v('close', 7); if (!v) return; const t = v.t0;
    if (i === 0) { const n = s > 0.8 ? 5 : 3; const gap = s > 0.8 ? 0.085 : 0.13; for (let j = 0; j < n; j++) this.chop(v, t + 0.15 + j * gap * (s < 0.4 ? rand(0.7, 1.4) : 1), 0.4 + (j === n - 1 ? 0.2 : 0)); }
    else if (i === 1) v.puff(t + 0.25, 'white', 'highpass', 2600, 4200, 0.6, 0.05, 1.2, 0.16); // the rest is played by act()
    else this.ding(0.5);
    if (s > 0.8) this.chime([81, 86], 0.09, 0.12, 0.3);
  }
  ding(at = 0) {
    const v = this.v('ui', 7); if (!v) return; const t = v.t0 + at; v.thump(t, 520, 330, 0.06, 0.2);
    for (const [f, k, l] of [[1865, 0.15, 1.1], [1871, 0.1, 0.9], [4420, 0.07, 0.6], [7300, 0.03, 0.3]]) { const g = v.gain(); v.perc(g.gain, t, 0.001, l, k); chain(v.osc('sine', f, t, l + 0.1), g, v.out); } v.send(this.a.mix.hall, 0.3);
  }
  /** Small and warm: the first bars of the home tune over a soft chord. */
  result(d) {
    const st = clamp(Math.round(num(d.stars, 2)), 0, 3); const v = this.v('music', 9); if (!v) return; const t = v.t0 + 0.35; const lp = v.lp(5500); lp.connect(v.out);
    const tune = st >= 3 ? [[0, 69], [0.3, 71], [0.6, 74], [0.9, 78], [1.5, 76], [1.8, 78], [2.1, 81]] : st === 2 ? [[0, 69], [0.3, 71], [0.6, 74], [1.2, 78]] : [[0, 69], [0.35, 66], [0.7, 64], [1.2, 62]];
    for (const [at, m] of tune) { chain(v.note('zheng', m, t + at, 3), v.gain(0.3), lp); if (st > 1) chain(v.note('bell', m, t + at, 3), v.gain(0.13), lp); }
    const last = t + tune[tune.length - 1][0]; for (const m of st > 1 ? [38, 45, 50, 57, 62] : [35, 47, 54]) chain(v.note('guitar', m, last + (m - 38) * 0.004 + 0.02, 2.8), v.gain(0.24), lp);
    const g = v.gain(); const l = v.ahr(g.gain, t, 1, 2, 2, 0.2); g.connect(lp); for (const m of st > 1 ? [50, 57, 62, 66] : [47, 54, 57]) chain(v.note('warm', m, t, l), g); v.send(this.a.mix.hall, 0.3);
  }
  blackout() { const v = this.v('body', 10); if (v) { v.thump(v.t0, 70, 24, 1.6, 1); for (let i = 0; i < 4; i++) { const t = v.t0 + 0.9 + i * (1.1 + i * 0.25); v.thump(t, 66, 40, 0.24, 0.6 - i * 0.13); v.thump(t + 0.32, 74, 44, 0.2, 0.4 - i * 0.09); } } const c = this.v('ui', 8); if (!c) return; const g = c.gain(); const l = c.ahr(g.gain, c.t0, 0.5, 1, 2.5, 0.035); chain(c.osc('sine', 3150, c.t0, l), g, c.out); c.puff(c.t0, 'pink', 'lowpass', 900, 90, 0.6, 0.1, 2.6, 0.5); }
}
