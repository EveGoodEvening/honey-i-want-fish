// Offline synthesis: every sampled sound in the game is computed here, in plain JavaScript.
// Each recipe is a generator that yields every millisecond or so of work, so the Bank can build the
// whole library a few milliseconds per frame (it starts on the title screen, before the first click).

export const TAU = Math.PI * 2;
export const SR = 44100; // library rate; the browser resamples on playback
export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const clamp01 = (x) => (x > 0 ? (x < 1 ? x : 1) : 0); // NaN → 0
export const lerp = (a, b, t) => a + (b - a) * t;
export const num = (x, d = 0) => (Number.isFinite(x) ? x : d);
export const rand = (a = 0, b = 1) => a + Math.random() * (b - a);
export const pick = (a) => a[(Math.random() * a.length) | 0];
export const mtof = (m) => 440 * 2 ** ((m - 69) / 12);
export const smooth = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function peakTo(chans, target) {
  let p = 0;
  for (const d of chans) for (let i = 0; i < d.length; i++) { const a = Math.abs(d[i]); if (a > p) p = a; }
  if (p > 0) for (const d of chans) for (let i = 0, k = target / p; i < d.length; i++) d[i] *= k;
  return chans;
}
function rmsTo(chans, target) {
  let e = 0; let n = 0;
  for (const d of chans) { n += d.length; for (let i = 0; i < d.length; i++) e += d[i] * d[i]; }
  const k = target / (Math.sqrt(e / n) || 1);
  for (const d of chans) for (let i = 0; i < d.length; i++) d[i] *= k;
  return chans;
}
/** Seamless loop: equal-power crossfade of the (uncorrelated) tail into the head. */
function loop(d, fade) {
  const len = d.length - fade;
  for (let i = 0; i < fade; i++) {
    const x = (i / fade) * Math.PI * 0.5;
    d[i] = d[i] * Math.sin(x) + d[len + i] * Math.cos(x);
  }
  return d.slice(0, len);
}
function fades(d, inS, outS) {
  const a = Math.floor(inS); const b = Math.floor(outS); const n = d.length;
  for (let i = 0; i < a; i++) d[i] *= i / a;
  for (let i = 0; i < b; i++) d[n - 1 - i] *= i / b;
  return d;
}

// ---- noise ----------------------------------------------------------------
function* white(sr) {
  const R = rng(11); const d = new Float32Array(sr * 2.5);
  for (let i = 0; i < d.length; i++) d[i] = R() * 2 - 1;
  yield;
  return rmsTo([d], 0.3);
}
function* pink(sr) {
  const R = rng(23); const d = new Float32Array(sr * 5);
  let a = 0, b = 0, c = 0, e = 0, f = 0, g = 0, h = 0;
  for (let i = 0; i < d.length; i++) {
    const w = R() * 2 - 1;
    a = 0.99886 * a + w * 0.0555179; b = 0.99332 * b + w * 0.0750759; c = 0.969 * c + w * 0.153852;
    e = 0.8665 * e + w * 0.3104856; f = 0.55 * f + w * 0.5329522; g = -0.7616 * g - w * 0.016898;
    d[i] = a + b + c + e + f + g + h + w * 0.5362; h = w * 0.115926;
    if (!(i & 32767)) yield;
  }
  return rmsTo([loop(d, sr * 0.3 | 0)], 0.3);
}
function* brown(sr) {
  const R = rng(37); const d = new Float32Array(sr * 6);
  let b = 0; let dc = 0;
  for (let i = 0; i < d.length; i++) {
    b = (b + 0.02 * (R() * 2 - 1)) / 1.003;
    dc += (b - dc) * 0.0015; // ≈10 Hz high-pass
    d[i] = b - dc;
    if (!(i & 32767)) yield;
  }
  return rmsTo([loop(d, sr * 0.4 | 0)], 0.3);
}

