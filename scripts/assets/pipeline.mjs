// Asset pipeline library: raw scan / game model -> one-draw-call GLB.
//   flatten (optionally posing the skin) -> weld -> orient -> simplify to LODs ->
//   bake the high-poly normals into the low-poly's own UVs -> atlas -> webp + meshopt.
import { NodeIO, Document } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { metalRough, quantize, reorder } from '@gltf-transform/functions';
import { MeshoptSimplifier, MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer';
import sharp from 'sharp';
import * as watlas from 'watlas';
import { MeshBVH } from 'three-mesh-bvh';
import { BufferGeometry, BufferAttribute, Ray, Vector3, DoubleSide } from 'three';

await Promise.all([watlas.Initialize?.() ?? watlas.default?.(), MeshoptSimplifier.ready, MeshoptEncoder.ready, MeshoptDecoder.ready]);
export const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });

// ---------- small maths (column-major 4x4) ----------
const mul = (a, b) => { const o = new Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3]; return o; };
const compose = (t, q, s) => { const [x, y, z, w] = q; const m = [1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w), 0, 2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w), 0, 2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y), 0, t[0], t[1], t[2], 1]; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) m[i * 4 + j] *= s[i]; return m; };

/** World matrices of every node, with the animation `clip` applied at `time` to nodes passing `only`. */
function worldMatrices(doc, { clip = null, time = 0, only = () => true } = {}) {
  const pose = new Map();
  const anim = clip == null ? null : doc.getRoot().listAnimations()[clip];
  for (const ch of anim?.listChannels() ?? []) {
    const n = ch.getTargetNode();
    const path = ch.getTargetPath();
    if (!n || path === 'weights' || !only(n.getName())) continue;
    const inp = ch.getSampler().getInput(); const out = ch.getSampler().getOutput();
    let i = 0; const c = inp.getCount(); while (i < c - 1 && inp.getScalar(i + 1) < time) i++;
    const cubic = ch.getSampler().getInterpolation() === 'CUBICSPLINE';
    const e = out.getElement(cubic ? i * 3 + 1 : i, []);
    (pose.get(n) ?? pose.set(n, {}).get(n))[path] = e;
  }
  const W = new Map();
  const visit = (n, p) => { const o = pose.get(n) ?? {}; const m = mul(p, compose(o.translation ?? n.getTranslation(), o.rotation ?? n.getRotation(), o.scale ?? n.getScale())); W.set(n, m); for (const c of n.listChildren()) visit(c, m); };
  const I = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  for (const n of (doc.getRoot().getDefaultScene() ?? doc.getRoot().listScenes()[0]).listChildren()) visit(n, I);
  return W;
}

/** Flattens the scene into big arrays; `pose` options as worldMatrices. Deterministic vertex order. */
export function flatten(doc, { skip = () => false, pose } = {}) {
  const W = worldMatrices(doc, pose);
  const P = [], N = [], U = [], M = [], I = []; const mats = []; let base = 0;
  for (const [node, wm] of W) {
    const mesh = node.getMesh(); if (!mesh) continue;
    const skin = node.getSkin();
    let jm = null;
    if (skin) { const ib = skin.getInverseBindMatrices(); jm = skin.listJoints().map((j, i) => mul(W.get(j) ?? wm, ib ? ib.getElement(i, []) : [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1])); }
    for (const pr of mesh.listPrimitives()) {
      const mat = pr.getMaterial();
      if (skip(pr, mat, mesh, node)) continue;
      let mi = mats.indexOf(mat); if (mi < 0) mi = mats.push(mat) - 1;
      const pa = pr.getAttribute('POSITION'), na = pr.getAttribute('NORMAL'), ua = pr.getAttribute('TEXCOORD_0'), ja = skin && pr.getAttribute('JOINTS_0'), wa = skin && pr.getAttribute('WEIGHTS_0');
      const n = pa.getCount(); const p = [], q = [0, 0, 1], u = [0, 0], j = [], w = [];
      for (let i = 0; i < n; i++) {
        pa.getElement(i, p); na?.getElement(i, q); ua?.getElement(i, u);
        let m = wm;
        if (ja) { ja.getElement(i, j); wa.getElement(i, w); m = new Array(16).fill(0); const s = w[0] + w[1] + w[2] + w[3] || 1; for (let k = 0; k < 4; k++) if (w[k]) for (let e = 0; e < 16; e++) m[e] += jm[j[k]][e] * w[k] / s; }
        P.push(m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12], m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13], m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14]);
        const nx = m[0] * q[0] + m[4] * q[1] + m[8] * q[2], ny = m[1] * q[0] + m[5] * q[1] + m[9] * q[2], nz = m[2] * q[0] + m[6] * q[1] + m[10] * q[2], l = Math.hypot(nx, ny, nz) || 1;
        N.push(nx / l, ny / l, nz / l); U.push(u[0], u[1]); M.push(mi);
      }
      const ix = pr.getIndices(); if (ix) { const a = ix.getArray(); for (let i = 0; i < a.length; i++) I.push(base + a[i]); } else for (let i = 0; i < n; i++) I.push(base + i);
      base += n;
    }
  }
  return { P: Float32Array.from(P), N: Float32Array.from(N), U: Float32Array.from(U), M: Uint16Array.from(M), I: Uint32Array.from(I), mats };
}

