// The logotype: every character is written here as brush strokes (centre line + pressure) and turned into outlines.
//   node scripts/logo.mjs            writes src/ui/logo.js
//   node scripts/logo.mjs --png f    also renders a preview
import { writeFileSync } from 'node:fs';
let seed = 5; const R = () => (seed = (seed * 16807) % 2147483647) / 2147483647, mix = (a, b, k) => a + (b - a) * k;
// One stroke: [kind, x y, x y, …] in a 100-unit square, y down. The kind sets how the brush is pressed along the way.
const PRESS = { // [share of the length, pressure]
  h: [[0, 0.95], [0.10, 0.80], [0.5, 0.64], [0.85, 0.80], [1, 1.02]], // level: light in the middle, set down at the end
  s: [[0, 1.12], [0.12, 1.0], [0.6, 0.98], [1, 0.92]], // upright
  n: [[0, 1.12], [0.12, 1.0], [0.7, 0.84], [1, 0.10]], // upright that lifts into a point
  p: [[0, 1.16], [0.15, 1.02], [0.6, 0.74], [1, 0.06]], // falls to the left and lifts off
  a: [[0, 0.34], [0.35, 0.72], [0.80, 1.34], [0.92, 1.02], [1, 0.10]], // falls to the right, pressed near the end
  d: [[0, 0.30], [0.55, 1.22], [0.85, 1.12], [1, 0.62]], // dot
  t: [[0, 1.12], [0.3, 0.86], [1, 0.08]], // flicked up
  g: [[0, 1.08], [0.10, 0.94], [0.55, 0.92], [0.82, 1.06], [0.90, 0.92], [1, 0.05]], // ends in a hook
  z: [[0, 0.95], [0.25, 0.66], [0.44, 1.02], [0.56, 0.96], [1, 0.90]], // turns a corner
  y: [[0, 0.95], [0.28, 0.66], [0.46, 1.08], [0.70, 0.78], [1, 0.08]], // turns and falls to the left
  w: [[0, 0.35], [0.10, 0.92], [0.30, 0.70], [0.55, 1.02], [0.80, 0.62], [1, 0.04]], // the swell under the fish
};
const G = {
  老: ['h 30 22 48 19 67 18', 's 48 6 47 22 47 37', 'h 9 42 46 38 91 35', 'p 80 11 58 40 38 56 10 71', 'p 71 51 56 59 42 64', 'g 38 50 37 68 38 81 49 88 70 88 84 85 86 80 85 67'],
  公: ['p 41 14 34 32 11 53', 'a 57 11 68 31 94 50', 'z 51 44 43 60 25 83 48 81 76 76', 'd 63 60 73 72 81 88'],
  '，': ['p 18 74 27 82 25 92 12 106'],
  我: ['p 45 7 33 16 14 23', 'h 5 45 48 39 95 37', 'g 31 19 33 52 32 84 30 90 27 89 17 81', 't 7 73 30 65 51 55', 'g 55 4 59 38 71 70 86 90 93 93 94 88 93 73', 'p 87 51 73 71 44 92', 'd 70 13 79 19 85 28'],
  想: ['h 7 21 27 18 47 17', 's 28 4 28 30 27 57', 'p 27 22 20 36 5 49', 'd 31 27 39 33 45 41', 's 56 10 57 32 57 57', 'z 56 11 72 8 87 7 87 30 86 57', 'h 59 24 70 22 84 22', 'h 59 38 70 36 84 36', 'h 58 53 70 52 85 51', 'd 18 66 14 76 7 86', 'g 31 67 34 82 46 91 68 91 77 89 79 86 77 74', 'd 48 61 55 67 59 76', 'd 82 61 91 68 97 78'],
  吃: ['s 9 32 12 50 14 69', 'z 9 33 24 30 38 28 37 46 34 65', 'h 14 63 24 61 35 60', 'p 58 5 51 20 38 37', 'h 51 23 72 20 95 19', 'g 48 43 66 40 82 39 72 50 52 69 46 82 54 90 76 91 92 88 95 85 94 69'],
  鱼: ['p 45 2 35 18 11 36', 'y 39 15 54 12 68 11 62 21 52 31', 's 20 37 23 55 27 74', 'z 20 38 52 33 82 31 81 50 77 72', 'h 28 54 52 51 75 50', 's 51 36 51 53 51 70', 'h 28 72 52 70 76 69', 'w 0 93 12 86 26 91 46 95 66 86 86 82 114 95'],
  了: ['y 17 20 48 15 79 13 70 27 53 41', 'g 52 39 57 62 54 86 50 95 45 94 30 82'],
};
/** Points along a smooth curve through the given ones, evenly spaced. Corners of turning strokes stay fairly tight. */
function line(p) { const P = [[2 * p[0][0] - p[1][0], 2 * p[0][1] - p[1][1]], ...p, [2 * p.at(-1)[0] - p.at(-2)[0], 2 * p.at(-1)[1] - p.at(-2)[1]]], o = []; for (let i = 1; i < P.length - 2; i++) for (let k = 0; k < 40; k++) { const t = k / 40, [a, b, c, d] = [P[i - 1], P[i], P[i + 1], P[i + 2]], T = [0, 1].map((j) => { const q = 0.42, m0 = (c[j] - a[j]) * q, m1 = (d[j] - b[j]) * q, l = Math.hypot(c[0] - b[0], c[1] - b[1]), l0 = Math.hypot(b[0] - a[0], b[1] - a[1]), l1 = Math.hypot(d[0] - c[0], d[1] - c[1]), s0 = Math.min(1, 2 * l / (l + l0)), s1 = Math.min(1, 2 * l / (l + l1)); return (2 * t ** 3 - 3 * t * t + 1) * b[j] + (t ** 3 - 2 * t * t + t) * m0 * s0 + (3 * t * t - 2 * t ** 3) * c[j] + (t ** 3 - t * t) * m1 * s1; }); o.push(T); } o.push(p.at(-1)); let L = 0; const D = o.map((q, i) => (L += i ? Math.hypot(q[0] - o[i - 1][0], q[1] - o[i - 1][1]) : 0)); const n = Math.max(8, Math.round(L / 3)), r = []; let j = 0; for (let i = 0; i <= n; i++) { const s = L * i / n; while (j < D.length - 2 && D[j + 1] < s) j++; const k = (s - D[j]) / Math.max(1e-6, D[j + 1] - D[j]); r.push([mix(o[j][0], o[j + 1][0], k), mix(o[j][1], o[j + 1][1], k)]); } return { r, L }; }
const press = (T, u) => { let i = 1; while (i < T.length - 1 && T[i][0] < u) i++; const [a, b] = [T[i - 1], T[i]], k = Math.min(1, Math.max(0, (u - a[0]) / (b[0] - a[0]))); return mix(a[1], b[1], k * k * (3 - 2 * k)); };
const area = (p) => p.reduce((a, q, i) => { const r = p[(i + 1) % p.length]; return a + q[0] * r[1] - r[0] * q[1]; }, 0);
const f = (v) => +v.toFixed(1);
/** Closed smooth path through points (quadratics between midpoints). */
const path = (p) => { const m = (i) => [(p[i][0] + p[(i + 1) % p.length][0]) / 2, (p[i][1] + p[(i + 1) % p.length][1]) / 2], s = m(p.length - 1); return `M${f(s[0])} ${f(s[1])}` + p.map((q, i) => { const e = m(i); return `Q${f(q[0])} ${f(q[1])} ${f(e[0])} ${f(e[1])}`; }).join('') + 'Z'; };
function stroke(def, W, tr) {
  const [k, ...n] = def.split(' '), P = []; for (let i = 0; i < n.length; i += 2) P.push([+n[i], +n[i + 1]]); const { r, L } = line(P), T = PRESS[k], N = r.length, l = [], q = [], ph = R() * 9, dry = 'hswzp'.includes(k) && L > 40; let c = [];
  const at = r.map((p, i) => { const a = r[Math.max(0, i - 1)], b = r[Math.min(N - 1, i + 1)], x = b[0] - a[0], y = b[1] - a[1], d = Math.hypot(x, y) || 1; const nib = 0.86 + 0.16 * Math.abs(Math.sin(Math.atan2(y, x) + 0.6)); return { p, n: [-y / d, x / d], t: [x / d, y / d], w: W * press(T, i / (N - 1)) * nib / 2 }; });
  at.forEach(({ p, n: v, w }, i) => { const e = w * 0.035, j = e * (Math.sin(i * 0.8 + ph) + Math.sin(i * 1.9 + ph * 3) * 0.6), h = e * (Math.sin(i * 0.7 + ph * 2) + (R() - 0.5)); l.push([p[0] + v[0] * (w + j), p[1] + v[1] * (w + j)]); q.push([p[0] - v[0] * (w + h), p[1] - v[1] * (w + h)]); });
  // ends: the brush is put down and lifted at a slant, so caps are blunt and tilted, not round
  const cap = (e, s) => { const { p, t, n: v, w } = e, o = []; if (w < 1.2) return [[p[0] + s * t[0] * w, p[1] + s * t[1] * w]]; for (let i = 1; i < 5; i++) { const a = i / 5 * Math.PI, y = Math.cos(a), x = Math.sin(a) ** 0.7 * (0.62 + 0.30 * y * s); o.push([p[0] + (v[0] * y + t[0] * s * x) * w, p[1] + (v[1] * y + t[1] * s * x) * w]); } return o; };
  const tail = cap(at[N - 1], 1), head = cap(at[0], -1).reverse(); c = [...l, ...tail, ...q.reverse(), ...head]; const out = [c]; if (area(c) < 0) c.reverse();
  // flying white: a fast stroke runs out of ink in thin slits along its later half
  if (dry) for (let z = 0; z < 3; z++) { const i0 = Math.floor(N * (0.46 + R() * 0.2)), m = Math.floor(N * (0.14 + R() * 0.2)), off = (R() - 0.5) * 1.1, a = [], b = []; for (let i = i0; i < Math.min(N - 2, i0 + m); i++) { const u = (i - i0) / m, e = at[i], g = Math.sin(u * Math.PI) * W * (0.022 + 0.02 * R()), o = e.w * off; a.push([e.p[0] + e.n[0] * (o + g), e.p[1] + e.n[1] * (o + g)]); b.push([e.p[0] + e.n[0] * (o - g), e.p[1] + e.n[1] * (o - g)]); } if (a.length < 3) continue; const s = [...a, ...b.reverse()]; if (area(s) > 0) s.reverse(); out.push(s); }
  return out.map((p) => path(p.map(tr))).join('');
}
/** text laid out: [char, x, y, size, tilt] */
const word = (l, W) => l.map(([ch, x, y, s, a = 0]) => { const c = Math.cos(a), n = Math.sin(a), k = s / 100, tr = ([u, v]) => { u -= 50; v -= 50; return [x + (u * c - v * n + 50) * k, y + (u * n + v * c + 50) * k]; }; return G[ch].map((d) => stroke(d, W * (d[0] === 'd' ? 1.02 : 1), tr)).join(''); }).join('');
const a = word([['老', 6, 4, 78, -0.03], ['公', 84, 8, 76, 0.02], ['，', 162, 2, 74]], 11.2) + word([['我', 0, 92, 130, -0.02], ['想', 132, 98, 120, 0.01], ['吃', 256, 96, 122, 0]], 10.2) + word([['了', 520, 98, 120, 0.02]], 10.8), b = word([['鱼', 383, 76, 150, 0]], 10.4);
writeFileSync(new URL('../src/ui/logo.js', import.meta.url), `// Written by scripts/logo.mjs: 「老公，我想吃鱼了」 in our own brush strokes. ink = the words, fish = the one that matters.\nexport const LOGO = { box: [-4, 0, 660, 236], ink: '${a}', fish: '${b}' };\n`);
console.log('ink', a.length, 'fish', b.length);
const i = process.argv.indexOf('--png'); if (i > 0) { const { default: sharp } = await import('sharp'); await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="-4 0 660 236" width="1320" height="472"><rect x="-4" width="660" height="236" fill="#27424c"/><path fill="#f4ede1" d="${a}"/><path fill="#ee7d42" d="${b}"/></svg>`)).png().toFile(process.argv[i + 1]); }
