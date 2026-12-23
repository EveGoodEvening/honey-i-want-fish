// Downloads the raw assets into .assets-raw/ (about 2 GB, resumable). Then: node scripts/assets/build.mjs
import fs from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { MANIFEST, TEX, SKY } from './manifest.mjs';
const ROOT = '.assets-raw', HF = 'https://huggingface.co/datasets/allenai/objaverse/resolve/main/', PH = 'https://api.polyhaven.com/files/';
const get = async (u) => { const r = await fetch(u); if (!r.ok) throw new Error(`${r.status} ${u}`); return Buffer.from(await r.arrayBuffer()); };
const save = async (u, f) => { if (fs.existsSync(f)) return; fs.mkdirSync(f.replace(/\/[^/]*$/, ''), { recursive: true }); const b = await get(u); fs.writeFileSync(f + '.part', b); fs.renameSync(f + '.part', f); console.log(f, (b.length / 1e6).toFixed(1), 'MB'); };
const json = async (u) => JSON.parse(await get(u)); const S = JSON.parse(fs.readFileSync('scripts/assets/sources.json')); const jobs = []; let paths;
for (const [k, s] of Object.entries(S)) jobs.push(async () => { const f = `${ROOT}/objaverse/${k}/m.glb`; if (fs.existsSync(f)) return; paths ??= get(HF + 'object-paths.json.gz').then((b) => JSON.parse(gunzipSync(b))); await save(HF + (await paths)[s.uid], f); });
for (const m of Object.values(MANIFEST)) if (m.ph) jobs.push(async () => { const g = (await json(PH + m.ph)).gltf['1k'].gltf; await save(g.url, `${ROOT}/polyhaven/models/${m.ph}/m.gltf`); for (const [p, v] of Object.entries(g.include)) await save(v.url, `${ROOT}/polyhaven/models/${m.ph}/${p}`); });
for (const t of new Set(Object.values(TEX))) jobs.push(async () => { const j = await json(PH + t); for (const [k, n] of [['Diffuse', 'd'], ['nor_gl', 'n'], ['arm', 'a'], ['Displacement', 'h']]) { const x = j[k]?.['1k']?.jpg; if (x) await save(x.url, `${ROOT}/polyhaven/tex/${t}/${n}.jpg`); } });
for (const h of new Set(Object.values(SKY))) jobs.push(async () => save((await json(PH + h)).hdri['2k'].hdr.url, `${ROOT}/polyhaven/hdri/${h}.hdr`));
let bad = 0; await Promise.all(Array.from({ length: 6 }, async () => { while (jobs.length) try { await jobs.shift()(); } catch (e) { bad++; console.error('failed:', e.message); } })); process.exit(bad ? 1 : 0);