/** Merges vertices equal in position + uv + material (normals averaged). Extra per-vertex vec3 arrays in g.X follow. */
function weld(g) {
  const n = g.P.length / 3; let lo = Infinity, hi = -Infinity; for (const v of g.P) { if (v < lo) lo = v; if (v > hi) hi = v; }
  const k = 2e5 / (hi - lo || 1); const map = new Map(); const re = new Uint32Array(n); const keep = [];
  for (let i = 0; i < n; i++) { const key = `${Math.round(g.P[i * 3] * k)},${Math.round(g.P[i * 3 + 1] * k)},${Math.round(g.P[i * 3 + 2] * k)},${Math.round(g.U[i * 2] * 16384)},${Math.round(g.U[i * 2 + 1] * 16384)},${g.M[i]}`; let j = map.get(key); if (j === undefined) { j = keep.length; keep.push(i); map.set(key, j); } re[i] = j; }
  const m = keep.length; const o = { ...g, P: new Float32Array(m * 3), N: new Float32Array(m * 3), U: new Float32Array(m * 2), M: new Uint16Array(m), X: {} };
  for (const x of Object.keys(g.X ?? {})) o.X[x] = new Float32Array(m * 3);
  for (let j = 0; j < m; j++) { const i = keep[j]; for (let c = 0; c < 3; c++) { o.P[j * 3 + c] = g.P[i * 3 + c]; for (const x in o.X) o.X[x][j * 3 + c] = g.X[x][i * 3 + c]; } o.U[j * 2] = g.U[i * 2]; o.U[j * 2 + 1] = g.U[i * 2 + 1]; o.M[j] = g.M[i]; }
  for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) o.N[re[i] * 3 + c] += g.N[i * 3 + c];
  for (let j = 0; j < m; j++) { const l = Math.hypot(o.N[j * 3], o.N[j * 3 + 1], o.N[j * 3 + 2]) || 1; for (let c = 0; c < 3; c++) o.N[j * 3 + c] /= l; }
  const I = []; for (let t = 0; t < g.I.length; t += 3) { const a = re[g.I[t]], b = re[g.I[t + 1]], c = re[g.I[t + 2]]; if (a !== b && b !== c && a !== c) I.push(a, b, c); }
  o.I = Uint32Array.from(I); return o;
}

/** Drops connected components (by position) smaller than `frac` of the largest one's triangle count. */
function dropCrumbs(g, frac) {
  const n = g.P.length / 3; const par = new Uint32Array(n).map((_, i) => i); const f = (x) => { while (par[x] !== x) { par[x] = par[par[x]]; x = par[x]; } return x; };
  const pos = new Map(); for (let i = 0; i < n; i++) { const k = `${g.P[i * 3].toFixed(5)},${g.P[i * 3 + 1].toFixed(5)},${g.P[i * 3 + 2].toFixed(5)}`; const j = pos.get(k); if (j === undefined) pos.set(k, i); else par[f(i)] = f(j); }
  for (let t = 0; t < g.I.length; t += 3) { par[f(g.I[t])] = f(g.I[t + 1]); par[f(g.I[t + 1])] = f(g.I[t + 2]); }
  const cnt = new Map(); for (let t = 0; t < g.I.length; t += 3) { const r = f(g.I[t]); cnt.set(r, (cnt.get(r) ?? 0) + 1); }
  let mx = 0; for (const c of cnt.values()) mx = Math.max(mx, c); const I = [];
  for (let t = 0; t < g.I.length; t += 3) if (cnt.get(f(g.I[t])) >= mx * frac) I.push(g.I[t], g.I[t + 1], g.I[t + 2]);
  return { ...g, I: Uint32Array.from(I) };
}

const applyBasis = (g, B, off = [0, 0, 0], s = 1) => { // rows of B are the new axes
  const f = (A, o, k) => { for (let i = 0; i < A.length; i += 3) { const x = A[i] - o[0], y = A[i + 1] - o[1], z = A[i + 2] - o[2]; for (let r = 0; r < 3; r++) A[i + r] = (B[r][0] * x + B[r][1] * y + B[r][2] * z) * k; } };
  f(g.P, off, s); f(g.N, [0, 0, 0], 1); for (const x in g.X ?? {}) f(g.X[x], [0, 0, 0], s);
};

const bounds = (g) => { const a = [1e9, 1e9, 1e9], b = [-1e9, -1e9, -1e9]; for (const i of g.I) for (let c = 0; c < 3; c++) { const v = g.P[i * 3 + c]; if (v < a[c]) a[c] = v; if (v > b[c]) b[c] = v; } return [a, b]; };