// ---- bubbles: Minnaert resonance f ≈ 3.26 / r, van den Doel damping and chirp ----
function* bubbles(sr, seed, { dur, count, r0, r1, when, skew = 1.4, wrap = false, rise = 0.35 }) {
  const R = rng(seed); const len = Math.ceil(dur * sr);
  const L = new Float32Array(len); const Q = new Float32Array(len);
  for (let k = 0; k < count; k++) {
    const r = r0 * (r1 / r0) ** (R() ** skew);
    const f0 = 3260 / r;
    const d = 0.043 * f0 + 0.0014 * f0 ** 1.5;
    const xi = 0.03 + R() * rise;
    const amp = (0.3 + 0.7 * R() * R()) * (r / r1) ** 0.6;
    const pan = (R() * 1.6 + 0.2) * Math.PI * 0.25;
    const gl = Math.cos(pan); const gr = Math.sin(pan);
    const n0 = Math.floor(clamp(when(R), 0, 0.96) * len);
    const n = Math.ceil((6.5 / d) * sr); const m = wrap ? n : Math.min(n, len - n0);
    const dec = Math.exp(-d / sr);
    let e = amp; let ph = 0;
    for (let i = 0; i < m; i++) {
      ph += (TAU * f0 * (1 + (xi * d * i) / sr)) / sr;
      const s = e * (i < 40 ? i / 40 : 1) * Math.sin(ph);
      const j = (n0 + i) % len;
      L[j] += s * gl; Q[j] += s * gr; e *= dec;
    }
    if (!(k & 7)) yield;
  }
  if (!wrap) { fades(L, 0, 400); fades(Q, 0, 400); }
  return peakTo([L, Q], 0.9);
}

// ---- resonant clicks: bone, shells, mesh bag, sand, sizzle, snapping shrimp ----
function* clicks(sr, seed, { dur, count, f0, f1, tau0, tau1, skew = 1, loop: wrap = false, stereo = false, heavy = 1, ex = 0.0012, big = 0 }) {
  const R = rng(seed); const len = Math.ceil(dur * sr);
  const L = new Float32Array(len); const Q = stereo ? new Float32Array(len) : null;
  for (let k = 0; k < count; k++) {
    const b = k < big;
    const n0 = Math.floor((b ? k * 0.02 : R() ** skew * (wrap ? 1 : 0.85)) * len);
    const f = b ? 130 + R() * 130 : f0 * (f1 / f0) ** R();
    const tau = b ? 0.022 : tau0 * (tau1 / tau0) ** R();
    const rr = Math.exp(-1 / (tau * sr));
    const a1 = 2 * rr * Math.cos((TAU * f) / sr); const a2 = rr * rr;
    const amp = (b ? 1 : (0.12 + 0.88 * R() ** heavy)) * Math.sin((TAU * f) / sr);
    const exN = Math.max(2, ex * sr * (0.4 + R())) | 0;
    const pan = R(); let n = Math.ceil(tau * 7 * sr) + exN;
    if (!wrap) n = Math.min(n, len - n0);
    let y1 = 0; let y2 = 0;
    for (let i = 0; i < n; i++) {
      const y = (i < exN ? amp * (R() * 2 - 1) * (1 - i / exN) : 0) + a1 * y1 - a2 * y2;
      y2 = y1; y1 = y;
      const j = (n0 + i) % len;
      if (Q) { L[j] += y * (1 - pan); Q[j] += y * pan; } else L[j] += y;
    }
    if (!(k & 31)) yield;
  }
  const out = Q ? [L, Q] : [L];
  if (!wrap) for (const d of out) fades(d, 0, sr * 0.02);
  return peakTo(out, 0.9);
}

