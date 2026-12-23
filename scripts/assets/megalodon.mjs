// The megalodon is our own derivative of the great white (Mateus Schwaab, CC BY 4.0): same mesh, new body, bigger teeth, new hide.
// reshape() works on the scaled mesh (+Z snout, +Y up, length L, centred); paint() then draws the skin per texel in body space.
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), mix = (a, b, t) => a + (b - a) * t, smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const curve = (K) => (t) => { let i = 0; while (i < K.length - 2 && t > K[i + 1][0]) i++; const [a, x] = K[i], [b, y] = K[i + 1]; return mix(x, y, smooth(a, b, t)); };

// The great white's trunk without fins, in body lengths: t 0 snout … 1 tail.
const axis = curve([[0, 0.045], [0.1, 0.036], [0.2, 0.032], [0.45, 0.022], [0.6, 0], [0.75, -0.024], [1, -0.03]]);
const rx = curve([[0, 0.035], [0.05, 0.056], [0.1, 0.077], [0.2, 0.082], [0.4, 0.084], [0.5, 0.077], [0.6, 0.058], [0.7, 0.043], [0.78, 0.029], [1, 0.026]]);
const ry = curve([[0, 0.03], [0.05, 0.055], [0.1, 0.072], [0.2, 0.087], [0.4, 0.096], [0.5, 0.083], [0.6, 0.055], [0.7, 0.042], [0.78, 0.028], [1, 0.03]]);
// How much heavier the megalodon is there.
const gx = curve([[0, 1.62], [0.05, 1.5], [0.12, 1.42], [0.22, 1.42], [0.4, 1.46], [0.55, 1.42], [0.7, 1.34], [0.8, 1.3], [1, 1.1]]);
const gy = curve([[0, 1.36], [0.06, 1.3], [0.14, 1.32], [0.3, 1.34], [0.45, 1.34], [0.6, 1.36], [0.72, 1.3], [0.8, 1.2], [1, 1.05]]);
const EYES = [[-0.0202, 0.064, 0.4421], [0.0456, 0.0622, 0.4384]]; // measured: the great white's head is turned a little

/** p in body lengths -> reshaped p. Smooth in space, so it can be differentiated for normals and applied to the open jaw too. */
function warp(x, y, z, o) {
  for (const E of EYES) { const d = Math.hypot(x - E[0], y - E[1], z - E[2]), k = mix(0.62, 1, smooth(0.008, 0.03, d)); x = E[0] + (x - E[0]) * k; y = E[1] + (y - E[1]) * k; z = E[2] + (z - E[2]) * k; }
  const t = 0.5 - z, yc = axis(t), a = rx(t), b = ry(t), Y = y - yc, rho = Math.hypot(x / a, Y / b) || 1e-6; const cx = x / a / rho, cy = Y / b / rho;
  const fin = smooth(1.02, 1.6, rho), pec = fin * smooth(0.2, 0.26, t) * smooth(0.48, 0.42, t) * smooth(0.45, 0, cy), dor = fin * smooth(0.3, 0.36, t) * smooth(0.6, 0.55, t) * smooth(0.6, 0.9, cy), tail = smooth(0.78, 0.88, t);
  // trunk: scaled; beyond the skin: fins ride outwards and keep (roughly) their own size
  const out = Math.max(0, rho - 1), k = mix(mix(1, 0.8, pec), 1.12, tail), inside = Math.min(rho, 1);
  let X = cx * a * (gx(t) * inside + out * k), Q = cy * b * (gy(t) * inside + out * k);
  if (Q < 0) Q *= 1 + 0.13 * smooth(0.02, 0.09, t) * smooth(0.34, 0.2, t); // heavy lower jaw and throat
  let T = t; T += (0.315 - t) * -0.3 * pec + (0.44 - t) * -0.22 * dor; // broad paddles, a broad-based dorsal
  if (T < 0.085) T = 0.085 - (0.085 - T) * 0.66; // blunt snout
  o[0] = X; o[1] = Q + yc * 1.05; o[2] = 0.5 - T; return o;
}

