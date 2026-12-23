// Everything the diver's own body makes: regulator breathing, heart, fins, water past the mask.
import { Bed, chain } from './voice.js';
import { clamp01, lerp, num, rand, smooth } from './dsp.js';

export class Diver {
  constructor(a) {
    this.a = a; const { pool, mix } = a;
    this.breathT = 1.5; this.out = false; this.period = 4.6; this.heartT = 0; this.finT = 0; this.side = 1; this.effort = 0; this.stress = 0; this.hold = 0;
    this.flow = new Bed(pool, mix.close, (v, out, t) => {
      const f = v.bp(300, 0.6); const p1 = v.pan(-0.7); const p2 = v.pan(0.7); p1.connect(f); p2.connect(f);
      chain(v.noise('pink', t, null, 0.8), p1); chain(v.noise('pink', t, null, 0.83), p2); chain(f, out); return f.frequency;
    }, 'pink#0');
  }
  reset() { this.breathT = 1.4; this.out = false; this.effort = this.stress = 0; this.heartT = 0.5; }

  /** s: { on, under, kick, speed, danger, air 0..1 fraction, hp 0..1 fraction } */
  update(now, dt, s) {
    this.flow.level(s.on && s.under ? smooth(0.4, 5, s.speed) * 0.55 : 0, now, 0.25);
    if (this.flow.ctl && s.on) this.flow.g && this.flow.ctl.setTargetAtTime(220 + Math.min(8, num(s.speed)) * 90, now, 0.3);
    if (!s.on) { this.stress = 0; return; }
    const low = 1 - smooth(0.05, 0.3, s.air); const hurt = 1 - smooth(0.1, 0.45, s.hp);
    this.effort += (s.kick - this.effort) * (1 - Math.exp(-dt / (s.kick > this.effort ? 5 : 11))); // breath catches up with work slowly
    const st = clamp01(Math.max(s.danger, low * 0.85, hurt * 0.8)); this.stress += (st - this.stress) * (1 - Math.exp(-dt / (st > this.stress ? 0.7 : 5)));
    const push = clamp01(this.effort * 0.65 + this.stress * 0.6);

    if ((this.breathT -= dt) < 0) {
      this.out = !this.out;
      if (this.out) { // out === true: this half-cycle is the inhale, the exhale follows
        this.period = lerp(4.8, 1.9, push) * rand(0.93, 1.08); const d = this.period * 0.36; this.breathT = d + this.period * 0.07;
        if (s.under) this.inhale(d, push, low); else this.gasp(d, 0.05 + push * 0.12, 1);
      } else {
        const d = this.period * 0.42; this.breathT = d + this.period * 0.15;
        if (s.under) this.exhale(d, push); else this.gasp(d, 0.04 + push * 0.09, 0);
      }
    }
    if ((this.heartT -= dt) < 0) {
      this.heartT = 60 / lerp(66, 148, this.stress);
      const k = smooth(0.28, 0.85, this.stress); if (k > 0.02) this.beat(k);
    }
    if (s.kick > 0.06 && s.speed > 0.2) {
      if ((this.finT -= dt) < 0) { this.finT = lerp(0.95, 0.4, s.kick) * rand(0.92, 1.08); this.side = -this.side; this.fin(s.kick, s.under); }
    } else this.finT = Math.min(this.finT, 0.12);
  }