// ---- stick-slip friction into a bank of modes: rigging, hull, deep groans, taut line ----
function* creak(sr, seed, { dur, f0, f1, modes, rate, tau }) {
  const R = rng(seed); const len = Math.ceil(dur * sr);
  const out = new Float32Array(len); const e = new Float32Array(len);
  const base = f0 + R() * (f1 - f0); const rb = rate * (0.7 + R() * 0.6); const at = 0.3 + R() * 0.4;
  let ph = 0; let walk = 0;
  for (let i = 0; i < len; i++) {
    const t = i / len;
    const env = Math.min(1, t / 0.12) * Math.min(1, (1 - t) / 0.25);
    walk = (walk + (R() - 0.5) * 0.004) * 0.999;
    ph += Math.max(2, rb * (1 + 1.6 * Math.exp(-(((t - at) / 0.25) ** 2)) + walk * 10)) / sr;
    if (ph >= 1) { ph -= 1; e[i] += env * (0.5 + R() * 0.5); }
    e[i] += env * (R() * 2 - 1) * 0.01;
    if (!(i & 32767)) yield;
  }
  for (let m = 0; m < modes.length; m++) {
    const f = base * modes[m] * (1 + (R() - 0.5) * 0.04);
    const rr = Math.exp(-1 / (tau * (0.4 + R()) * sr));
    const a1 = 2 * rr * Math.cos((TAU * f) / sr); const a2 = rr * rr;
    const g = Math.sin((TAU * f) / sr) / (m + 1) ** 0.6;
    let y1 = 0; let y2 = 0;
    for (let i = 0; i < len; i++) {
      const y = e[i] * g + a1 * y1 - a2 * y2;
      y2 = y1; y1 = y; out[i] += y;
      if (!(i & 65535)) yield;
    }
  }
  return peakTo([fades(out, sr * 0.05, sr * 0.1)], 0.9);
}

// ---- animal growl: irregular glottal pulses with subharmonics through drifting formants ----
function* roar(sr, seed) {
  const R = rng(seed); const dur = 4.4; const len = Math.ceil(dur * sr);
  const out = new Float32Array(len);
  const F = [62, 118, 236, 470, 940]; const G = [1.2, 1, 0.7, 0.34, 0.12]; const BW = [26, 40, 70, 130, 260];
  const st = new Float64Array(10); const c1 = new Float64Array(5); const c2 = new Float64Array(5); const g = new Float64Array(5);
  let ph = 0; let ex = 0; let jit = 0; let alt = 0; let breath = 0;
  for (let i = 0; i < len; i++) {
    const t = i / len;
    if (!(i & 255)) { // control rate: the mouth opens, then closes
      const open = Math.sin(Math.PI * clamp01(t * 1.25)) * 0.35 + 0.9;
      for (let k = 0; k < 5; k++) {
        const rr = Math.exp((-Math.PI * BW[k]) / sr); const f = F[k] * open * (1 + 0.05 * Math.sin(t * 19 + k * 2));
        c1[k] = 2 * rr * Math.cos((TAU * f) / sr); c2[k] = rr * rr; g[k] = G[k] * Math.sin((TAU * f) / sr);
      }
    }
    if (!(i & 8191)) yield;
    const env = smooth(0, 0.09, t) * (1 - smooth(0.5, 1, t));
    jit = jit * 0.9995 + (R() - 0.5) * 0.004;
    ph += (24 + 20 * Math.sin(Math.PI * Math.min(1, t * 1.5)) * (1 - t * 0.4)) * (1 + jit) / sr;
    if (ph >= 1) { ph -= 1; alt ^= 1; ex += (alt ? 1 : 0.5) * (0.75 + R() * 0.5); }
    ex *= 0.9925;
    breath += ((R() * 2 - 1) - breath) * 0.22;
    const x = (ex * (0.75 + 0.5 * R()) + breath * 0.3) * env;
    let y = 0;
    for (let k = 0; k < 5; k++) {
      const v = x * g[k] + c1[k] * st[k * 2] - c2[k] * st[k * 2 + 1];
      st[k * 2 + 1] = st[k * 2]; st[k * 2] = v; y += v;
    }
    out[i] = Math.tanh(y * 0.9);
  }
  return peakTo([fades(out, 200, sr * 0.2)], 0.95);
}

