// The sea, above and below: continuous beds plus sparse one-off events on timers.
import { Bed, chain } from './voice.js';
import { clamp01, lerp, rand, smooth } from './dsp.js';

/** Stereo looping noise: two decorrelated reads of one buffer, hard-ish left and right. */
function wide(v, name, t, rate, out, w = 0.8) {
  chain(v.noise(name, t, null, rate), v.pan(-w), out);
  chain(v.noise(name, t, null, rate * 1.013), v.pan(w), out);
}
/** Slow wobble of a parameter by ±depth. */
function lfo(v, param, hz, depth, t, type = 'sine') { chain(v.osc(type, hz, t, null), v.gain(depth), param); }

export class Ambience {
  constructor(a) {
    const { pool, mix } = a; this.a = a;
    const bed = (dest, build, needs) => new Bed(pool, dest, build, needs);
    // Open air. Two swells at unrelated periods never quite repeat.
    this.sea = bed(mix.air, (v, out, t) => {
      for (const [hz, f, d] of [[0.093, 420, 0.32], [0.141, 760, 0.2]]) {
        const g = v.gain(0.42); lfo(v, g.gain, hz, d, t); const lp = v.lp(f, 0.4); lfo(v, lp.frequency, hz, f * 0.4, t);
        chain(lp, v.hp(70), g, out); wide(v, 'pink', t, 0.8 + hz, lp);
      }
    }, 'pink#0');
    this.wind = bed(mix.air, (v, out, t) => {
      const f = v.bp(420, 0.7); lfo(v, f.frequency, 0.071, 130, t); lfo(v, f.frequency, 0.23, 60, t);
      const g = v.gain(0.6); lfo(v, g.gain, 0.053, 0.25, t); lfo(v, g.gain, 0.19, 0.14, t);
      wide(v, 'pink', t, 1.1, f); chain(f, g, out);
    }, 'pink#0');
    this.gale = bed(mix.air, (v, out, t) => { // a roar with two whistling edges (stays and masts)
      const lp = v.lp(620, 0.5); lfo(v, lp.frequency, 0.11, 260, t); const g = v.gain(0.75); lfo(v, g.gain, 0.083, 0.3, t);
      wide(v, 'pink', t, 0.9, lp); chain(lp, g, out);
      for (const [f, hz, k] of [[540, 0.13, 0.5], [830, 0.21, 0.28]]) {
        const w = v.bp(f, 14); lfo(v, w.frequency, hz, f * 0.16, t); const wg = v.gain(k * 0.6); lfo(v, wg.gain, hz * 1.7, k * 0.55, t);
        chain(v.noise('pink', t, null), w, wg, v.pan(rand(-0.6, 0.6)), out);
      }
    }, 'pink#0');
    this.rain = bed(mix.air, (v, out, t) => { const h = v.hp(1500, 0.4); wide(v, 'white', t, 0.9, h); chain(h, v.lp(7500, 0.4), out); });
    // Below. A body you feel, a slow wash, the reef's crackle, and pressure.
    this.body = bed(mix.under, (v, out, t) => {
      const lp = v.lp(210, 0.4); lfo(v, lp.frequency, 0.061, 70, t); const g = v.gain(0.8); lfo(v, g.gain, 0.043, 0.22, t);
      wide(v, 'brown', t, 0.8, lp, 0.6); chain(lp, g, out);
    }, 'brown#0');
    this.wash = bed(mix.under, (v, out, t) => {
      const f = v.bp(520, 0.5); lfo(v, f.frequency, 0.089, 200, t); const g = v.gain(0.5); lfo(v, g.gain, 0.117, 0.35, t);
      wide(v, 'pink', t, 0.6, f, 0.9); chain(f, g, out);
    }, 'pink#0');
    this.shrimp = bed(mix.under, (v, out, t) => {
      chain(v.noise('shrimp', t, null, 1), out); chain(v.noise('shrimp', t, null, 0.71), v.lp(2400, 0.5), v.gain(0.8), out);
    }, 'shrimp#0');
    this.press = bed(mix.under, (v, out, t) => {
      for (const [f, q, hz, k] of [[43, 9, 0.037, 1], [64.5, 12, 0.053, 0.7], [97, 16, 0.029, 0.5]]) {
        const b = v.bp(f, q); const g = v.gain(k * 2.4); lfo(v, g.gain, hz, k * 1.4, t); lfo(v, b.frequency, hz * 1.6, f * 0.03, t);
        chain(v.noise('brown', t, null, 1.1), b, g, out);
      }
    }, 'brown#0');
    this.lapT = 1; this.gullT = 9; this.creakT = 6; this.strike = 0; this.groanT = 12; this.whaleT = rand(50, 110); this.bubT = 8;
  }