const ISLE = { skin: 0, mouth: 1, teeth: 2, eye: 3 };
const isle = (u, v) => (v > 0.27 && v < 0.53 && u > 0.78 ? ISLE.eye : u > 0.5 && v > 0.33 ? ISLE.teeth : u > 0.23 && u < 0.56 && v > 0.36 ? ISLE.mouth : ISLE.skin);

export function reshape(g, L) {
  const n = g.P.length / 3, P = g.P, N = g.N, J = g.X.JAW, o = [0, 0, 0], q = [0, 0, 0], D = [[], [], []], e = 1e-4; const src = (g.X.SRC = new Float32Array(n * 3));
  { // which island a vertex belongs to: decided per UV shell, by the majority of its vertices
    const p = Uint32Array.from({ length: n }, (_, i) => i), f = (i) => { while (p[i] !== i) i = p[i] = p[p[i]]; return i; }; for (let t = 0; t < g.I.length; t += 3) { p[f(g.I[t])] = f(g.I[t + 1]); p[f(g.I[t + 1])] = f(g.I[t + 2]); }
    const V = new Map(); for (let i = 0; i < n; i++) { const r = f(i), v = V.get(r) ?? V.set(r, [0, 0, 0, 0]).get(r); v[isle(g.U[i * 2], g.U[i * 2 + 1])]++; } const K = (g.X.KIND = new Float32Array(n * 3)); for (let i = 0; i < n; i++) { const v = V.get(f(i)), k = v.indexOf(Math.max(...v)); K[i * 3] = k >= ISLE.teeth ? (P[i * 3 + 1] / L > 0.041 ? ISLE.eye : ISLE.teeth) : k; } // eyes and upper teeth are neighbours in the texture, not on the shark
  }
  // teeth: one component each, enlarged from the gum (the tip is the vertex farthest from the component's centre)
  const par = Uint32Array.from({ length: n }, (_, i) => i), find = (i) => { while (par[i] !== i) i = par[i] = par[par[i]]; return i; }; const at = new Map();
  for (let i = 0; i < n; i++) { const k = `${P[i * 3].toFixed(4)},${P[i * 3 + 1].toFixed(4)},${P[i * 3 + 2].toFixed(4)}`; if (at.has(k)) par[find(i)] = find(at.get(k)); else at.set(k, i); }
  for (let t = 0; t < g.I.length; t += 3) { par[find(g.I[t])] = find(g.I[t + 1]); par[find(g.I[t + 1])] = find(g.I[t + 2]); }
  const teeth = new Map(); for (let i = 0; i < n; i++) if (g.X.KIND[i * 3] === ISLE.teeth) (teeth.get(find(i)) ?? teeth.set(find(i), []).get(find(i))).push(i);
  for (let i = 0; i < n; i++) {
    const x = P[i * 3] / L, y = P[i * 3 + 1] / L, z = P[i * 3 + 2] / L; src.set([x, y, z], i * 3); warp(x, y, z, o);
    for (let c = 0; c < 3; c++) { const s = [x, y, z]; s[c] += e; warp(...s, q); D[c] = [(q[0] - o[0]) / e, (q[1] - o[1]) / e, (q[2] - o[2]) / e]; } // columns of the Jacobian
    const cr = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; const C = [cr(D[1], D[2]), cr(D[2], D[0]), cr(D[0], D[1])]; const m = [0, 1, 2].map((r) => C[0][r] * N[i * 3] + C[1][r] * N[i * 3 + 1] + C[2][r] * N[i * 3 + 2]), l = Math.hypot(...m) || 1;
    const jk = 1.22 / L * smooth(0.27, 0.37, z); warp(x + J[i * 3] * jk, y + J[i * 3 + 1] * jk, z + J[i * 3 + 2] * jk, q); // the source skinning also drags the gills
    for (let c = 0; c < 3; c++) { P[i * 3 + c] = o[c] * L; J[i * 3 + c] = (q[c] - o[c]) * L; N[i * 3 + c] = m[c] / l; }
  }
  const upper = []; let count = 0;
  for (const v of teeth.values()) {
    if (v.length > 80) continue; count++; let jy = 0; for (const i of v) jy += J[i * 3 + 1]; const up = jy / v.length < -0.05 ? 1 : -1; // the lower jaw drops: its teeth point up
    let tip = v[0], base = v[0]; for (const i of v) { if (P[i * 3 + 1] * up > P[tip * 3 + 1] * up) tip = i; if (P[i * 3 + 1] * up < P[base * 3 + 1] * up) base = i; } const span = (P[tip * 3 + 1] - P[base * 3 + 1]) * up || 1e-6;
    const c = [0, 0, 0]; let m = 0; for (const i of v) if ((P[i * 3 + 1] - P[base * 3 + 1]) * up < span * 0.3) { m++; for (let k = 0; k < 3; k++) c[k] += P[i * 3 + k]; } for (let k = 0; k < 3; k++) c[k] /= m; // middle of the root
    const ax = [0, 1, 2].map((k) => P[tip * 3 + k] - c[k]), H = Math.hypot(...ax); for (let k = 0; k < 3; k++) ax[k] /= H;
    for (const i of v) { const d = [0, 1, 2].map((k) => P[i * 3 + k] - c[k]), h = d[0] * ax[0] + d[1] * ax[1] + d[2] * ax[2], r = h / H, wide = mix(1.65, 0.45, clamp(r)), tall = mix(up > 0 ? 0.3 : 0.12, up > 0 ? 1.2 : 1.5, r) * H; for (let k = 0; k < 3; k++) P[i * 3 + k] = c[k] + (d[k] - ax[k] * h) * wide + ax[k] * tall; } // short roots, or they come out through the lip
    if (up < 0) upper.push({ v, x: c[0], z: c[2] });
  }
  // the great white has no upper front teeth: fill the gap with copies of its neighbour
  upper.sort((a, b) => a.x - b.x); let gap = 1; for (let i = 1; i < upper.length; i++) if (upper[i].x - upper[i - 1].x > upper[gap].x - upper[gap - 1].x) gap = i;
  g.copies = [1, 2].map((k) => { const front = (A) => A.reduce((p, q) => (q.z > p.z ? q : p)), a = front(upper.slice(gap - 2, gap)), b = front(upper.slice(gap, gap + 2)); return { v: a.v, dx: (b.x - a.x) * k / 3, dz: (b.z - a.z) * k / 3 + L * 0.004 }; });
  // back to exactly L long and centred
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let i = 0; i < n * 3; i++) { lo[i % 3] = Math.min(lo[i % 3], P[i]); hi[i % 3] = Math.max(hi[i % 3], P[i]); } const s = L / (hi[2] - lo[2]); for (let i = 0; i < n * 3; i++) { P[i] = (P[i] - (i % 3 ? (lo[i % 3] + hi[i % 3]) / 2 : 0)) * s; J[i] *= s; }
  const P2 = Array.from(P), N2 = Array.from(N), U2 = Array.from(g.U), X2 = {}, I2 = Array.from(g.I); for (const k in g.X) X2[k] = Array.from(g.X[k]);
  for (const { v, dx, dz } of g.copies) { const re = new Map(); for (const i of v) { re.set(i, P2.length / 3); P2.push(P[i * 3] + dx * s, P[i * 3 + 1], P[i * 3 + 2] + dz * s); N2.push(N[i * 3], N[i * 3 + 1], N[i * 3 + 2]); U2.push(g.U[i * 2], g.U[i * 2 + 1]); for (const k in X2) for (let c = 0; c < 3; c++) X2[k].push(g.X[k][i * 3 + c]); } for (let t = 0; t < g.I.length; t += 3) if (re.has(g.I[t])) I2.push(re.get(g.I[t]), re.get(g.I[t + 1]), re.get(g.I[t + 2])); }
  delete g.copies; for (const k in X2) g.X[k] = Float32Array.from(X2[k]); Object.assign(g, { P: Float32Array.from(P2), N: Float32Array.from(N2), U: Float32Array.from(U2), M: new Uint16Array(P2.length / 3), I: Uint32Array.from(I2) });
  return count;
}