// ---- thunder: many arrivals of one long crooked spark, each one darker the later it comes ----
function* thunder(sr, seed) {
  const R = rng(seed); const len = Math.ceil(7 * sr); const out = new Float32Array(len);
  const N = 26; const at = []; const amp = [];
  for (let k = 0; k < N; k++) { at.push(((R() ** 1.7) * 3.6 + (k ? 0.05 : 0)) * sr); amp.push((0.25 + R()) * (k < 3 ? 1.4 : 1)); }
  let y1 = 0; let y2 = 0; let b = 0;
  const env = new Float32Array(len >> 6);
  for (let k = 0; k < N; k++) {
    const a = at[k] >> 6; const tau = (0.05 + R() * 0.5) * sr / 64;
    for (let i = a; i < env.length; i++) env[i] += amp[k] * Math.min(1, (i - a) / 6) * Math.exp(-(i - a) / tau);
    yield;
  }
  for (let i = 0; i < len; i++) {
    const t = i / sr; const w = R() * 2 - 1;
    const al = 0.012 + 0.16 * Math.exp(-t * 2.4);
    y1 += al * (w - y1); y2 += al * (y1 - y2); b = (b + 0.02 * w) / 1.004;
    const j = i >> 6; const e0 = env[j] || 0; const e = e0 + ((env[j + 1] || 0) - e0) * ((i & 63) / 64);
    out[i] = Math.tanh((y2 * 2.4 / Math.sqrt(al * 6) + b * 1.4) * e * 0.9);
    if (!(i & 32767)) yield;
  }
  return peakTo([fades(out, 100, sr * 1.5)], 0.95);
}

// ---- plucked string (extended Karplus–Strong): tuned all-pass, pick position, wooden body ----
function* pluck(sr, midi, { dur, t60, bright, pos, damp, body }) {
  const R = rng(900 + midi); const len = Math.ceil(dur * sr); const out = new Float32Array(len);
  const P = sr / mtof(midi); const S = damp;
  const N = Math.floor(P - S - 0.3); const fr = P - S - N; const C = (1 - fr) / (1 + fr);
  const line = new Float64Array(N);
  let lp = 0; let mean = 0;
  for (let i = 0; i < N; i++) { lp += bright * ((R() * 2 - 1) - lp); line[i] = lp; }
  const raw = line.slice(); const off = Math.max(1, Math.round(N * pos));
  for (let i = 0; i < N; i++) { line[i] = raw[i] - raw[(i - off + N) % N] * 0.92; mean += line[i]; }
  for (let i = 0; i < N; i++) line[i] -= mean / N;
  const rho = 0.001 ** (P / (sr * t60));
  let j = 0; let px = 0; let ax = 0; let ay = 0;
  for (let i = 0; i < len; i++) {
    const x = line[j]; out[i] = x;
    const f = ((1 - S) * x + S * px) * rho; px = x;
    const y = C * f + ax - C * ay; ax = f; ay = y;
    line[j] = y; if (++j === N) j = 0;
    if (!(i & 32767)) yield;
  }
  const dry = out.slice();
  for (const [f, bw, g] of body) {
    const rr = Math.exp((-Math.PI * bw) / sr); const a1 = 2 * rr * Math.cos((TAU * f) / sr); const a2 = rr * rr; const k = g * (1 - rr);
    let y1 = 0; let y2 = 0;
    for (let i = 0; i < len; i++) { const y = dry[i] * k + a1 * y1 - a2 * y2; y2 = y1; y1 = y; out[i] += y; }
    yield;
  }
  return rmsAttack(fades(out, 24, sr * 0.5), sr);
}
/** Equal loudness across notes: level the first 300 ms rather than the peak. */
function rmsAttack(d, sr) {
  let e = 0; const n = Math.min(d.length, sr * 0.3 | 0);
  for (let i = 0; i < n; i++) e += d[i] * d[i];
  const k = 0.2 / (Math.sqrt(e / n) || 1);
  for (let i = 0; i < d.length; i++) d[i] = Math.tanh(d[i] * k);
  return [d];
}

