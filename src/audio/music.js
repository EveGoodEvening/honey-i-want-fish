// Adaptive score. Every layer is a small sequencer with its own gain; layers fade in and out independently
// and only schedule notes while audible. One tune (THEME) runs through the whole game: plucked at home,
// hinted at by bells under water, in full at the end.
import { Pool, Smooth, chain } from './voice.js';
import { clamp, num, pick, rand, smooth } from './dsp.js';

const AHEAD = 0.4; // seconds scheduled in advance: survives a slow frame
// 8 bars of eighths in D pentatonic: [step, midi, length in steps, accent]
const THEME = [
  [0, 69, 3, 1], [3, 71, 1, 0.7], [4, 69, 2, 0.8], [6, 66, 2, 0.75], [8, 64, 3, 0.9], [11, 66, 1, 0.6], [12, 69, 4, 0.85],
  [16, 71, 3, 1], [19, 74, 1, 0.8], [20, 71, 2, 0.8], [22, 69, 2, 0.75], [24, 66, 5, 0.9], [30, 64, 1, 0.55], [31, 66, 1, 0.6],
  [32, 69, 3, 1], [35, 71, 1, 0.7], [36, 74, 2, 1], [38, 71, 2, 0.8], [40, 69, 2, 0.85], [42, 66, 2, 0.7], [44, 64, 4, 0.8],
  [48, 66, 2, 0.85], [50, 69, 2, 0.75], [52, 64, 2, 0.8], [54, 66, 2, 0.65], [56, 62, 8, 0.95],
];
const D = { bass: 38, arp: [50, 57, 62, 64, 66], pad: [50, 57, 62, 66] }; const Bm = { bass: 35, arp: [47, 54, 59, 62, 66], pad: [47, 54, 57, 62] };
const G = { bass: 43, arp: [50, 55, 59, 62, 69], pad: [43, 50, 59, 62] }; const A = { bass: 45, arp: [52, 57, 59, 64, 69], pad: [45, 52, 57, 64] };
const HARMONY = [D, Bm, G, D, Bm, G, A, D];
const ARP = [0, 1, 2, 4, 3, 2, 1, 2];

const HOME = {
  title: { bpm: 66, tune: [0, 1, 0, 1], arp: 0.85, pad: 1 }, order: { bpm: 70, tune: [0, 0, 1, 0], arp: 0.6, pad: 0.8 },
  cook: { bpm: 92, tune: [1, 0, 1, 1], arp: 1, pad: 0.35, tap: 1 }, result: { bpm: 68, tune: [0, 1, 0, 0], arp: 0.6, pad: 0.8 }, shop: { bpm: 78, tune: [0, 1, 0, 1], arp: 0.9, pad: 0.6 },
};
// Under water: slow chords (low → high) and the notes the bells may use.
const SEA = {
  morning: { bright: 1, bells: [74, 76, 78, 81, 83, 86], chords: [[38, 57, 62, 64, 69], [43, 55, 62, 66, 71], [40, 55, 59, 66, 71], [45, 57, 61, 64, 71]] },
  noon: { bright: 1.25, bells: [74, 76, 79, 81, 83, 86], chords: [[43, 59, 62, 69, 74], [48, 55, 64, 67, 71], [40, 55, 59, 66, 74], [38, 57, 62, 66, 69]] },
  dusk: { bright: 0.8, bells: [71, 73, 74, 78, 81], chords: [[35, 54, 57, 61, 66], [43, 54, 59, 62, 69], [42, 57, 61, 64, 68], [40, 55, 59, 62, 66]] },
  night: { bright: 0.6, bells: [75, 79, 82, 84, 87], chords: [[36, 55, 58, 62, 63], [44, 55, 60, 63, 70], [41, 56, 60, 63, 67], [43, 55, 60, 62, 65]] },
  blue: { bright: 1.15, bells: [76, 78, 81, 83, 85, 88], chords: [[45, 57, 59, 64, 71], [42, 57, 61, 64, 68], [38, 57, 61, 64, 69], [40, 56, 59, 66, 71]] },
  storm: { bright: 0.5, bells: [72, 73, 79, 80], chords: [[36, 55, 60, 61, 67], [37, 56, 60, 63, 68], [34, 53, 58, 61, 65], [36, 54, 60, 63, 66]] },
};
// Boss drums per phase: sixteenths, digits are velocity.
const BIG = ['9000000070000000', '9000009070000060', '9005009070059050']; const SMALL = ['0000200000002030', '0030204000302043', '3043304330433555'];
const BRASS = [[[0, 24, 14]], [[0, 24, 5], [6, 24, 2], [8, 25, 5], [14, 23, 2]], [[0, 24, 2], [3, 24, 2], [6, 25, 2], [8, 24, 2], [11, 30, 2], [14, 31, 2]]];

