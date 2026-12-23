// Seabed heightfield: pure maths, shared by the mesh, placement, collision and AI.
export const R_WORLD = 230;
export function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const P = new Uint8Array(512); { const r = rng(1337); const a = [...Array(256).keys()]; for (let i = 255; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } for (let i = 0; i < 512; i++) P[i] = a[i & 255]; }
export function noise(x, y) { const X = Math.floor(x), Y = Math.floor(y), fx = x - X, fy = y - Y, u = fx * fx * fx * (fx * (fx * 6 - 15) + 10), v = fy * fy * fy * (fy * (fy * 6 - 15) + 10); const g = (i, j, a, b) => { const h = P[P[(X + i) & 255] + ((Y + j) & 255)] * 0.0245437; return Math.cos(h) * a + Math.sin(h) * b; }; const a = g(0, 0, fx, fy), b = g(1, 0, fx - 1, fy), c = g(0, 1, fx, fy - 1), d = g(1, 1, fx - 1, fy - 1); return (a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v) * 1.5; }
export function fbm(x, y, o = 4) { let s = 0, a = 0.5; for (let i = 0; i < o; i++) { s += noise(x, y) * a; const t = x * 1.6 - y * 1.2; y = x * 1.2 + y * 1.6 + 7.3; x = t; a *= 0.5; } return s; }
const sm = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
const ridge = (x, y) => 1 - Math.abs(noise(x, y)) * 1.5;

export const PLACES = { wreck: [-26, -128], heli: [58, -150], meg: [165, 30], tuna: [30, 150], reef: [40, -10] };
/** Where the boat anchors on each day. */
export const ANCHOR = { 1: [0, 0], 2: [46, 10], 3: [-2, -98], 4: [-46, -104], 5: [34, 92], 6: [74, 18] };

/** 0..1 how "reefy" (hard bottom, coral mounds) a spot is; sand channels run between spurs. */
export function reefMask(x, z) { const n = fbm(x * 0.022 + 3, z * 0.022 - 5, 3); const spur = Math.sin(z * 0.11 + n * 5 + Math.sin(x * 0.03) * 1.4); const east = sm(8, 40, x + n * 20) * (1 - sm(96, 120, x)); const band = sm(-90, -55, z) * (1 - sm(70, 105, z)); const west = sm(0.05, 0.4, n) * 0.8 * band; return Math.max(0, Math.min(1, east * band * sm(-0.55, 0.45, spur + n) + west)); }

export function height(x, z) {
  const n1 = fbm(x * 0.012, z * 0.012, 4), n2 = fbm(x * 0.05 + 9, z * 0.05, 3), n3 = fbm(x * 0.21, z * 0.21 + 4, 3);
  let h = -12.5 + n1 * 5 + n2 * 1.3;
  h -= sm(-42, -112, z) * 20 + sm(-120, -230, z) * 14; // north: slope to the wreck basin
  h -= sm(66, 150, z + n1 * 14) * 46; // south: falls away into the blue
  const m = reefMask(x, z); h += m * (1.6 + 2.6 * Math.max(0, n2 + 0.35) + ridge(x * 0.09, z * 0.09) * 1.6 + n3 * 0.9);
  const edge = 92 + n1 * 16 + Math.sin(z * 0.045) * 7 + n2 * 5; const w = x - edge; // east: the wall
  if (w > -14) { const drop = sm(-3, 26 + n2 * 10, w) * 58 + sm(20, 75, w) * 27; h += sm(-14, -1, w) * (1 - sm(-1, 4, w)) * 1.8 - drop; const face = sm(0, 6, w) * (1 - sm(26, 40, w)); h += face * (ridge(z * 0.11, h * 0.06) * 5 - 2 + n3 * 3); }
  h += sm(R_WORLD - 40, R_WORLD + 30, -x) * 7; // west rises a little
  const [wx, wz] = PLACES.wreck; const dw = Math.hypot(x - wx, z - wz); h = h + (-33 - h) * (1 - sm(16, 38, dw)) * 0.9; // flat bed under the wreck
  const [mx, mz] = PLACES.meg; const dm = Math.hypot(x - mx, z - mz); h = h + (-93 + n2 * 3 - h) * (1 - sm(28, 62, dm)) * 0.92;
  const sand = 1 - m; h += sand * (Math.sin(x * 1.1 + n2 * 9 + z * 0.35) * 0.05 + n3 * 0.12);
  return Math.min(h, -4.5);
}
export function normal(x, z, out = [0, 1, 0], e = 0.6) { const dx = height(x + e, z) - height(x - e, z), dz = height(x, z + e) - height(x, z - e); const l = Math.hypot(dx, 2 * e, dz); out[0] = -dx / l; out[1] = 2 * e / l; out[2] = -dz / l; return out; }