  /** s: { air 0..1, under 0..1, depth, storm, weather, reef 0..1 } */
  update(now, dt, s) {
    const { air, under, depth, storm, weather } = s; const deep = smooth(30, 80, depth); const surf = 1 - smooth(2, 16, depth);
    this.sea.level(air * (storm ? 0.42 : 0.26) + under * surf * 0.5, now); // the swell is heard from just below, through the lid
    this.wind.level(air * (storm ? 0.2 : weather === 'night' ? 0.05 : 0.09), now, 1);
    this.gale.level(storm ? air * 0.3 : 0, now, 1); this.rain.level(storm ? air * 0.08 + under * surf * 0.05 : 0, now, 1);
    this.body.level(under * lerp(0.15, 0.2, deep), now); this.wash.level(under * (0.1 - deep * 0.04 + surf * (storm ? 0.2 : 0.05)), now);
    const reef = s.reef * (1 - smooth(10, 34, depth));
    this.shrimp.level(under * reef * (weather === 'night' ? 0.5 : 0.34), now, 1);
    this.press.level(under * smooth(36, 75, depth) * 0.13, now, 2);

    if (air > 0.5) {
      if ((this.lapT -= dt) < 0) { this.lapT = rand(storm ? 0.6 : 0.9, storm ? 1.7 : 3.2); this.lap(storm ? 1.6 : 1); }
      if ((this.creakT -= dt) < 0) { this.creakT = rand(storm ? 2.5 : 7, storm ? 6 : 17); this.rigging(storm ? 1.5 : 1); }
      if (!storm && weather !== 'night' && (this.gullT -= dt) < 0) { this.gullT = rand(18, 48); this.gull(); }
    } else if (under > 0.5) {
      if (depth > 40 && (this.groanT -= dt) < 0) { this.groanT = rand(13, 34) * (1.3 - deep * 0.5); this.groan(clamp01((depth - 35) / 40)); }
      if (!storm && (this.whaleT -= dt) < 0) { this.whaleT = rand(100, 220); this.whale(); }
      if ((this.bubT -= dt) < 0) { this.bubT = rand(6, 20); this.seep(); }
    }
    if (storm && air + under > 0.3 && this.strike > 0 && (this.strike -= dt) <= 0) this.thunder(Math.random()); // follows the flash
  }