function* bell(sr, midi) {
  const len = Math.ceil(5.5 * sr); const L = new Float32Array(len); const Q = new Float32Array(len);
  const f = mtof(midi);
  const M = [[1, 1, 1.5], [1.003, 0.6, 1.35], [2.002, 0.34, 0.9], [2.76, 0.2, 0.42], [4.07, 0.1, 0.24], [5.4, 0.07, 0.12], [8.93, 0.03, 0.05]];
  for (let k = 0; k < M.length; k++) {
    const [r, a, tau] = M[k]; const w = (TAU * f * r) / sr; const dec = Math.exp(-1 / (tau * sr)); const p = 0.5 + (k % 2 ? 0.28 : -0.28) * (k > 0);
    let e = a;
    for (let i = 0; i < len; i++) { const s = e * Math.sin(w * i); L[i] += s * (1 - p); Q[i] += s * p; e *= dec; }
    yield;
  }
  fades(L, 90, sr * 0.6); fades(Q, 90, sr * 0.6);
  return peakTo([L, Q], 0.7);
}

// ---- PADsynth (Nasca): smear each harmonic into a band, random phases, one inverse FFT.
// The result is a lush, chorus-like, perfectly periodic loop. ----
const PN = 1 << 17;
let twC = null; let twS = null;
function* pad(sr, midi, { harm, bw, spread = 1 }) {
  const f = mtof(midi); const R = rng(4000 + midi); const N = PN; const H = N >> 1;
  const re = new Float64Array(N); const im = new Float64Array(N);
  for (let h = 1; h < 64 && f * h < Math.min(9000, sr * 0.45); h++) {
    const a = harm(h, f * h); if (a <= 0) continue;
    const w = Math.max(0.4, ((2 ** (bw / 1200) - 1) * f * h ** spread * N) / sr); const c = (f * h * N) / sr;
    for (let i = Math.max(1, Math.floor(c - w * 3)); i < Math.min(H, c + w * 3); i++) re[i] += (a * Math.exp(-(((i - c) / w) ** 2))) / Math.sqrt(w);
  }
  yield;
  for (let i = 1; i < H; i++) {
    if (re[i] === 0) continue;
    const p = R() * TAU; const m = re[i]; re[i] = m * Math.cos(p); im[i] = m * Math.sin(p);
  }
  yield;
  if (!twC) {
    twC = new Float64Array(H); twS = new Float64Array(H);
    for (let i = 0; i < H; i++) { twC[i] = Math.cos((TAU * i) / N); twS[i] = Math.sin((TAU * i) / N); }
    yield;
  }
  for (let i = 1, j = 0; i < N; i++) {
    let b = H; for (; j & b; b >>= 1) j ^= b; j ^= b;
    if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; }
  }
  yield;
  for (let s = 2; s <= N; s <<= 1) { butterflies(re, im, s, N); yield; }
  const d = new Float32Array(N); for (let i = 0; i < N; i++) d[i] = re[i];
  yield;
  return rmsTo([d], 0.2);
}
function butterflies(re, im, s, N) {
  const h = s >> 1; const st = N / s;
  for (let i = 0; i < N; i += s) {
    for (let k = 0, t = 0; k < h; k++, t += st) {
      const a = i + k; const b = a + h; const c = twC[t]; const q = twS[t];
      const x = re[b] * c - im[b] * q; const y = re[b] * q + im[b] * c;
      re[b] = re[a] - x; im[b] = im[a] - y; re[a] += x; im[a] += y;
    }
  }
}