  /** Second-stage regulator: valve tick, tight hiss with a rattling diaphragm, chest resonance. */
  inhale(d, push, low) {
    const { pool, mix } = this.a; const v = pool.voice(mix.close, 7); if (!v) return;
    const t = v.t0; const lvl = 0.24 + push * 0.12;
    const g = v.gain(); const len = v.ahr(g.gain, t, d * 0.16, d * 0.62, d * 0.24, lvl);
    const rattle = v.gain(1); const w = v.osc('sawtooth', 24 + push * 11, t, len); w.frequency.linearRampToValueAtTime(30 + push * 16, t + d);
    chain(w, v.lp(160), v.gain(0.2 + low * 0.22), rattle.gain);
    const src = v.noise('white', t, len, 1);
    const a = v.bp(1250 + low * 350, 0.8); const b = v.bp(2900 + low * 500, 1.6); const c = v.bp(520, 1.2);
    a.frequency.linearRampToValueAtTime(1700 + low * 500, t + d);
    chain(src, a, rattle); chain(src, b, v.gain(0.8), rattle); chain(src, c, v.gain(0.5), rattle); chain(rattle, g, v.out);
    v.puff(t, 'white', 'bandpass', 2400, 1500, 3, 0.002, 0.03, 0.12); v.puff(t + d, 'white', 'bandpass', 1500, 900, 3, 0.002, 0.04, 0.08);
  }
  /** Exhaust: a burst of many small ringing bubbles that tumbles up past the ears. */
  exhale(d, push) {
    const { pool, mix } = this.a; const v = pool.voice(mix.close, 6); if (!v) return;
    const t = v.t0; const lvl = 0.16 + push * 0.05; const r = Math.min(1.5, Math.max(0.75, 1.35 / d));
    const hp = v.hp(110); hp.connect(v.out);
    v.smp(t + 0.02, 'exhale', lvl, r * rand(0.92, 1.08), hp); if (d > 1.1) v.smp(t + d * 0.36, 'exhale', lvl * 0.7, r * rand(0.78, 0.95), hp);
    const g = v.gain(); const len = v.ahr(g.gain, t, 0.06, d * 0.5, d * 0.5, 0.045 + push * 0.03); const am = v.gain(0.6);
    chain(v.noise('brown', t, len, 3), v.lp(24), v.gain(3), am.gain); // irregular gurgle
    chain(v.noise('pink', t, len), v.bp(360, 0.7), am, g, v.out);
    v.smp(t + d * 0.8, 'trickle', lvl * 0.4, rand(0.9, 1.3), hp);
  }
  /** Mouth breathing at the surface. way 1 = in, 0 = out. */
  gasp(d, lvl, way) {
    const { pool, mix } = this.a; const v = pool.voice(mix.close, 6); if (!v) return;
    const t = v.t0; const g = v.gain(); const len = v.ahr(g.gain, t, d * (way ? 0.45 : 0.12), d * 0.2, d * 0.5, lvl); const src = v.noise('pink', t, len, 1.2);
    for (const [f, q, k] of way ? [[780, 2.4, 1], [1750, 3, 0.8], [3300, 2, 0.5]] : [[560, 1.8, 1], [1250, 2.5, 0.6], [2600, 2, 0.25]]) {
      const b = v.bp(f, q); b.frequency.linearRampToValueAtTime(f * (way ? 1.18 : 0.86), t + d); chain(src, b, v.gain(k), g);
    }
    g.connect(v.out);
  }
  beat(k) {
    const { pool, mix } = this.a; const v = pool.voice(mix.body, 7); if (!v) return;
    const t = v.t0; const gap = lerp(0.3, 0.17, this.stress);
    const lvl = 0.17 * k; const sh = v.shaper(2.2); sh.connect(v.out);
    for (const [at, f, p] of [[0, 74, 1], [gap, 88, 0.66]]) {
      const o = v.osc('sine', f, t + at, 0.3); v.sweep(o.frequency, t + at, f, f * 0.55, 0.11); const g = v.gain(); v.perc(g.gain, t + at, 0.008, 0.2, lvl * p); chain(o, g, sh);
    }
  }
  fin(k, under) {
    const { pool, mix } = this.a; const v = pool.voice(mix.close, 3); if (!v) return;
    const p = v.pan(this.side * 0.4); p.connect(v.out);
    if (under) v.puff(v.t0, 'pink', 'bandpass', 170 + k * 60, 330 + k * 260, 0.8, 0.13, 0.4, 0.1 + k * 0.24, p);
    else { v.puff(v.t0, 'pink', 'bandpass', 700, 1500, 0.6, 0.03, 0.3, 0.06 + k * 0.1, p); v.smp(v.t0 + 0.05, 'drops', 0.05 + k * 0.07, rand(0.8, 1.2), p); }
  }
}