  /** A wavelet slapping and gurgling along the hull. */
  lap(k) {
    const { pool, mix } = this.a; const v = pool.voice(mix.air, 1); if (!v) return;
    const t = v.t0; const p = v.pan(rand(-0.9, 0.9)); p.connect(v.out);
    v.puff(t, 'pink', 'bandpass', rand(380, 560), rand(750, 1100), 0.6, rand(0.12, 0.3), rand(0.5, 1), 0.2 * k, p);
    if (Math.random() < 0.75) v.smp(t + rand(0.05, 0.25), 'glug', rand(0.05, 0.12) * k, rand(0.8, 1.35), p);
    if (Math.random() < 0.6) v.smp(t + rand(0.1, 0.3), 'drops', rand(0.03, 0.07) * k, rand(0.8, 1.2), p);
  }
  rigging(k) {
    const { pool, mix } = this.a; const v = pool.voice(mix.air, 1); if (!v) return;
    const p = v.pan(rand(-0.7, 0.7)); chain(p, v.lp(2600), v.out); v.smp(v.t0, 'wood', rand(0.03, 0.07) * k, rand(0.6, 1), p);
    if (Math.random() < 0.3 * k) { // a shackle ticks against the mast
      const t = v.t0 + rand(0.4, 1.2);
      for (const f of [2130, 3370]) { const o = v.osc('sine', f, t, 0.5); const g = v.gain(); v.perc(g.gain, t, 0.001, 0.4, 0.008 * k); chain(o, g, p); }
    }
  }
  /** Herring gull: a falling series of nasal "kyow"s, far away. */
  gull() {
    const { pool, mix } = this.a; const v = pool.voice(mix.air, 1); if (!v) return;
    const n = 2 + ((Math.random() * 5) | 0); let t = v.t0 + 0.02; const base = rand(0.9, 1.12); const p = v.pan(rand(-0.9, 0.9));
    const f1 = v.bp(1750 * base, 2.2); const f2 = v.bp(3100 * base, 4); const m = v.gain(rand(0.035, 0.075));
    chain(f1, m); chain(f2, v.gain(0.5), m); chain(m, v.lp(4200), p, v.out);
    for (let i = 0; i < n; i++) {
      const d = i ? rand(0.2, 0.28) : 0.5; const b = base * (1 - i * 0.025) * 820;
      const o = v.osc('sawtooth', b, t, d + 0.12); const g = v.gain();
      o.frequency.setValueAtTime(b * 0.86, t); o.frequency.exponentialRampToValueAtTime(b * 1.42, t + d * 0.28); o.frequency.exponentialRampToValueAtTime(b * 0.9, t + d);
      v.ahr(g.gain, t, 0.03, d * 0.55, d * 0.4, 1 - i * 0.08); g.connect(f1); g.connect(f2); o.connect(g);
      t += d + rand(0.1, 0.16);
    }
    v.send(mix.hall, 0.5);
  }
  thunder(near) {
    if (!this.a.bank.has('thunder#0')) { this.a.bank.want('thunder#0'); this.strike = 1; return; }
    this.a.bank.want('thunder#1');
    const { pool, mix } = this.a; const under = this.a.under; const v = pool.voice(under ? mix.under : mix.air, 3); if (!v) return;
    const f = v.lp(under ? 160 : lerp(500, 5000, near * near), 0.4); chain(v.sample('thunder', v.t0, rand(0.75, 1.05)), f, v.pan(rand(-0.6, 0.6)), v.gain(lerp(0.18, 0.42, near) * (under ? 0.7 : 1)), v.out);
  }
  /** Rock, hull or something else shifting in the deep. */
  groan(k) {
    const { pool, mix } = this.a; const v = pool.voice(mix.under, 2); if (!v) return;
    const s = v.sample('groan', v.t0, rand(0.16, 0.34)); chain(s, v.lp(rand(260, 480), 0.6), v.pan(rand(-0.9, 0.9)), v.gain(rand(0.14, 0.3) * k), v.out); v.send(mix.dark, 0.9);
  }
  /** Humpback-like phrase: gliding moans, very far. */
  whale() {
    const { pool, mix } = this.a; const v = pool.voice(mix.under, 2); if (!v) return;
    let t = v.t0 + 0.05; const n = 3 + ((Math.random() * 3) | 0); const p = v.pan(rand(-0.8, 0.8)); const lp = v.lp(1100, 0.5); chain(lp, p, v.out);
    let f = rand(170, 260);
    for (let i = 0; i < n; i++) {
      const d = rand(1.3, 3); const to = clamp01(Math.random()) < 0.5 ? f * rand(1.25, 1.9) : f * rand(0.55, 0.8); const g = v.gain(); const vib = v.osc('sine', rand(4, 6), t, d * 1.6); const vg = v.gain(f * 0.008); vib.connect(vg);
      for (const [h, k] of [[1, 1], [2, 0.35], [3, 0.16]]) {
        const o = v.osc('sine', f * h, t, d * 1.6); o.frequency.setValueAtTime(f * h, t); o.frequency.exponentialRampToValueAtTime(f * h * 1.04, t + d * 0.4); o.frequency.exponentialRampToValueAtTime(to * h, t + d);
        vg.connect(o.frequency); chain(o, v.gain(k), g);
      }
      v.ahr(g.gain, t, d * 0.3, d * 0.35, d * 0.7, 0.055); g.connect(lp); t += d * rand(1.15, 1.7); f = Math.min(620, Math.max(120, to * rand(0.8, 1.25)));
    }
    v.send(mix.dark, 1.4);
  }
  /** A few bubbles escaping from the reef somewhere. */
  seep() {
    const { pool, mix } = this.a; const v = pool.voice(mix.under, 1); if (!v) return;
    const p = v.pan(rand(-1, 1)); p.connect(v.out); v.smp(v.t0, 'trickle', rand(0.03, 0.08), rand(0.7, 1.3), p);
  }
}