class Layer {
  constructor(m, bus) { this.m = m; this.node = m.ctx.createGain(); this.g = new Smooth(this.node.gain, 0); this.node.connect(bus); this.on = false; this.next = 0; this.i = 0; this.until = 0; }
  /** Fade to x; returns true while the layer should keep composing. */
  want(x, now, up = 1.2, down = 1.5) {
    if (x > 0.004) { if (!this.on) { this.on = true; if (now > this.until) { this.next = now + 0.08; this.i = 0; } } this.g.set(x, now, up); return true; }
    if (this.on) { this.on = false; this.until = now + down * 4; this.g.set(0, now, down); }
    return now < this.until && this.i > 0; // keep playing under the fade
  }
  /** Run fn(time, index) for each due event; fn returns seconds to the next one. */
  run(now, fn) {
    if (this.next < now - 0.15) this.next = now + 0.05; // after a stall, resume rather than catch up
    for (let n = 0; this.next < now + AHEAD && n < 32; n++) this.next += Math.max(0.03, fn(Math.max(this.next, now + 0.005), this.i++));
  }
}

export class Music {
  constructor(a) {
    this.a = a; this.ctx = a.ctx; this.pool = new Pool(a.ctx, a.bank, 64);
    const bus = a.mix.music; const L = () => new Layer(this, bus);
    this.home = L(); this.sea = L(); this.danger = L(); this.boss = L(); this.end = L();
    this.scene = ''; this.cfg = HOME.title; this.cycle = 0; this.chord = SEA.morning.chords[0]; this.phase = 0; this.dark = 0; this.wait = 0; this.taste = 0;
    this.playHome = (t, i) => this._home(t, i); this.playSea = (t, i) => this._sea(t, i); this.playDanger = (t, i) => this._danger(t, i); this.playBoss = (t, i) => this._boss(t, i); this.playEnd = (t, i) => this._end(t, i);
  }
  ready() { return this.a.bank.has('zheng#74') && this.a.bank.has('warm#48') && this.a.bank.has('guitar#38'); }

  /** s: { state, under, depth, danger, bossOn, weather } */
  update(now, dt, s) {
    this.pool.sweep(now); this.depth = num(s.depth);
    if (s.state !== this.scene) {
      const was = this.scene; this.scene = s.state; if (HOME[s.state]) this.cfg = HOME[s.state];
      if (s.state === 'result') this.wait = now + 6; else if (was === 'result' || s.state === 'dive') this.wait = now + (s.state === 'dive' ? 7 : 0.5); // leave room for the fanfare / the plunge
      if (s.state === 'dive') { this.sea.i = 0; this.sea.until = 0; }
    }
    if (!this.ready()) return;
    const go = now > this.wait; const dive = s.state === 'dive';
    if (this.home.want(HOME[s.state] && go ? (s.state === 'title' ? 0.85 : 0.6) : 0, now, 1, dive ? 0.7 : 1.4)) this.home.run(now, this.playHome);
    this.weather = SEA[s.weather] || SEA.morning; const boss = dive && s.bossOn && this.phase > 0;
    const scare = dive && s.under ? smooth(0.18, 0.75, s.danger) : 0;
    if (this.a.bank.has('airy#72') && this.a.bank.has('bell#86') && this.sea.want(dive && go && !boss ? (s.under ? 0.8 : 0.35) * (1 - scare * 0.65) : 0, now, 2.5, 1.8)) this.sea.run(now, this.playSea);
    if (scare > 0.01 && !this.a.bank.has('strings#60')) for (const k of ['strings#60', 'strings#48', 'strings#36']) this.a.bank.want(k);
    this.dark += (scare - this.dark) * (1 - Math.exp(-dt / (scare > this.dark ? 0.8 : 3)));
    if (this.a.bank.has('strings#60') && this.danger.want(this.dark > 0.03 ? this.dark * (boss ? 0.1 : 0.42) : 0, now, 0.5, 1.2)) this.danger.run(now, this.playDanger);
    if (this.boss.want(boss ? 0.36 : 0, now, 0.25, 1)) this.boss.run(now, this.playBoss);
    if (this.end.want(s.state === 'ending' ? 0.95 : 0, now, 1.2, 1.5)) this.end.run(now, this.playEnd);
  }