/** The great white's two flanks share one texture. Give each its own tile (left | right) so scars need not be mirrored. */
export function unmirror(g) {
  const n = g.P.length / 3, side = new Map(), add = [], I = Uint32Array.from(g.I);
  const turn = (t) => { const [a, b, c] = [I[t] * 2, I[t + 1] * 2, I[t + 2] * 2], u = g.U; return (u[b] - u[a]) * (u[c + 1] - u[a + 1]) - (u[c] - u[a]) * (u[b + 1] - u[a + 1]) > 0 ? 1 : -1; }; let vote = 0; for (let t = 0; t < I.length; t += 3) vote += turn(t) * Math.sign(g.P[I[t] * 3]) * (Math.abs(g.P[I[t] * 3]) > 1 ? 1 : 0);
  for (let t = 0; t < I.length; t += 3) { const right = turn(t) * vote > 0 ? 1 : 0; // mirrored halves wind the other way in the texture (x = 0 is not the midline of the turned head)
    for (let c = 0; c < 3; c++) { const k = I[t + c] * 2 + right; let j = side.get(k); if (j === undefined) { j = add.length; side.set(k, j); add.push([I[t + c], right]); } I[t + c] = j; } }
  const pick = (A, w) => { const o = new Float32Array(add.length * w); add.forEach(([i], j) => { for (let c = 0; c < w; c++) o[j * w + c] = A[i * w + c]; }); return o; }; const U = pick(g.U, 2); add.forEach(([, r], j) => { U[j * 2] = (clamp(U[j * 2], 0.001, 0.999) + r) / 2; });
  const X = {}; for (const k in g.X) X[k] = pick(g.X[k], 3); Object.assign(g, { P: pick(g.P, 3), N: pick(g.N, 3), U, M: new Uint16Array(add.length), I, X }); return add.length - n;
}

