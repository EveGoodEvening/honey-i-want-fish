// Tiling PBR textures and skies: .assets-raw/polyhaven -> public/assets/{tex,sky}
import sharp from 'sharp'; import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js'; import { FloatType } from 'three';
import { TEX, SKY } from './manifest.mjs';
const R = '.assets-raw/polyhaven'; mkdirSync('public/assets/tex', { recursive: true }); mkdirSync('public/assets/sky', { recursive: true });
// name: [albedo source, note]; normal.xy + roughness + height packed into one RGBA webp (lossy rgb, lossless alpha)
await Promise.all(Object.entries(TEX).map(async ([k, s]) => {
  const S = 1024, d = `${R}/tex/${s}`; await sharp(`${d}/d.jpg`).resize(S, S).webp({ quality: 82 }).toFile(`public/assets/tex/${k}_c.webp`);
  const n = await sharp(`${d}/n.jpg`).resize(S, S).removeAlpha().raw().toBuffer(), a = await sharp(`${d}/a.jpg`).resize(S, S).removeAlpha().raw().toBuffer(), h = await sharp(`${d}/h.jpg`).resize(S, S).greyscale().raw().toBuffer();
  const hc = h.length / (S * S); const o = Buffer.alloc(S * S * 3); for (let i = 0; i < S * S; i++) { o[i * 3] = n[i * 3]; o[i * 3 + 1] = n[i * 3 + 1]; o[i * 3 + 2] = Math.round(h[i * hc] * a[i * 3] / 255); }
  await sharp(o, { raw: { width: S, height: S, channels: 3 } }).webp({ quality: 88, smartSubsample: true }).toFile(`public/assets/tex/${k}_n.webp`);
}));
const meta = {}; await Promise.all(Object.entries(SKY).map(async ([k, s]) => {
  const b = readFileSync(`${R}/hdri/${s}.hdr`); const t = new HDRLoader().setDataType(FloatType).parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); const { width: W, height: H, data: D } = t; const st = D.length / (W * H);
  let mx = 0, mi = 0, avg = [0, 0, 0], w = 0, hz = [0, 0, 0]; for (let i = 0; i < W * H; i++) { const y = i / W | 0; const l = D[i * st] + D[i * st + 1] + D[i * st + 2]; if (l > mx) { mx = l; mi = i; } if (y < H / 2) { const s = Math.sin((y + 0.5) / H * Math.PI); w += s; for (let c = 0; c < 3; c++) avg[c] += Math.min(8, D[i * st + c]) * s; } if (y > H * 0.46 && y < H * 0.495) for (let c = 0; c < 3; c++) hz[c] += Math.min(8, D[i * st + c]) / (W * Math.ceil(H * 0.035)); }
  avg = avg.map((v) => v / w); const L = avg[0] * 0.21 + avg[1] * 0.72 + avg[2] * 0.07; const g = 1 / L; const u = (mi % W + 0.5) / W, v = ((mi / W | 0) + 0.5) / H; const th = v * Math.PI, ph = (u - 0.5) * 2 * Math.PI;
  meta[k] = { sun: [Math.cos(ph) * Math.sin(th), Math.cos(th), Math.sin(ph) * Math.sin(th)].map((x) => +x.toFixed(4)), avg: avg.map((x) => +(x * g).toFixed(3)), horizon: hz.map((x) => +(x * g).toFixed(3)), peak: +(mx * g).toFixed(0) };
  const o = Buffer.alloc(W * H * 3); for (let i = 0; i < W * H; i++) for (let c = 0; c < 3; c++) o[i * 3 + c] = Math.round(Math.min(1, Math.max(0, D[i * st + c] * g / 8)) ** (1 / 2.4) * 255); // value = (px/255)^2.4 * 8, mean luminance 1
  await sharp(o, { raw: { width: W, height: H, channels: 3 } }).webp({ quality: 88, smartSubsample: true }).toFile(`public/assets/sky/${k}.webp`);
}));
writeFileSync('src/gfx/skies.json', JSON.stringify(meta, null, 1)); console.log(JSON.stringify(meta));