  // ---- instruments ----
  /** Guzheng or guitar note; bend = semitones slid up from, like a pressed string. */
  pluck(layer, name, m, t, len, k, pan = 0, bend = 0, vib = false) {
    const v = this.pool.voice(layer.node, 4); if (!v) return; const n = v.note(name, m, t, len + 0.35); const g = v.gain(k); const r = n.baseRate; const p = n.playbackRate;
    if (bend) { p.setValueAtTime(r * 2 ** (-bend / 12), t); p.setTargetAtTime(r, t + 0.05, 0.035); }
    if (vib) { const o = v.osc('sine', 5.2, t + 0.35, len); const vg = v.gain(0); vg.gain.setValueAtTime(0, t); vg.gain.linearRampToValueAtTime(r * 0.006, t + 0.9); chain(o, vg, p); }
    g.gain.setValueAtTime(k, t); g.gain.setTargetAtTime(0, t + len, 0.09); chain(n, g, v.pan(pan), v.out);
  }
  /** One sustained note from a looping pad, read twice for width. */
  pad(layer, name, m, t, att, hold, rel, k, cut, w = 0.6) {
    const v = this.pool.voice(layer.node, 5); if (!v) return null; const g = v.gain(); const len = v.ahr(g.gain, t, att, hold, rel, k); const lp = v.lp(cut, 0.5);
    lp.frequency.setValueAtTime(cut * 0.6, t); lp.frequency.linearRampToValueAtTime(cut, t + att + hold * 0.5); lp.frequency.linearRampToValueAtTime(cut * 0.55, t + len);
    chain(v.note(name, m, t, len), v.pan(-w), lp); chain(v.note(name, m, t, len), v.pan(w), lp); chain(lp, g, v.out); return v;
  }
  bell(layer, m, t, k, pan = 0, echo = 0) {
    const v = this.pool.voice(layer.node, 4); if (!v) return; const lp = v.lp(2600 * (this.weather?.bright ?? 1) + 600);
    lp.connect(v.out); chain(v.note('bell', m, t, 5), v.gain(k), v.pan(pan), lp);
    if (echo) for (let i = 1; i < 3; i++) chain(v.note('bell', m, t + i * echo, 4), v.gain(k * 0.36 ** i), v.pan(-pan * (i % 2 ? 1 : -1)), lp);
  }
  drum(layer, t, k, f, dur) {
    const v = this.pool.voice(layer.node, 6); if (!v) return; v.thump(t, f * 2.1, f, dur, k); v.thump(t, f * 3.4, f * 1.6, dur * 0.4, k * 0.4, 'triangle'); v.puff(t, 'pink', 'bandpass', 900, 300, 0.7, 0.001, 0.07, k * 0.55);
  }