// ---- impulse responses (built at the context's own rate, energy-normalised by hand) ----
function* impulse(sr, { sec, dark0, dark1, darkT, early, energy, build }) {
  const len = Math.floor(sec * sr); const out = [];
  for (let ch = 0; ch < 2; ch++) {
    const R = rng(1234 + ch * 777); const d = new Float32Array(len); let y1 = 0; let y2 = 0;
    for (let i = 0; i < len; i++) {
      const t = i / sr; const al = dark1 + (dark0 - dark1) * Math.exp(-t / darkT);
      y1 += al * ((R() * 2 - 1) - y1); y2 += al * (y1 - y2);
      d[i] = y2 * Math.exp((-t * 6.91) / (sec * 0.85)) * ((2 - al) / al) ** 0.7 * Math.min(1, t / build);
      if (!(i & 16383)) yield;
    }
    for (let k = 0; k < early.length; k++) d[Math.floor(((early[k] + ch * 3.7) / 1000) * sr)] += (0.45 / (k + 1)) * (R() < 0.5 ? -1 : 1);
    fades(d, 0, sr * 0.1); out.push(d);
  }
  let e = 0; for (const d of out) for (let i = 0; i < len; i++) e += d[i] * d[i];
  const k = Math.sqrt(energy / (e / 2)); for (const d of out) for (let i = 0; i < len; i++) d[i] *= k;
  return out;
}

const WOOD = [1, 2.1, 3.4, 5.2, 7.7]; const METAL = [1, 1.59, 2.31, 3.37, 4.53, 5.97];
const ZHENG = { dur: 3.4, t60: 4.2, bright: 0.75, pos: 0.11, damp: 0.22, body: [[205, 60, 1.6], [410, 90, 1.1], [880, 160, 0.7]] };
const GUITAR = { dur: 2.8, t60: 3, bright: 0.34, pos: 0.2, damp: 0.42, body: [[104, 30, 1.8], [212, 45, 1.3], [390, 80, 0.7]] };
const formant = (f, c, w) => Math.exp(-(((f - c) / w) ** 2));