/** One round of PN-triangle subdivision on skin and mouth: the boss fills the screen, so its outline must be round. */
export function refine(g) {
  const n = g.P.length / 3, key = (i) => `${g.P[i * 3].toFixed(4)},${g.P[i * 3 + 1].toFixed(4)},${g.P[i * 3 + 2].toFixed(4)}`, sum = new Map(), id = Array.from({ length: n }, (_, i) => key(i));
  const soft = (i) => g.X.KIND[i * 3] < 2; for (let i = 0; i < n; i++) if (soft(i)) { const s = sum.get(id[i]) ?? sum.set(id[i], [0, 0, 0]).get(id[i]); for (let c = 0; c < 3; c++) s[c] += g.N[i * 3 + c]; } for (const s of sum.values()) { const l = Math.hypot(...s) || 1; for (let c = 0; c < 3; c++) s[c] /= l; }
  const P = Array.from(g.P), N = Array.from(g.N), U = Array.from(g.U), X = {}; for (const k in g.X) X[k] = Array.from(g.X[k]); const mids = new Map(), I = [];
  const mid = (a, b) => {
    const k = a < b ? a * n + b : b * n + a; let m = mids.get(k); if (m !== undefined) return m; m = P.length / 3; mids.set(k, m); const na = sum.get(id[a]), nb = sum.get(id[b]); let wa = 0, wb = 0, len = 0; for (let c = 0; c < 3; c++) { const d = g.P[b * 3 + c] - g.P[a * 3 + c]; wa += d * na[c]; wb -= d * nb[c]; len += d * d; }
    const off = [0, 1, 2].map((c) => -(wa * na[c] + wb * nb[c]) / 8), o = Math.hypot(...off), q = Math.min(1, 0.1 * Math.sqrt(len) / (o || 1)); const nn = [0, 1, 2].map((c) => g.N[a * 3 + c] + g.N[b * 3 + c]), l = Math.hypot(...nn) || 1;
    for (let c = 0; c < 3; c++) { P.push((g.P[a * 3 + c] + g.P[b * 3 + c]) / 2 + off[c] * q); N.push(nn[c] / l); for (const k in X) X[k].push((g.X[k][a * 3 + c] + g.X[k][b * 3 + c]) / 2); } for (let c = 0; c < 2; c++) U.push((g.U[a * 2 + c] + g.U[b * 2 + c]) / 2); return m;
  };
  for (let t = 0; t < g.I.length; t += 3) { const [a, b, c] = [g.I[t], g.I[t + 1], g.I[t + 2]]; if (!soft(a)) { I.push(a, b, c); continue; } const x = mid(a, b), y = mid(b, c), z = mid(c, a); I.push(a, x, z, x, b, y, z, y, c, x, y, z); }
  for (const k in X) X[k] = Float32Array.from(X[k]); Object.assign(g, { P: Float32Array.from(P), N: Float32Array.from(N), U: Float32Array.from(U), M: new Uint16Array(P.length / 3), I: Uint32Array.from(I), X });
}