  // ---- compositions ----
  _home(t, i) {
    const c = this.cfg; const st = i % 64; const e = 30 / c.bpm; if (st === 0) { this.cycle = (i / 64) | 0; }
    const L = this.home; const H = HARMONY[st >> 3]; const b = st & 7; const tt = t + rand(0, 0.012);
    if (b === 0) { for (const m of H.pad) this.pad(L, 'warm', m, t, 1.2, e * 5, 2.2, 0.17 * c.pad, 1500); this.pluck(L, 'guitar', H.bass, tt, e * 7, 0.34 * c.arp, -0.1); }
    const thin = this.scene === 'order' || this.scene === 'result';
    if (b && (!thin || b % 2 === 0) && Math.random() < 0.9) this.pluck(L, 'guitar', H.arp[ARP[b]], tt, e * 2.6, (b === 4 ? 0.26 : 0.19) * c.arp * rand(0.85, 1.1), 0.25);
    if (c.tap && (b === 2 || b === 6)) { const v = this.pool.voice(L.node, 2); if (v) v.puff(tt, 'pink', 'bandpass', b === 2 ? 1500 : 2100, 1200, 3, 0.0006, 0.04, 0.22); }
    if (c.tune[this.cycle & 3]) this.tune(L, st, tt, e, 0.36, -0.18, 0); else if (st % 32 === 28 && Math.random() < 0.6) this.gliss(L, t, e); return e;
  }
  /** The tune at step st, with a player's freedom: slides, vibrato on long notes, the odd grace note. */
  tune(L, st, t, e, k, pan, oct, bells = 0) {
    for (const n of THEME) {
      if (n[0] !== st) continue; const long = n[2] >= 3; const m = n[1] + oct; const kk = k * n[3] * rand(0.9, 1.06);
      if (n[3] < 0.65 && Math.random() < 0.15) return;
      if (long && Math.random() < 0.3) this.pluck(L, 'zheng', m - 3, t - 0.004, 0.12, kk * 0.45, pan);
      this.pluck(L, 'zheng', m, long ? t + 0.03 : t, n[2] * e + (long ? 1 : 0.35), kk, pan, long && Math.random() < 0.4 ? 2 : 0, long); if (bells) this.bell(L, m + 12, t, bells * n[3], 0.3); return;
    }
  }
  gliss(L, t, e) { const s = [62, 64, 66, 69, 71, 74, 76, 78]; for (let i = 0; i < s.length; i++) this.pluck(L, 'zheng', s[i], t + i * e * 0.24, 1.6, 0.09 + i * 0.012, -0.4 + i * 0.1); }