const RECIPES = {
  white, pink, brown, roar: (sr, v) => roar(sr, 71 + v), thunder: (sr, v) => thunder(sr, 81 + v * 7),
  exhale: (sr, v) => bubbles(sr, 307 + v, { dur: 2.1, count: 170, r0: 2, r1: 11.5, skew: 1.1, when: (R) => ((R() + R()) / 2) * 0.8 }),
  burst: (sr, v) => bubbles(sr, 211 + v, { dur: 2.4, count: 260, r0: 1.8, r1: 17, when: (R) => R() ** 2.3 }),
  trickle: (sr, v) => bubbles(sr, 101 + v, { dur: 2.2, count: 22, r0: 2, r1: 7, when: (R) => R() ** 1.3 }),
  glug: (sr, v) => bubbles(sr, 401 + v, { dur: 1.7, count: 13, r0: 6, r1: 22, skew: 0.9, when: (R) => R() ** 1.3 * 0.85 }),
  drops: (sr, v) => bubbles(sr, 451 + v, { dur: 2, count: 90, r0: 0.7, r1: 4, when: (R) => R() ** 1.9 }),
  crunch: (sr, v) => clicks(sr, 503 + v * 17, { dur: 0.36, count: 15, f0: 380, f1: 2100, tau0: 0.002, tau1: 0.011, skew: 1.6, big: 2 }),
  rustle: (sr, v) => clicks(sr, 541 + v, { dur: 0.75, count: 260, f0: 1200, f1: 6500, tau0: 0.0004, tau1: 0.003, skew: 1.1, stereo: true, heavy: 2.5 }),
  sand: (sr, v) => clicks(sr, 561 + v, { dur: 0.6, count: 420, f0: 500, f1: 3200, tau0: 0.0004, tau1: 0.002, skew: 1.6, heavy: 2 }),
  shrimp: (sr) => clicks(sr, 577, { dur: 6, count: 520, f0: 1900, f1: 5200, tau0: 0.0002, tau1: 0.0008, loop: true, stereo: true, heavy: 7, ex: 0.0003 }),
  sizzle: (sr) => clicks(sr, 587, { dur: 3.5, count: 5200, f0: 1800, f1: 9500, tau0: 0.0002, tau1: 0.0016, loop: true, stereo: true, heavy: 6, ex: 0.0004 }),
  wood: (sr, v) => creak(sr, 601 + v * 31, { dur: 1.5 + v * 0.3, f0: 240, f1: 420, modes: WOOD, rate: 34, tau: 0.018 }),
  groan: (sr, v) => creak(sr, 641 + v * 31, { dur: 3, f0: 120, f1: 230, modes: METAL, rate: 16, tau: 0.22 }),
  strain: (sr) => creak(sr, 677, { dur: 2.6, f0: 380, f1: 400, modes: [1, 2.02, 3.05, 4.9], rate: 46, tau: 0.012 }),
  zheng: (sr, m) => pluck(sr, m, ZHENG), guitar: (sr, m) => pluck(sr, m, GUITAR), bell,
  // breathy choir-like air · warm felt · bowed strings · low brass
  airy: (sr, m) => pad(sr, m, { bw: 34, spread: 1.05, harm: (h, f) => (0.8 / h ** 2.1) + (0.10 * formant(f, 700, 260) + 0.05 * formant(f, 1500, 420) + 0.02 * formant(f, 3000, 900)) }),
  warm: (sr, m) => pad(sr, m, { bw: 18, harm: (h, f) => (h % 2 ? 1 : 0.55) / h ** 2.2 / (1 + (f / 1600) ** 2) }),
  strings: (sr, m) => pad(sr, m, { bw: 26, harm: (h, f) => (1 / h) * (0.35 + formant(f, 480, 260) + 0.7 * formant(f, 1200, 500)) / (1 + (f / 3200) ** 3) }),
  brass: (sr, m) => pad(sr, m, { bw: 11, spread: 0.9, harm: (h, f) => (1 / h ** 0.55) * (0.5 + formant(f, 380, 330)) / (1 + (f / 1300) ** 2) }),
  irDark: (sr) => impulse(sr, { sec: 2.4, dark0: 0.4, dark1: 0.06, darkT: 0.35, build: 0.03, energy: 0.4, early: [9, 17, 29, 43, 67] }),
  irHall: (sr) => impulse(sr, { sec: 3, dark0: 0.75, dark1: 0.2, darkT: 0.9, build: 0.015, energy: 0.4, early: [13, 21, 34, 47] }),
};
const VARIANTS = { exhale: 4, burst: 2, trickle: 3, glug: 3, drops: 2, crunch: 3, rustle: 2, sand: 2, wood: 3, groan: 3, roar: 2, thunder: 2 };

const STEP = { zheng: 3, guitar: 3, bell: 7, airy: 12, warm: 12, strings: 12, brass: 12 };
const LOW = { zheng: 50, guitar: 38, bell: 72, airy: 48, warm: 48, strings: 36, brass: 24 };
const HIGH = { zheng: 86, guitar: 65, bell: 86, airy: 72, warm: 60, strings: 60, brass: 48 };
/** Nearest sampled root for a pitched instrument. */
export const rootOf = (name, midi) => clamp(Math.round((midi - LOW[name]) / STEP[name]) * STEP[name] + LOW[name], LOW[name], HIGH[name]);
const roots = (name) => { const a = []; for (let m = LOW[name]; m <= HIGH[name]; m += STEP[name]) a.push(`${name}#${m}`); return a; };
const all = (name) => Array.from({ length: VARIANTS[name] || 1 }, (_, i) => `${name}#${i}`);

