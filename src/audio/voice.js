// Playing sounds: Voice records every node it creates so a finished sound can be torn down completely;
// Pool caps, steals and sweeps voices; Bed is a looping voice that exists only while it can be heard.
import { clamp, num, rootOf, drive } from './dsp.js';

/** De-duplicated, click-free AudioParam control for values polled every frame. */
export class Smooth {
  constructor(param, value, eps = 0.01) { this.p = param; this.v = value; this.eps = eps; param.value = value; }
  set(v, now, tau = 0.12) {
    if (!Number.isFinite(v)) return;
    const d = Math.abs(v - this.v);
    if (d <= this.eps * Math.max(Math.abs(v), Math.abs(this.v)) || d < 1e-5) return;
    this.v = v;
    this.p.setTargetAtTime(v, now, tau);
  }
}

export function chain(...n) { for (let i = 1; i < n.length; i++) n[i - 1].connect(n[i]); return n[n.length - 1]; }

const setPos = (p, x, y, z) => {
  if (p.positionX) { p.positionX.value = x; p.positionY.value = y; p.positionZ.value = z; } else p.setPosition(x, y, z);
};

export class Voice {
  constructor(pool, dest, prio) {
    this.pool = pool; this.ctx = pool.ctx; this.prio = prio;
    this.nodes = []; this.srcs = [];
    this.t0 = this.ctx.currentTime + 0.012; // a hair ahead of the render thread, or short attacks lose their front
    this.end = this.t0 + 0.05;
    this.follow = null; this.pan3 = null; this.done = false; this.leaving = false;
    this.out = this.gain(1); this.tap = this.out; this.out.connect(dest); this.dest = dest;
  }
  add(n) { this.nodes.push(n); return n; }
  gain(v = 0) { const g = this.ctx.createGain(); g.gain.value = v; return this.add(g); }
  filter(type, f, q = 0.7, db = 0) {
    const b = this.ctx.createBiquadFilter(); b.type = type; b.frequency.value = clamp(f, 10, 20000); b.Q.value = q;
    if (db) b.gain.value = db;
    return this.add(b);
  }
  lp(f, q) { return this.filter('lowpass', f, q); }
  hp(f, q) { return this.filter('highpass', f, q); }
  bp(f, q) { return this.filter('bandpass', f, q); }
  shaper(k) { const w = this.ctx.createWaveShaper(); w.curve = drive(k); return this.add(w); }
  pan(x) {
    if (!this.ctx.createStereoPanner) return this.gain(1);
    const p = this.ctx.createStereoPanner(); p.pan.value = clamp(x, -1, 1); return this.add(p);
  }
  _src(n, t, dur, offset) {
    if (offset === undefined) n.start(t); else n.start(t, offset);
    if (dur == null) this.end = Infinity;
    else { n.stop(t + dur); this.end = Math.max(this.end, t + dur); }
    this.srcs.push(n);
    return this.add(n);
  }
  osc(type, f, t, dur, detune = 0) {
    const o = this.ctx.createOscillator(); o.type = type; o.frequency.value = f; if (detune) o.detune.value = detune;
    return this._src(o, t, dur);
  }
  _buffer(buf, rate, loop) {
    const s = this.ctx.createBufferSource(); s.buffer = buf; s.loop = loop; s.playbackRate.value = rate; return s;
  }
  /** Looping sample from a random offset; dur null = until released. */
  noise(name, t, dur, rate = 1) {
    const b = this.pool.bank.any(name);
    return this._src(this._buffer(b, rate, true), t, dur, Math.random() * b.duration * 0.98);
  }
  /** One-shot sample, a random variant of the family. */
  sample(name, t, rate = 1, offset = 0) {
    const b = this.pool.bank.any(name);
    return this._src(this._buffer(b, rate, false), t, Math.max(0.02, (b.duration - offset) / rate), offset);
  }
  /** Pitched library instrument. Looping ones ('airy', 'warm', 'strings', 'brass') need dur. */
  note(name, midi, t, dur) {
    const root = rootOf(name, midi); const b = this.pool.bank.get(`${name}#${root}`);
    const rate = 2 ** ((midi - root) / 12); const loop = name === 'airy' || name === 'warm' || name === 'strings' || name === 'brass';
    const s = this._buffer(b, rate, loop); s.baseRate = rate;
    return this._src(s, t, loop ? dur : Math.min(dur ?? 99, b.duration / rate), loop ? Math.random() * b.duration * 0.98 : 0);
  }
  /** Attack a, then decay to −60 dB in d. Returns the total length. */
  perc(param, t, a, d, peak) {
    param.setValueAtTime(0, t); param.linearRampToValueAtTime(peak, t + a); param.setTargetAtTime(0, t + a, d / 6.9);
    return a + d + 0.03;
  }
  /** Attack / hold / release, all linear-ish and click-free. */
  ahr(param, t, a, h, r, peak) {
    param.setValueAtTime(0, t); param.linearRampToValueAtTime(peak, t + a);
    param.setValueAtTime(peak, t + a + h); param.setTargetAtTime(0, t + a + h, r / 5);
    return a + h + r * 1.2;
  }
  sweep(param, t, a, b, d) { param.setValueAtTime(a, t); param.exponentialRampToValueAtTime(b, t + d); }
  /** Drop: a pitched sine that falls — thumps, drums, booms. */
  thump(t, f0, f1, dur, peak, type = 'sine') {
    const o = this.osc(type, f0, t, dur + 0.08); this.sweep(o.frequency, t, f0, f1, dur * 0.35);
    const g = this.gain(); this.perc(g.gain, t, 0.003, dur, peak); chain(o, g, this.out); return this;
  }
  /** Filtered noise burst. */
  puff(t, name, type, f0, f1, q, a, d, peak, out = this.out) {
    const g = this.gain(); const len = this.perc(g.gain, t, a, d, peak); const f = this.filter(type, f0, q);
    if (f1 !== f0) this.sweep(f.frequency, t, f0, f1, a + d * 0.7);
    chain(this.noise(name, t, len, 0.9 + Math.random() * 0.2), f, g, out); return this;
  }
  smp(t, name, peak, rate = 1, out = this.out) { chain(this.sample(name, t, rate), this.gain(peak), out); return this; }
  send(bus, k) { if (bus && k > 0) chain(this.tap, this.gain(k), bus); return this; }
  /** Place in the world. pos {x,y,z}; follow: keep reading it every frame. */
  at(pos, { ref = 3, roll = 1, follow = false } = {}) {
    const x = pos && num(pos.x, NaN); const y = pos && num(pos.y, NaN); const z = pos && num(pos.z, NaN);
    if (!pos || Number.isNaN(x + y + z)) return this;
    const p = this.ctx.createPanner();
    p.panningModel = this.pool.hrtf() ? 'HRTF' : 'equalpower';
    p.distanceModel = 'inverse'; p.refDistance = ref; p.rolloffFactor = roll; p.maxDistance = 400;
    setPos(p, x, y, z);
    this.out.disconnect(); this.pan3 = this.add(p); this.tap = p; chain(this.out, p, this.dest);
    if (follow) this.follow = pos;
    return this;
  }
  move() {
    const q = this.follow; if (!q || !Number.isFinite(q.x + q.y + q.z)) return;
    setPos(this.pan3, q.x, q.y, q.z);
  }
  trim(k) { this.out.gain.value = k; return this; }
  release(fade = 0.1) {
    if (this.leaving || this.done) return;
    this.leaving = true;
    const t = this.ctx.currentTime; const g = this.out.gain;
    g.cancelScheduledValues(t); g.setTargetAtTime(0, t, fade / 6);
    for (const s of this.srcs) { try { s.stop(t + fade + 0.03); } catch { /* already over */ } }
    this.end = Math.min(this.end, t + fade + 0.05);
  }
  dispose() {
    if (this.done) return;
    this.done = true;
    for (const s of this.srcs) { try { s.stop(); } catch { /* already over */ } }
    for (const n of this.nodes) n.disconnect();
    this.nodes.length = 0; this.srcs.length = 0; this.follow = null; this.pan3 = null;
  }
}