  _sea(t, i) { // one call every 2 s; a chord lasts eight, every fifth one is silence — the sea's turn
    const w = this.weather; const L = this.sea; const n = i >> 3; const b = i & 7; const deep = smooth(15, 70, this.depth); const ch = w.chords[n % w.chords.length];
    const rest = n % 5 === 4;
    if (b === 0 && !rest) {
      this.chord = ch; const cut = (1500 - deep * 900) * w.bright;
      ch.forEach((m, j) => this.pad(L, j ? 'airy' : 'warm', j ? m : m + (m < 40 ? 12 : 0), t + j * rand(0.2, 0.9), 4.5 + j * 0.6, 7, 6, (j ? 0.16 : 0.2) * (j === 4 ? 0.7 - deep * 0.4 : 1), Math.max(240, j ? cut : cut * 0.5), 0.4 + j * 0.12));
      if (n % 3 === 1) this.taste = 4; // four notes of the tune, very slowly
    }
    if (this.taste > 0 && b >= 2) { const m = w.bells[[2, 3, 2, 1][4 - this.taste] % w.bells.length]; this.taste--; this.bell(L, m, t + rand(0, 0.08), 0.17, 0.15, 0.62); }
    else if (Math.random() < (rest ? 0.22 : 0.3) * (1 - deep * 0.45)) this.bell(L, pick(w.bells) - (deep > 0.6 ? 12 : 0), t + rand(0, 1.2), rand(0.07, 0.15), rand(-0.6, 0.6), pick([0.62, 0.93]));
    return 2;
  }
  _danger(t, i) { // paired low pulses, quickening; a bowed cluster leaning on the current chord
    const L = this.danger; const e = 30 / (60 + this.dark * 56); const r = 36 + (this.chord[0] % 12); const root = r > 43 ? r - 12 : r;
    if (i % 4 === 0) this.drum(L, t, 0.5 + this.dark * 0.35, 43, 0.4); else if (i % 4 === 1) this.drum(L, t, 0.32 + this.dark * 0.2, 47, 0.3);
    if (i % 16 === 0) {
      const long = e * 13; for (const [m, k] of [[root, 0.22], [root + 13, 0.1], [root + 18, 0.08], [root + 24, 0.05 + this.dark * 0.05]]) {
        const v = this.pad(L, 'strings', m, t, 1.6, Math.max(0.5, long - 1.6), 2.4, k, 900 + this.dark * 1100, 0.5); if (v && m > root) { const o = v.osc('sine', rand(5.5, 7.5), t, long + 3); chain(o, v.gain(0.22), v.out.gain); }
      }
    }
    return e;
  }
  _boss(t, i) {
    const p = clamp(this.phase, 1, 3) - 1; const L = this.boss; const e = 15 / (84 + p * 13); const b = i & 15; const bar = i >> 4; const lift = bar % 4 === 3 ? 1 : 0;
    const big = +BIG[p][b]; const small = +SMALL[p][b];
    if (big) this.drum(L, t, big * 0.105, 46, 0.55); if (small) this.drum(L, t + rand(0, 0.006), small * 0.055, 104 + (b % 3) * 14, 0.18);
    for (const [s, m, len] of BRASS[p]) if (s === b) for (const o of p === 2 ? [0, 12, 19] : p ? [0, 12] : [0, 7]) this.brass(L, m + o + lift, t, len * e, o ? 0.2 : 0.34, 500 + p * 420);
    if (b === 0 && bar % 2 === 0) for (const m of p === 2 ? [60, 61, 66, 67] : p ? [55, 60, 61] : [48, 55]) { const v = this.pad(L, 'strings', m + lift, t, 0.5, e * 26, 1.2, 0.06 + p * 0.02, 1400 + p * 700, 0.7); if (v && p) chain(v.osc('triangle', 1 / (e * 2), t, e * 34), v.gain(0.4), v.out.gain); }
    if (b === 0 && bar % 8 === 0) { const v = this.pool.voice(L.node, 5); if (v) { chain(v.sample('groan', t, 0.5), v.lp(1800), v.gain(0.3), v.out); v.thump(t, 80, 28, 1.6, 0.8); } }
    return e;
  }
  brass(L, m, t, len, k, cut) {
    const v = this.pool.voice(L.node, 6); if (!v) return; const g = v.gain(); const d = v.ahr(g.gain, t, 0.05, Math.max(0.06, len - 0.12), 0.28, k); const lp = v.lp(200, 1.1);
    lp.frequency.setValueAtTime(180, t); lp.frequency.linearRampToValueAtTime(cut * 1.7, t + 0.09); lp.frequency.setTargetAtTime(cut, t + 0.09, 0.2); chain(v.note('brass', m, t, d), lp, v.shaper(1.6), g, v.out);
  }
  setPhase(n) { const p = clamp(Math.round(num(n, 1)), 1, 3); if (p !== this.phase) { this.phase = p; this.boss.i = 0; for (const k of ['brass#24', 'brass#36', 'strings#60', 'strings#48']) this.a.bank.want(k); } }
  /** Last blow: one wide major chord out of the dark. */
  bossOver() {
    this.phase = 0; this.wait = this.ctx.currentTime + 14; const t = this.ctx.currentTime + 2.6;
    const L = { node: this.a.mix.music }; this.drum(L, t, 0.9, 40, 1); for (const m of [36, 43, 52, 55, 60, 64]) this.pad(L, 'warm', m, t, 1.8, 4, 5, 0.16, 1500);
    [60, 62, 64, 67, 69, 72].forEach((m, i) => this.pluck(L, 'zheng', m, t + 0.8 + i * 0.16, 2.6, 0.2 + i * 0.02, -0.3 + i * 0.1));
  }
  _end(t, i) { // the tune in full: alone, then with everyone, then alone again
    const L = this.end; const st = i % 64; const cyc = ((i / 64) | 0) % 4; const e = 30 / (st >= 56 && cyc === 3 ? 48 : 60); const H = HARMONY[st >> 3]; const b = st & 7; const full = cyc === 1 || cyc === 2; const tt = t + rand(0, 0.012);
    if (b === 0) { for (const m of H.pad) this.pad(L, 'warm', m, t, 1.4, e * 5, 2.6, 0.17, 1700); if (full) for (const m of H.pad.slice(1)) this.pad(L, 'airy', m + 12, t, 2, e * 5, 2.8, 0.09, 2600, 0.8); this.pluck(L, 'guitar', H.bass, tt, e * 7.5, 0.36, -0.1); if (cyc === 2) this.pad(L, 'strings', H.bass + 12, t, 0.8, e * 6, 1.4, 0.08, 1300); }
    else if (cyc || b % 2 === 0) this.pluck(L, 'guitar', H.arp[ARP[b]], tt, e * 2.8, (full ? 0.23 : 0.17) * rand(0.85, 1.1), 0.25);
    this.tune(L, st, tt, e, 0.38, -0.15, 0, full ? 0.09 : 0); if (cyc === 2) this.tune(L, st, tt + 0.02, e, 0.16, 0.35, 12);
    if (st === 62) this.gliss(L, t, e); return e;
  }
  dispose() { this.pool.dispose(); }
}