/** Build order: what the title screen and the first minute need comes first. */
export const LIBRARY = [
  'white#0', 'pink#0', 'brown#0', ...all('drops'), ...all('glug'), ...roots('warm'), ...roots('guitar'), ...roots('zheng'),
  ...all('burst'), ...all('exhale'), ...all('trickle'), ...all('wood'), ...roots('airy'), ...roots('bell'), 'shrimp#0',
  ...all('crunch'), ...all('rustle'), ...all('sand'), 'strain#0', ...all('groan'), 'sizzle#0', ...roots('strings'), ...roots('brass'), ...all('roar'),
];

/** Lazily built sample library. step(ms) does background work; get(key) finishes a buffer now if it must. */
export class Bank {
  constructor() {
    this.ctx = null;
    this.pcm = new Map(); // key → Float32Array[] waiting for a context
    this.buf = new Map(); // key → AudioBuffer
    this.queue = LIBRARY.map((k) => ({ key: k, gen: null }));
  }
  want(key) {
    if (this.buf.has(key) || this.pcm.has(key)) return;
    const i = this.queue.findIndex((j) => j.key === key);
    const job = i >= 0 ? this.queue.splice(i, 1)[0] : { key, gen: null };
    this.queue.splice(this.queue[0]?.gen ? 1 : 0, 0, job); // after the one in progress
  }
  _open(job) {
    const [, name, arg, sr] = /^(\w+)#(\d+)(?:@(\d+))?$/.exec(job.key);
    job.gen = RECIPES[name](+(sr || SR), +arg);
  }
  step(ms) {
    if (!this.queue.length) return;
    const t0 = performance.now();
    do {
      const job = this.queue[0];
      if (!job.gen) this._open(job);
      const r = job.gen.next();
      if (r.done) { this.queue.shift(); this.pcm.set(job.key, r.value); }
    } while (this.queue.length && performance.now() - t0 < ms);
  }
  has(key) { return this.buf.has(key) || this.pcm.has(key); }
  /** AudioBuffer for "name#variant"; builds it synchronously when it is not ready yet. */
  get(key) {
    let b = this.buf.get(key);
    if (b) return b;
    if (!this.pcm.has(key)) {
      const i = this.queue.findIndex((j) => j.key === key);
      const job = i >= 0 ? this.queue.splice(i, 1)[0] : { key, gen: null };
      if (!job.gen) this._open(job);
      let r; do r = job.gen.next(); while (!r.done);
      this.pcm.set(key, r.value);
    }
    const pcm = this.pcm.get(key); const at = key.indexOf('@');
    b = this.ctx.createBuffer(pcm.length, pcm[0].length, at < 0 ? SR : +key.slice(at + 1));
    for (let c = 0; c < pcm.length; c++) b.getChannelData(c).set(pcm[c]);
    this.buf.set(key, b); this.pcm.delete(key);
    return b;
  }
  /** A random variant, preferring ones that are already built. */
  any(name) {
    const n = VARIANTS[name] || 1; const s = (Math.random() * n) | 0;
    for (let i = 0; i < n; i++) { const k = `${name}#${(s + i) % n}`; if (this.has(k)) return this.get(k); }
    return this.get(`${name}#${s}`);
  }
}

const curves = new Map();
/** tanh saturation, ±1 → ±1. */
export function drive(k) {
  let c = curves.get(k);
  if (!c) {
    c = new Float32Array(1025);
    for (let i = 0; i < 1025; i++) c[i] = Math.tanh(k * (i / 512 - 1)) / Math.tanh(k);
    curves.set(k, c);
  }
  return c;
}
/** Final clipper; its input is halved, so the curve spans ±2. Transparent to 0.8, never above 0.98. */
export function softClip() {
  const c = new Float32Array(4097);
  for (let i = 0; i < 4097; i++) {
    const s = (i / 2048 - 1) * 2; const a = Math.abs(s);
    c[i] = Math.sign(s) * (a <= 0.8 ? a : 0.8 + 0.18 * Math.tanh((a - 0.8) / 0.18));
  }
  return c;
}