// ---------- hide ----------
const hash = (x, y, z) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483647 - 1640531526); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const noise = (x, y, z) => { const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z); let a = x - X, b = y - Y, c = z - Z; a = a * a * (3 - 2 * a); b = b * b * (3 - 2 * b); c = c * c * (3 - 2 * c); const f = (i, j) => mix(hash(X, Y + i, Z + j), hash(X + 1, Y + i, Z + j), a); return mix(mix(f(0, 0), f(1, 0), b), mix(f(0, 1), f(1, 1), b), c); };
const fbm = (x, y, z, n) => { let s = 0, a = 0.5, t = 0; for (let i = 0; i < n; i++) { s += a * noise(x, y, z); t += a; a *= 0.5; x = x * 2.03 + 7.1; y = y * 2.03 + 3.7; z = z * 2.03 + 1.9; } return s / t; };
const rng = (s) => () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

/** Scars as strokes in metres on the unrolled flank: [side, s along the body from the snout, h above the axis, angle, length, width, bend]. */
function scars() {
  const R = rng(1977), S = []; const add = (side, s, h, a, l, w, bend = 0) => S.push([side, s, h, a, l, w, bend]);
  for (let i = 0; i < 4; i++) add(1, 2.6 + i * 0.27, 1.0 - i * 0.12, -0.95 + i * 0.05, 1.9 - Math.abs(i - 1.4) * 0.4, 0.05 + 0.02 * (i === 1), 0.22); // claw-like rakes over the right cheek
  add(-1, 1.7, 0.75, -0.42, 2.6, 0.085, 0.3); add(-1, 2.15, 1.02, -0.38, 1.3, 0.045, 0.2); // the old gash behind the left eye
  for (let i = 0; i < 11; i++) { const a = i / 10 * Math.PI; add(-1, 8.3 + Math.cos(a) * 1.05, 0.25 + Math.sin(a) * 0.72, a, 0.24, 0.1); add(-1, 8.3 + Math.cos(a) * 1.0, 0.0 - Math.sin(a) * 0.5, -a, 0.2, 0.08); } // a rival's bite
  for (let i = 0; i < 5; i++) add(1, 9.2 + i * 0.42, 0.75 - i * 0.05, 1.25, 1.15 - i * 0.12, 0.06, 0.12); // propeller cuts
  for (let i = 0; i < 90; i++) { const l = 0.18 + R() ** 3 * 1.5; add(R() < 0.5 ? 1 : -1, 0.7 + R() ** 1.3 * 11.5, (R() - 0.35) * 2.3, (R() - 0.5) * 2.4, l, 0.012 + l * 0.018 * R(), (R() - 0.5) * 0.5); }
  return S;
}
const rings = () => { const R = rng(88); return Array.from({ length: 26 }, () => [R() < 0.5 ? 1 : -1, 0.35 + R() ** 1.5 * 3.4, (R() - 0.3) * 1.7, 0.03 + R() ** 2 * 0.06]); }; // squid suckers, round the face