/** PCA frame: length -> z, height -> y, thickness -> x, right-handed. */
function pca(g) {
  const c = [0, 0, 0]; let n = 0; const st = Math.max(1, (g.I.length / 60000) | 0); for (let i = 0; i < g.I.length; i += st) { for (let k = 0; k < 3; k++) c[k] += g.P[g.I[i] * 3 + k]; n++; } for (let k = 0; k < 3; k++) c[k] /= n;
  const A = [[0, 0, 0], [0, 0, 0], [0, 0, 0]]; for (let i = 0; i < g.I.length; i += st) { const d = [0, 1, 2].map((k) => g.P[g.I[i] * 3 + k] - c[k]); for (let r = 0; r < 3; r++) for (let s = 0; s < 3; s++) A[r][s] += d[r] * d[s]; }
  const V = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  for (let it = 0; it < 60; it++) for (const [p, q] of [[0, 1], [0, 2], [1, 2]]) { if (Math.abs(A[p][q]) < 1e-12) continue; const th = 0.5 * Math.atan2(2 * A[p][q], A[q][q] - A[p][p]), co = Math.cos(th), si = Math.sin(th); for (let k = 0; k < 3; k++) { const a = A[k][p], b = A[k][q]; A[k][p] = co * a - si * b; A[k][q] = si * a + co * b; } for (let k = 0; k < 3; k++) { const a = A[p][k], b = A[q][k]; A[p][k] = co * a - si * b; A[q][k] = si * a + co * b; } for (let k = 0; k < 3; k++) { const a = V[k][p], b = V[k][q]; V[k][p] = co * a - si * b; V[k][q] = si * a + co * b; } }
  const ord = [0, 1, 2].sort((a, b) => A[b][b] - A[a][a]); const col = (k) => [V[0][k], V[1][k], V[2][k]];
  const z = col(ord[0]), y = col(ord[1]); return { c, z, y };
}
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

async function rawTile(tex, factor, size, linear) {
  const f = factor ?? [1, 1, 1, 1]; const enc = (v) => (linear ? v : v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
  if (!tex) { const b = Buffer.alloc(size * size * 4); for (let i = 0; i < size * size; i++) { for (let c = 0; c < 3; c++) b[i * 4 + c] = Math.round(enc(f[c]) * 255); b[i * 4 + 3] = 255; } return b; }
  const b = await sharp(Buffer.from(tex.getImage())).resize(size, size, { fit: 'fill' }).ensureAlpha().raw().toBuffer();
  if (f[0] < 0.999 || f[1] < 0.999 || f[2] < 0.999) for (let i = 0; i < b.length; i += 4) for (let c = 0; c < 3; c++) b[i + c] = Math.min(255, b[i + c] * enc(f[c]));
  return b;
}

function rasterUV(ax, ay, bx, by, cx, cy, W, H, fn) {
  const d = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay); if (Math.abs(d) < 1e-9) return;
  const x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx) - 0.5)), x1 = Math.min(W - 1, Math.ceil(Math.max(ax, bx, cx) + 0.5)), y0 = Math.max(0, Math.floor(Math.min(ay, by, cy) - 0.5)), y1 = Math.min(H - 1, Math.ceil(Math.max(ay, by, cy) + 0.5));
  if (x1 - x0 > W / 2 || y1 - y0 > H / 2) return;
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const px = x + 0.5, py = y + 0.5; const v = ((px - ax) * (cy - ay) - (cx - ax) * (py - ay)) / d, w = ((bx - ax) * (py - ay) - (px - ax) * (by - ay)) / d, u = 1 - v - w; const e = -0.02; if (u >= e && v >= e && w >= e) fn(x, y, u, v, w); }
}
const dilate = (buf, mask, W, H, it) => { for (let k = 0; k < it; k++) { const src = Uint8Array.from(mask); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x; if (src[i]) continue; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= W || Y >= H) continue; const j = Y * W + X; if (src[j]) { for (let c = 0; c < 4; c++) buf[i * 4 + c] = buf[j * 4 + c]; mask[i] = 1; break; } } } } };

/**
 * Photogrammetry UVs are confetti (a chart per few triangles), so simplifying them tears the surface.
 * Rebuild instead: weld by position only, simplify, unwrap afresh, then project colour + normal from the scan.
 */