export class Pool {
  constructor(ctx, bank, cap) { this.ctx = ctx; this.bank = bank; this.cap = cap; this.list = []; this.spatial = 12; }
  hrtf() { let n = 0; for (const v of this.list) if (v.pan3) n++; return n < this.spatial; }
  /** New voice, or null when the pool is full of more important sounds. */
  voice(dest, prio = 5) {
    if (this.list.length > this.cap * 2) return null; // an event storm: stolen voices are still fading
    let live = 0; let worst = null;
    for (const v of this.list) {
      if (v.leaving) continue;
      live++;
      if (v.end !== Infinity && (!worst || v.prio < worst.prio || (v.prio === worst.prio && v.t0 < worst.t0))) worst = v;
    }
    if (live >= this.cap) { if (!worst || worst.prio > prio) return null; worst.release(0.05); }
    const v = new Voice(this, dest, prio); this.list.push(v); return v;
  }
  sweep(now) {
    const a = this.list;
    for (let i = a.length - 1; i >= 0; i--) {
      if (now > a[i].end + 0.1) { a[i].dispose(); a[i] = a[a.length - 1]; a.pop(); } else if (a[i].follow) a[i].move();
    }
  }
  clear(fade = 0.3) { for (const v of this.list) v.release(fade); }
  dispose() { for (const v of this.list) v.dispose(); this.list.length = 0; }
}

/** A looping layer. level(x) creates it on demand and tears it down after a few silent seconds. */
export class Bed {
  constructor(pool, dest, build, needs = null) { this.pool = pool; this.dest = dest; this.build = build; this.needs = needs; this.v = null; this.g = null; this.ctl = null; this.quiet = 0; }
  level(x, now, tau = 0.4) {
    x = num(x);
    if (x > 0.0015) {
      this.quiet = 0;
      if (!this.v || this.v.leaving || this.v.done) {
        if (this.needs && !this.pool.bank.has(this.needs)) { this.pool.bank.want(this.needs); return false; } // still being built
        this.v = this.pool.voice(this.dest, 9); if (!this.v) return false;
        const lv = this.v.gain(0); lv.connect(this.v.out);
        this.g = new Smooth(lv.gain, 0); this.ctl = this.build(this.v, lv, now) || null;
      }
      this.g.set(x, now, tau); return true;
    }
    if (this.v) {
      if (!this.quiet) this.quiet = now;
      this.g.set(0, now, tau);
      if (now - this.quiet > 1 + tau * 6) { this.v.release(0.2); this.v = this.g = this.ctl = null; this.quiet = 0; }
    }
    return false;
  }
}