/** Draws colour, normal and roughness. `texels(fn)` visits every covered texel with its source position (body lengths). */
export function paint({ g, L, W, H, col, nrm, orm, raster }) {
  const n = W * H, pos = new Float32Array(n * 3).fill(9), kind = new Uint8Array(n).fill(9), side = new Int8Array(n), h = new Float32Array(n), S = g.X.SRC; const px = new Float32Array(n);
  for (let t = 0; t < g.I.length; t += 3) {
    const [a, b, c] = [g.I[t], g.I[t + 1], g.I[t + 2]], uv = (i) => [g.U[i * 2] * W, g.U[i * 2 + 1] * H], A = uv(a), B = uv(b), C = uv(c); const k = g.X.KIND[a * 3], sd = g.U[a * 2] >= 0.5 ? 1 : -1;
    const e = [0, 1, 2].map((q) => g.P[b * 3 + q] - g.P[a * 3 + q]), f = [0, 1, 2].map((q) => g.P[c * 3 + q] - g.P[a * 3 + q]); const area = Math.hypot(e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]), ua = Math.abs((B[0] - A[0]) * (C[1] - A[1]) - (C[0] - A[0]) * (B[1] - A[1])) || 1, m = Math.sqrt(area / ua);
    raster(A[0], A[1], B[0], B[1], C[0], C[1], W, H, (x, y, u, v, w) => { const i = y * W + x; for (let q = 0; q < 3; q++) pos[i * 3 + q] = S[a * 3 + q] * u + S[b * 3 + q] * v + S[c * 3 + q] * w; kind[i] = k; side[i] = sd; px[i] = m; });
  }
  const SC = scars(), RG = rings(); let covered = 0;
  for (let i = 0; i < n; i++) {
    if (kind[i] === 9) continue; covered++; const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2], t = 0.5 - z, r = col[i * 4] / 255, gr = col[i * 4 + 1] / 255, b = col[i * 4 + 2] / 255, lum = r * 0.3 + gr * 0.59 + b * 0.11; let c;
    const X = x * L, Y = y * L, Z = z * L;
    if (kind[i] === ISLE.eye) { const k = 0.35 + 0.25 * noise(X * 60, Y * 60, Z * 60); c = [r * k, gr * k, b * k]; orm[i * 4 + 1] = 30; }
    else if (kind[i] === ISLE.teeth) { const f = fbm(X * 9, Y * 14, Z * 9, 4), k = clamp(lum * 0.35 + 0.68) * mix(0.78, 1.04, f); c = [0.86 * k, 0.8 * k, 0.67 * k]; orm[i * 4 + 1] = 120; nrm[i * 4] = nrm[i * 4 + 1] = 128; nrm[i * 4 + 2] = 255; }
    else if (kind[i] === ISLE.mouth) { const f = fbm(X * 5, Y * 5, Z * 5, 4); const k = mix(0.45, 0.92, f) * mix(0.55, 1, smooth(0.13, 0.05, t)); c = [r * k, gr * k * 0.84, b * k * 0.86]; orm[i * 4 + 1] = 70; }
    else {
      const big = fbm(X * 0.55 + 3, Y * 0.8, Z * 0.42, 4), mid = fbm(X * 2.6, Y * 3.4, Z * 2.1 + 9, 4), fine = fbm(X * 13, Y * 13, Z * 9, 3), sand = fbm(X * 42, Y * 42, Z * 34, 2);
      let bel = smooth(0.46, 0.66, lum + (mid - 0.5) * 0.2 + (fine - 0.5) * 0.1); // the great white's counter-shading, with a torn edge
      const back = smooth(-0.02, 0.1, y - axis(t)); const dark = [0.185, 0.203, 0.212], warm = [0.285, 0.268, 0.232], pale = [0.62, 0.6, 0.55], dirty = [0.5, 0.48, 0.42];
      const wm = clamp((big - 0.36) * 1.9); c = [0, 1, 2].map((q) => mix(mix(dark[q], warm[q], wm), mix(dirty[q], pale[q], clamp(mid * 1.5 - 0.1)), bel));
      let k = mix(0.62, 1.36, mid) * mix(0.86, 1.14, fine) * mix(0.93, 1.07, sand) * mix(1, 0.74, back * (1 - bel)); k *= mix(1, clamp(lum / 0.36, 0.35, 1.2), 0.65 * (1 - bel)); // keeps gill slits and creases
      if (bel > 0.5) k *= clamp(lum / 0.78, 0.3, 1.05);
      const blot = smooth(0.6, 0.68, fbm(X * 1.5 + 20, Y * 1.9, Z * 1.3, 3)) * (1 - bel); k *= 1 - blot * 0.36;
      const alg = smooth(0.52, 0.72, fbm(X * 0.9, Y * 1.2 + 40, Z * 0.8, 4)) * back * 0.4; c = [c[0] * mix(1, 0.86, alg), c[1] * mix(1, 1.05, alg), c[2] * mix(1, 0.72, alg)];
      let hh = (fine - 0.5) * 0.012 + (mid - 0.5) * 0.03 + (sand - 0.5) * 0.004; let pal = 0, red = 0;
      const s = t * L, v = (y - axis(t)) * L * 1.33; // metres on the flank
      for (const [sd, s0, h0, a, l, w, bend] of SC) {
        if (sd !== side[i]) continue; const dx = s - s0, dy = v - h0; if (dx * dx + dy * dy > (l * 0.6 + 0.3) ** 2) continue; const ca = Math.cos(a), sa = Math.sin(a); const p = (dx * ca + dy * sa) / (l / 2); if (Math.abs(p) > 1.05) continue; const jag = (fbm(s * 7, v * 7, a * 9, 3) - 0.5) * 0.1; const d = Math.abs(-dx * sa + dy * ca - bend * (p * p - 0.4) * l * 0.5 + jag * Math.min(1, w * 14)), ww = w * Math.sqrt(Math.max(0, 1 - p * p)) + 1e-4;
        const core = smooth(ww, ww * 0.35, d), lip = smooth(ww * 2.6, ww, d) * (1 - core) * smooth(1.05, 0.8, Math.abs(p)); pal = Math.max(pal, core * (w > 0.03 ? 0.82 : 0.42) * mix(0.55, 1.1, fine)); red = Math.max(red, w > 0.04 ? smooth(ww * 0.5, 0, d) : 0); hh += -core * Math.min(0.05, w * 0.6) + lip * Math.min(0.022, w * 0.25);
      }
      for (const [sd, s0, h0, rr] of RG) { if (sd !== side[i]) continue; const d = Math.hypot(s - s0, v - h0); if (d > rr * 1.4) continue; const q = smooth(rr * 0.24, 0, Math.abs(d - rr)); pal = Math.max(pal, q * 0.26); hh -= q * 0.006; }
      const scar = [0.56, 0.53, 0.5]; c = c.map((q, j) => mix(q * k, scar[j] * mix(0.78, 1.1, mid) * mix(1, [0.8, 0.52, 0.5][j], red * 0.6), pal)); h[i] = hh; orm[i * 4 + 1] = clamp(0.44 + (fine - 0.5) * 0.22 + pal * 0.12 - bel * 0.03, 0.2, 0.9) * 255;
    }
    for (let q = 0; q < 3; q++) col[i * 4 + q] = clamp(c[q]) * 255;
  }
  // the height field on top of the source normals (glTF: +Y is up in the image)
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    const i = y * W + x; if (kind[i] !== ISLE.skin) continue; const d = (j, k) => (kind[j] === 0 && kind[k] === 0 ? h[k] - h[j] : 0), m = 2 * Math.max(px[i], 1e-3); const dx = clamp(d(i - 1, i + 1) / m, -1.1, 1.1), dy = clamp(d(i - W, i + W) / m, -1.1, 1.1);
    let a = nrm[i * 4] / 127.5 - 1, b = nrm[i * 4 + 1] / 127.5 - 1; const c = Math.max(0.2, nrm[i * 4 + 2] / 127.5 - 1); a = a / c - dx; b = b / c + dy; const l = Math.hypot(a, b, 1); nrm[i * 4] = (a / l * 0.5 + 0.5) * 255; nrm[i * 4 + 1] = (b / l * 0.5 + 0.5) * 255; nrm[i * 4 + 2] = (1 / l * 0.5 + 0.5) * 255;
  }
  const mask = Uint8Array.from(kind, (k) => +(k !== 9)); delete g.X.SRC; delete g.X.KIND; return { covered: covered / n, mask };
}