function rebuild(hi, col, AW, AH, opts) {
  const n = hi.P.length / 3; const [mn, mxb] = bounds(hi); const diag = Math.hypot(mxb[0] - mn[0], mxb[1] - mn[1], mxb[2] - mn[2]);
  const k = 40000 / diag, map = new Map(), re = new Uint32Array(n), P = [], N = [];
  for (let i = 0; i < n; i++) { const key = Math.round((hi.P[i * 3] - mn[0]) * k) + Math.round((hi.P[i * 3 + 1] - mn[1]) * k) * 65536 + Math.round((hi.P[i * 3 + 2] - mn[2]) * k) * 4294967296; let j = map.get(key); if (j === undefined) { j = P.length / 3; map.set(key, j); P.push(hi.P[i * 3], hi.P[i * 3 + 1], hi.P[i * 3 + 2]); N.push(0, 0, 0); } re[i] = j; for (let c = 0; c < 3; c++) N[j * 3 + c] += hi.N[i * 3 + c]; }
  const I = []; for (let t = 0; t < hi.I.length; t += 3) { const a = re[hi.I[t]], b = re[hi.I[t + 1]], c = re[hi.I[t + 2]]; if (a !== b && b !== c && a !== c) I.push(a, b, c); }
  const PF = Float32Array.from(P), NF = Float32Array.from(N); for (let i = 0; i < NF.length; i += 3) { const l = Math.hypot(NF[i], NF[i + 1], NF[i + 2]) || 1; NF[i] /= l; NF[i + 1] /= l; NF[i + 2] /= l; }
  let L = MeshoptSimplifier.simplify(Uint32Array.from(I), PF, 3, opts.lods[0] * 3, 1, [])[0]; if (L.length / 3 > opts.lods[0] * 1.3) L = MeshoptSimplifier.simplify(L, PF, 3, opts.lods[0] * 3, 1, ['Permissive'])[0];
  { const r2 = new Map(); const p = [], q = []; L = L.map((v) => { let j = r2.get(v); if (j === undefined) { j = r2.size; r2.set(v, j); for (let c = 0; c < 3; c++) { p.push(PF[v * 3 + c]); q.push(NF[v * 3 + c]); } } return j; }); P.length = 0; var LP = Float32Array.from(p), LN = Float32Array.from(q); }
  const S = opts.bakeSize ?? 1024; const at = new watlas.Atlas(); at.addMesh({ vertexPositionData: LP, vertexCount: LP.length / 3, vertexPositionStride: 12, vertexNormalData: LN, vertexNormalStride: 12, indexData: L, indexCount: L.length }); at.generate({ maxCost: opts.chartCost ?? 4, normalDeviationWeight: 1.2 }, { resolution: S, padding: 4, bilinear: true, blockAlign: false });
  const m = at.getMesh(0), vc = m.vertexCount, ix = new Uint32Array(m.indexCount); m.getIndexArray(ix); const oP = new Float32Array(vc * 3), oN = new Float32Array(vc * 3), oU = new Float32Array(vc * 2); const aw = at.width, ah = at.height;
  for (let i = 0; i < vc; i++) { const v = m.getVertex(i); for (let c = 0; c < 3; c++) { oP[i * 3 + c] = LP[v.xref * 3 + c]; oN[i * 3 + c] = LN[v.xref * 3 + c]; } oU[i * 2] = v.uv[0] / aw; oU[i * 2 + 1] = v.uv[1] / ah; }
  const geo = new BufferGeometry(); geo.setAttribute('position', new BufferAttribute(hi.P, 3)); geo.setIndex(new BufferAttribute(hi.I.slice(), 1)); const bvh = new MeshBVH(geo, { maxLeafSize: 6 }); const bi = geo.index.array;
  const colO = Buffer.alloc(S * S * 4), nrmO = Buffer.alloc(S * S * 4), mask = new Uint8Array(S * S); for (let i = 0; i < S * S; i++) { nrmO[i * 4] = nrmO[i * 4 + 1] = 128; nrmO[i * 4 + 2] = nrmO[i * 4 + 3] = colO[i * 4 + 3] = 255; }
  const ray = new Ray(), pt = new Vector3(), nn = new Vector3(), off = diag * (opts.cage ?? 0.02), hitT = {}; const V = (A, i) => [A[i * 3], A[i * 3 + 1], A[i * 3 + 2]]; const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const a3 = new Vector3(), b3 = new Vector3(), c3 = new Vector3(), bc = new Vector3(), e0 = new Vector3(), e1v = new Vector3(), e2v = new Vector3();
  const bary = (p, a, b, c) => { e0.subVectors(b, a); e1v.subVectors(c, a); e2v.subVectors(p, a); const d00 = e0.dot(e0), d01 = e0.dot(e1v), d11 = e1v.dot(e1v), d20 = e2v.dot(e0), d21 = e2v.dot(e1v), d = d00 * d11 - d01 * d01 || 1e-20; const v = (d11 * d20 - d01 * d21) / d, w = (d00 * d21 - d01 * d20) / d; return bc.set(1 - v - w, v, w); };
  const fetch = (u, v, o) => { const x = Math.min(AW - 1.001, Math.max(0, u * AW - 0.5)), y = Math.min(AH - 1.001, Math.max(0, v * AH - 0.5)), x0 = x | 0, y0 = y | 0, fx = x - x0, fy = y - y0; for (let c = 0; c < 3; c++) { const i = (y0 * AW + x0) * 4 + c, r = x0 + 1 < AW ? 4 : 0, d = y0 + 1 < AH ? AW * 4 : 0; o[c] = (col[i] * (1 - fx) + col[i + r] * fx) * (1 - fy) + (col[i + d] * (1 - fx) + col[i + d + r] * fx) * fy; } };
  const rgb = [0, 0, 0]; let miss = 0;
  for (let t = 0; t < ix.length; t += 3) {
    const [a, b, c] = [ix[t], ix[t + 1], ix[t + 2]]; const A = [oU[a * 2] * S, oU[a * 2 + 1] * S], B = [oU[b * 2] * S, oU[b * 2 + 1] * S], C = [oU[c * 2] * S, oU[c * 2 + 1] * S]; const e1 = sub(V(oP, b), V(oP, a)), e2 = sub(V(oP, c), V(oP, a)); const du1 = oU[b * 2] - oU[a * 2], dv1 = -(oU[b * 2 + 1] - oU[a * 2 + 1]), du2 = oU[c * 2] - oU[a * 2], dv2 = -(oU[c * 2 + 1] - oU[a * 2 + 1]); const dt = du1 * dv2 - du2 * dv1; if (Math.abs(dt) < 1e-14) continue; const r = 1 / dt; const Tn = [0, 1, 2].map((q) => (e1[q] * dv2 - e2[q] * dv1) * r), Bn = [0, 1, 2].map((q) => (e2[q] * du1 - e1[q] * du2) * r); const mx = Math.sqrt(Math.max(dot(Tn, Tn), dot(Bn, Bn))) || 1;
    rasterUV(A[0], A[1], B[0], B[1], C[0], C[1], S, S, (x, y, u, v, w) => {
      const i = y * S + x; const Nn = [0, 1, 2].map((q) => oN[a * 3 + q] * u + oN[b * 3 + q] * v + oN[c * 3 + q] * w); const nl = Math.hypot(...Nn) || 1; for (let q = 0; q < 3; q++) Nn[q] /= nl; nn.set(...Nn); pt.set(oP[a * 3] * u + oP[b * 3] * v + oP[c * 3] * w, oP[a * 3 + 1] * u + oP[b * 3 + 1] * v + oP[c * 3 + 1] * w, oP[a * 3 + 2] * u + oP[b * 3 + 2] * v + oP[c * 3 + 2] * w);
      let f = -1; ray.origin.copy(pt).addScaledVector(nn, off); ray.direction.copy(nn).negate(); let best = 1e9; for (const h of bvh.raycast(ray, DoubleSide, 0, off * 2)) { const d = Math.abs(h.distance - off); if (d < best && h.face.normal.dot(nn) > 0.1) { best = d; f = h.faceIndex; e2v.copy(h.point); } }
      if (f < 0) { miss++; const h = bvh.closestPointToPoint(pt, hitT); f = h.faceIndex; e2v.copy(h.point); } pt.copy(e2v);
      const ia = bi[f * 3], ib = bi[f * 3 + 1], ic = bi[f * 3 + 2]; a3.fromArray(hi.P, ia * 3); b3.fromArray(hi.P, ib * 3); c3.fromArray(hi.P, ic * 3); bary(pt, a3, b3, c3); const X = Math.max(0, bc.x), Y = Math.max(0, bc.y), Z = Math.max(0, bc.z);
      fetch(hi.U[ia * 2] * X + hi.U[ib * 2] * Y + hi.U[ic * 2] * Z, hi.U[ia * 2 + 1] * X + hi.U[ib * 2 + 1] * Y + hi.U[ic * 2 + 1] * Z, rgb); for (let q = 0; q < 3; q++) colO[i * 4 + q] = rgb[q];
      const H = [0, 1, 2].map((q) => hi.N[ia * 3 + q] * X + hi.N[ib * 3 + q] * Y + hi.N[ic * 3 + q] * Z); const kT = dot(Tn, Nn), kB = dot(Bn, Nn), TT = Tn.map((q, z) => (q - Nn[z] * kT) / mx), BB = Bn.map((q, z) => (q - Nn[z] * kB) / mx); const o = [dot(H, TT) / (dot(TT, TT) || 1), dot(H, BB) / (dot(BB, BB) || 1), Math.max(0.2, dot(H, Nn))]; const l = Math.hypot(...o); mask[i] = 1; for (let q = 0; q < 3; q++) nrmO[i * 4 + q] = Math.round((o[q] / l * 0.5 + 0.5) * 255);
    });
  }
  const m2 = Uint8Array.from(mask); dilate(colO, mask, S, S, 6); dilate(nrmO, m2, S, S, 6);
  const lods = [ix]; for (const tgt of opts.lods.slice(1)) { let J = MeshoptSimplifier.simplifyWithAttributes(lods[0], oP, 3, oU, 2, [0.4, 0.4], null, tgt * 3, 1, [])[0]; if (J.length / 3 > tgt * 1.5) J = MeshoptSimplifier.simplify(J, oP, 3, tgt * 3, 1, ['Permissive'])[0]; lods.push(J); }
  return { g: { P: oP, N: oN, U: oU, I: ix, M: new Uint16Array(vc) }, col: colO, nrm: nrmO, S, lods, charts: m.chartCount, miss };
}

/** Paints out real lettering on the finished atlas: the box is filled smoothly from its rim (gaps between charts are ignored) plus a little grain. */
function inpaint(col, W, H, x, y, w, h) {
  const n = (w + 2) * (h + 2), at = (i, j) => ((y - 1 + j) * W + x - 1 + i) * 4; const F = new Float32Array(n * 3), ok = new Uint8Array(n), mean = [0, 0, 0]; let m = 0;
  for (let j = 0; j < h + 2; j++) for (let i = 0; i < w + 2; i++) if (!i || !j || i > w || j > h) { const d = at(i, j), k = j * (w + 2) + i; if (col[d] + col[d + 1] + col[d + 2] < 30) continue; ok[k] = 1; m++; for (let c = 0; c < 3; c++) mean[c] += (F[k * 3 + c] = col[d + c]); }
  for (let j = 1; j <= h; j++) for (let i = 1; i <= w; i++) { const k = j * (w + 2) + i; ok[k] = 1; for (let c = 0; c < 3; c++) F[k * 3 + c] = mean[c] / m; }
  for (let t = 0; t < 1500; t++) for (let j = 1; j <= h; j++) for (let i = 1; i <= w; i++) { const k = j * (w + 2) + i; for (let c = 0; c < 3; c++) { let s = 0, q = 0; for (const e of [k - 1, k + 1, k - w - 2, k + w + 2]) if (ok[e]) { s += F[e * 3 + c]; q++; } F[k * 3 + c] = s / q; } }
  let seed = 7; for (let j = 1; j <= h; j++) for (let i = 1; i <= w; i++) { const g = ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5) * 9; for (let c = 0; c < 3; c++) col[at(i, j) + c] = Math.max(0, Math.min(255, F[(j * (w + 2) + i) * 3 + c] + g)); }
}

/**
 * opts: { lods:[tris…], tile (atlas tile px), orient:'fish'|'keep', flipZ, flipY, length|height|width (metres),
 *         crumbs, bake (default true when the mesh is dense), quality, rough, metal, skip, jaw:{clip,time,bones} , rotate:[deg x,y,z], pose, base,
 *         erase, cover (paint over real lettering, before / after the atlas is rebuilt) }
 */
export async function build(src, out, opts) {
  const doc = await io.read(src);
  if (doc.getRoot().listExtensionsUsed().some((e) => e.extensionName === 'KHR_materials_pbrSpecularGlossiness')) await doc.transform(metalRough());
  let g = flatten(doc, { skip: opts.skip, pose: opts.pose });
  if (opts.jaw) {
    const open = flatten(doc, { skip: opts.skip, pose: { ...opts.pose, clip: opts.jaw.clip, time: opts.jaw.time, only: (n) => opts.jaw.bones.test(n) } });
    const D = new Float32Array(g.P.length); for (let i = 0; i < D.length; i++) D[i] = open.P[i] - g.P[i]; g.X = { JAW: D };
  }
  g = weld(g); if (opts.crumbs !== 0) g = dropCrumbs(g, opts.crumbs ?? 0.004);
  const srcTris = g.I.length / 3;
  // textures -> atlas
  const T = opts.tile ?? 1024; const nm = g.mats.length; const small = g.mats.map((m) => !m?.getBaseColorTexture() && !m?.getNormalTexture());
  const cols = nm <= 1 ? 1 : nm <= 4 ? 2 : Math.ceil(Math.sqrt(nm)); const rows = Math.ceil(nm / cols); let AW = cols * T, AH = rows * T;
  let col = Buffer.alloc(AW * AH * 4), nrm = Buffer.alloc(AW * AH * 4); let orm = Buffer.alloc(AW * AH * 4); let hasN = false, hasMR = false;
  for (let k = 0; k < nm; k++) {
    const m = g.mats[k]; const c = await rawTile(m?.getBaseColorTexture(), m?.getBaseColorFactor(), T, false);
    const nt = m?.getNormalTexture(); if (nt) hasN = true; const n = nt ? await rawTile(nt, null, T, true) : null;
    const rt = m?.getMetallicRoughnessTexture(); if (rt) hasMR = true; const r = rt ? await rawTile(rt, null, T, true) : null; const ot = m?.getOcclusionTexture(); const o = ot ? await rawTile(ot, null, T, true) : null;
    const ox = (k % cols) * T, oy = Math.floor(k / cols) * T;
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) { const s = (y * T + x) * 4, d = ((oy + y) * AW + ox + x) * 4; for (let q = 0; q < 4; q++) { col[d + q] = c[s + q]; nrm[d + q] = n ? n[s + q] : [128, 128, 255, 255][q]; } orm[d] = o ? o[s] : 255; orm[d + 1] = r ? r[s + 1] : Math.round((opts.rough ?? m?.getRoughnessFactor() ?? 0.7) * 255); orm[d + 2] = r && !opts.organic ? r[s + 2] : 0; orm[d + 3] = 255; }
  }
  for (let i = 0; i < g.M.length; i++) { const k = g.M[i]; let u = g.U[i * 2], v = g.U[i * 2 + 1]; if (nm > 1) { u -= Math.floor(u - 1e-6); v -= Math.floor(v - 1e-6); if (small[k]) { u = 0.5; v = 0.5; } u = Math.min(1 - 1 / T, Math.max(1 / T, u)); v = Math.min(1 - 1 / T, Math.max(1 / T, v)); } g.U[i * 2] = ((k % cols) + u) / cols; g.U[i * 2 + 1] = (Math.floor(k / cols) + v) / rows; }
  // cover real brand labels: [x, y, w, h, dx] in atlas px, filled with the paint dx to the side
  for (const [x, y, w, h, dx] of opts.erase ?? []) for (const b of [col, nrm, orm]) for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) b.copy(b, (j * AW + i) * 4, (j * AW + i + dx) * 4, (j * AW + i + dx) * 4 + 4);
  // orientation
  let head = 0, dors = 0;
  if (opts.rotate) { const [a, b, c] = opts.rotate.map((d) => d * Math.PI / 180); const R = (ax, t) => { const s = Math.sin(t), k = Math.cos(t); return ax === 0 ? [[1, 0, 0], [0, k, -s], [0, s, k]] : ax === 1 ? [[k, 0, s], [0, 1, 0], [-s, 0, k]] : [[k, -s, 0], [s, k, 0], [0, 0, 1]]; }; applyBasis(g, R(0, a)); applyBasis(g, R(1, b)); applyBasis(g, R(2, c)); }
  if (opts.orient === 'fish') {
    const { c, z, y } = pca(g); applyBasis(g, [cross(y, z), y, z], c);
    const [a, b] = bounds(g); const mid = (a[2] + b[2]) / 2; let sl = [0, 0], sn = [0, 0], cz = 0, ar = 0;
    for (let t = 0; t < g.I.length; t += 3) { const i = g.I[t] * 3, j = g.I[t + 1] * 3, k = g.I[t + 2] * 3; const e = [0, 1, 2].map((q) => g.P[j + q] - g.P[i + q]), f = [0, 1, 2].map((q) => g.P[k + q] - g.P[i + q]); const A = Math.hypot(...cross(e, f)); cz += A * g.P[i + 2]; ar += A; const u = Math.min(AW - 1, g.U[g.I[t] * 2] * AW | 0), v = Math.min(AH - 1, g.U[g.I[t] * 2 + 1] * AH | 0); const L = col[(v * AW + u) * 4] + col[(v * AW + u) * 4 + 1] + col[(v * AW + u) * 4 + 2]; const s = g.P[i + 1] > 0 ? 1 : 0; sl[s] += L * A; sn[s] += A; }
    head = cz / ar - mid; dors = sl[0] / sn[0] - sl[1] / sn[1]; let fz = head >= 0 ? 1 : -1, fy = dors >= 0 ? 1 : -1; if (opts.flipZ) fz *= -1; if (opts.flipY) fy *= -1;
    applyBasis(g, [[fz * fy, 0, 0], [0, fy, 0], [0, 0, fz]]);
    if (opts.roll) applyBasis(g, opts.roll > 0 ? [[0, -1, 0], [1, 0, 0], [0, 0, 1]] : [[0, 1, 0], [-1, 0, 0], [0, 0, 1]]);
  }
  { const [a, b] = bounds(g); const s = opts.length ? opts.length / (b[2] - a[2]) : opts.height ? opts.height / (b[1] - a[1]) : opts.width ? opts.width / Math.max(b[0] - a[0], b[2] - a[2]) : 1; const o = [(a[0] + b[0]) / 2, opts.orient === 'fish' || opts.center ? (a[1] + b[1]) / 2 : a[1] + (opts.sink ?? 0) * (b[1] - a[1]), (a[2] + b[2]) / 2]; applyBasis(g, [[1, 0, 0], [0, 1, 0], [0, 0, 1]], o, s); }
  // our own derivative: new shape, one tile per flank, repainted
  if (opts.remake) {
    const { reshape, unmirror, refine, paint } = await import(opts.remake); reshape(g, opts.length); unmirror(g); refine(g); const two = async (b) => { const one = await sharp(b, { raw: { width: AW, height: AH, channels: 4 } }).png().toBuffer(); return sharp({ create: { width: AW * 2, height: AH, channels: 4, background: '#000' } }).composite([{ input: one, left: 0, top: 0 }, { input: one, left: AW, top: 0 }]).raw().toBuffer(); };
    const orm2 = await two(orm); col = await two(col); nrm = await two(nrm); AW *= 2; orm = orm2; const { mask } = paint({ g, L: opts.length, W: AW, H: AH, col, nrm, orm, raster: rasterUV }); for (const b of [col, nrm, orm]) dilate(b, Uint8Array.from(mask), AW, AH, 6);
  }
  // LODs
  let lods = []; let prev = g.I; const re = opts.rebuild ?? (srcTris > opts.lods[0] * 3 && !opts.jaw && !hasMR); let charts;
  if (re) { const r = rebuild(g, col, AW, AH, opts); ({ g, col, nrm, lods, charts } = r); AW = AH = r.S; hasN = true; }
  else for (const tgt of opts.lods) {
    let I = prev; if (prev.length / 3 > tgt * 1.05) { [I] = MeshoptSimplifier.simplifyWithAttributes(prev, g.P, 3, g.N, 3, [0.3, 0.3, 0.3], null, Math.round(tgt) * 3, 0.2, []); if (I.length / 3 > tgt * 1.6) [I] = MeshoptSimplifier.simplify(I, g.P, 3, Math.round(tgt) * 3, 1, ['Permissive']); }
    lods.push(I); prev = I;
  }
  for (const r of opts.cover ?? []) inpaint(col, AW, AH, ...r);
  // bake
  const bake = !re && (opts.bake ?? (srcTris > opts.lods[0] * 3 && !hasN));
  if (bake) {
    const HN = new Float32Array(AW * AH * 3); const hm = new Uint8Array(AW * AH);
    const uv = (i) => [g.U[i * 2] * AW, g.U[i * 2 + 1] * AH];
    for (let t = 0; t < g.I.length; t += 3) { const [a, b, c] = [g.I[t], g.I[t + 1], g.I[t + 2]]; const A = uv(a), B = uv(b), C = uv(c); rasterUV(A[0], A[1], B[0], B[1], C[0], C[1], AW, AH, (x, y, u, v, w) => { const i = y * AW + x; hm[i] = 1; for (let q = 0; q < 3; q++) HN[i * 3 + q] = g.N[a * 3 + q] * u + g.N[b * 3 + q] * v + g.N[c * 3 + q] * w; }); }
    const mask = new Uint8Array(AW * AH); const L = lods[0]; const V = (A, i) => [A[i * 3], A[i * 3 + 1], A[i * 3 + 2]]; const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    for (let t = 0; t < L.length; t += 3) {
      const [a, b, c] = [L[t], L[t + 1], L[t + 2]]; const A = uv(a), B = uv(b), C = uv(c); const e1 = sub(V(g.P, b), V(g.P, a)), e2 = sub(V(g.P, c), V(g.P, a)); const du1 = g.U[b * 2] - g.U[a * 2], dv1 = -(g.U[b * 2 + 1] - g.U[a * 2 + 1]), du2 = g.U[c * 2] - g.U[a * 2], dv2 = -(g.U[c * 2 + 1] - g.U[a * 2 + 1]); const dt = du1 * dv2 - du2 * dv1; if (Math.abs(dt) < 1e-14) continue; const r = 1 / dt; const Tn = [0, 1, 2].map((q) => (e1[q] * dv2 - e2[q] * dv1) * r), Bn = [0, 1, 2].map((q) => (e2[q] * du1 - e1[q] * du2) * r); const mx = Math.sqrt(Math.max(dot(Tn, Tn), dot(Bn, Bn))) || 1;
      rasterUV(A[0], A[1], B[0], B[1], C[0], C[1], AW, AH, (x, y, u, v, w) => {
        const i = y * AW + x; if (!hm[i]) return; const N = [0, 1, 2].map((q) => g.N[a * 3 + q] * u + g.N[b * 3 + q] * v + g.N[c * 3 + q] * w); const nl = Math.hypot(...N) || 1; for (let q = 0; q < 3; q++) N[q] /= nl;
        const kT = dot(Tn, N), kB = dot(Bn, N); const TT = Tn.map((q, z) => (q - N[z] * kT) / mx), BB = Bn.map((q, z) => (q - N[z] * kB) / mx); let H = [HN[i * 3], HN[i * 3 + 1], HN[i * 3 + 2]]; let o = [dot(H, TT) / (dot(TT, TT) || 1), dot(H, BB) / (dot(BB, BB) || 1), Math.max(0.15, dot(H, N))]; const l = Math.hypot(...o); const s = opts.bakeStrength ?? 1; o = [o[0] / l * s, o[1] / l * s, o[2] / l]; const l2 = Math.hypot(...o);
        mask[i] = 1; for (let q = 0; q < 3; q++) nrm[i * 4 + q] = Math.round((o[q] / l2 * 0.5 + 0.5) * 255); nrm[i * 4 + 3] = 255;
      });
    }
    dilate(nrm, mask, AW, AH, 4); hasN = true;
  }
  if (opts.grade) { const { gain = [1, 1, 1], gamma = 1, sat = 1 } = opts.grade; for (let i = 0; i < col.length; i += 4) { const l = (col[i] * 0.3 + col[i + 1] * 0.59 + col[i + 2] * 0.11) / 255; for (let c = 0; c < 3; c++) { let v = col[i + c] / 255; v = l + (v - l) * sat; v = Math.max(0, v) ** gamma * gain[c]; col[i + c] = Math.max(0, Math.min(255, v * 255)); } } }
  // write
  const od = new Document(); const buf = od.createBuffer(); const mk = async (b, n, q, max = opts.maxTex) => od.createTexture(n).setMimeType('image/webp').setImage(new Uint8Array(await sharp(b, { raw: { width: AW, height: AH, channels: 4 } }).removeAlpha().resize(max && AW > max ? max : null).webp({ quality: q, effort: 5 }).toBuffer()));
  const mat = od.createMaterial('m').setBaseColorTexture(await mk(col, 'color', opts.quality ?? 84)).setRoughnessFactor(hasMR ? 1 : opts.rough ?? 0.7).setMetallicFactor(hasMR ? 1 : 0).setDoubleSided(!!opts.doubleSided);
  if (hasN) mat.setNormalTexture(await mk(nrm, 'normal', 82)); if (hasMR) mat.setMetallicRoughnessTexture(await mk(orm, 'orm', 75, opts.remake ? AW / 2 : opts.maxTex));
  const scene = od.createScene();
  lods.forEach((I, li) => {
    const re = new Map(); const ix = new Uint32Array(I.length); I.forEach((v, i) => { let j = re.get(v); if (j === undefined) { j = re.size; re.set(v, j); } ix[i] = j; }); const n = re.size; const P = new Float32Array(n * 3), N = new Float32Array(n * 3), U = new Float32Array(n * 2); const X = {}; for (const x in g.X ?? {}) X[x] = new Float32Array(n * 3);
    for (const [v, j] of re) { for (let q = 0; q < 3; q++) { P[j * 3 + q] = g.P[v * 3 + q]; N[j * 3 + q] = g.N[v * 3 + q]; for (const x in X) X[x][j * 3 + q] = g.X[x][v * 3 + q]; } U[j * 2] = g.U[v * 2]; U[j * 2 + 1] = g.U[v * 2 + 1]; }
    const ac = (a, t) => od.createAccessor().setType(t).setArray(a).setBuffer(buf); const pr = od.createPrimitive().setIndices(ac(n < 65536 ? Uint16Array.from(ix) : ix, 'SCALAR')).setAttribute('POSITION', ac(P, 'VEC3')).setAttribute('NORMAL', ac(N, 'VEC3')).setAttribute('TEXCOORD_0', ac(U, 'VEC2')).setMaterial(mat); for (const x in X) pr.setAttribute('_' + x, ac(X[x], 'VEC3'));
    scene.addChild(od.createNode('lod' + li).setMesh(od.createMesh('lod' + li).addPrimitive(pr)));
  });
  await od.transform(reorder({ encoder: MeshoptEncoder }));
  const { EXTMeshoptCompression } = await import('@gltf-transform/extensions'); od.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.FILTER });
  const { EXTTextureWebP } = await import('@gltf-transform/extensions'); od.createExtension(EXTTextureWebP).setRequired(true);
  const bin = await io.writeBinary(od); const { writeFileSync, mkdirSync } = await import('node:fs'); mkdirSync(out.replace(/\/[^/]*$/, ''), { recursive: true }); writeFileSync(out, bin);
  const [a, b] = bounds(g); return { kb: Math.round(bin.length / 1024), src: srcTris, lods: lods.map((l) => l.length / 3), atlas: `${AW}x${AH}`, size: b.map((v, i) => +(v - a[i]).toFixed(2)), head: +head.toFixed(2), dors: +dors.toFixed(1), bake, charts };
}
export { quantize };
