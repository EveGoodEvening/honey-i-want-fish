// Collects sources.json (uid, author, licence) from the raw downloads and writes public/CREDITS.txt.
// The licence is the one embedded in each GLB by Sketchfab, never the dataset's label (Objaverse lists some BY-NC models as BY).
// BY-NC is accepted only because the game is a free, ad-free web page. `--commercial` fails on it: run that before selling anything.
import fs from 'node:fs';
import { MANIFEST } from './manifest.mjs';
const raw = '.assets-raw/objaverse', file = 'scripts/assets/sources.json';
const licenceOf = (f) => { const fd = fs.openSync(f), h = Buffer.alloc(20); try { fs.readSync(fd, h, 0, 20, 0); const j = Buffer.alloc(h.readUInt32LE(12)); fs.readSync(fd, j, 0, j.length, 20); return /^(CC-BY-NC|CC-BY|CC0)-\d/.exec(JSON.parse(j).asset?.extras?.license ?? '')?.[1].toLowerCase().replace(/^cc-/, '') ?? 'unknown'; } finally { fs.closeSync(fd); } };
const S = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file)) : {};
for (const [k, m] of Object.entries(MANIFEST)) { if (m.ph) continue; const dir = `${raw}/${m.src ?? k}`, f = `${dir}/meta.json`; if (fs.existsSync(f) && fs.existsSync(`${dir}/m.glb`)) { const j = JSON.parse(fs.readFileSync(f)); S[m.src ?? k] = { uid: j.uid, name: j.name.trim(), author: j.by, licence: licenceOf(`${dir}/m.glb`), url: j.url }; } }
const used = new Set(Object.entries(MANIFEST).filter(([, m]) => !m.ph).map(([k, m]) => m.src ?? k)); for (const k in S) if (!used.has(k)) delete S[k];
const LIC = { by: 'CC BY 4.0', 'by-nc': 'CC BY-NC 4.0，仅限非商业使用', cc0: 'CC0 1.0' }; const paid = process.argv.includes('--commercial'); const bad = Object.entries(S).filter(([, s]) => !LIC[s.licence] || (paid && s.licence === 'by-nc')); if (bad.length) { console.error('licence not allowed:', bad); process.exit(1); }
for (const k of used) if (!S[k]) { console.error('no source for', k); process.exit(1); }
fs.writeFileSync(file, JSON.stringify(S, null, 1) + '\n');
const rows = Object.values(S).sort((a, b) => a.author.localeCompare(b.author)); let out = '《老公，我想吃鱼了》素材致谢\n\n三维模型（Sketchfab，经 Objaverse 数据集获取；已重新减面、展 UV、烘焙贴图，部分裁切或改色）\n每个模型的许可写在名称后面：\n  CC BY 4.0 https://creativecommons.org/licenses/by/4.0/\n  CC BY-NC 4.0（仅限非商业使用）https://creativecommons.org/licenses/by-nc/4.0/\n  CC0 1.0 https://creativecommons.org/publicdomain/zero/1.0/\n\n以上作者没有参与制作本游戏，也不代表认可本游戏。\n';
let who = ''; for (const r of rows) { if (r.author !== who) { who = r.author; out += `\n${who}\n`; } out += `  ${r.name}（${LIC[r.licence]}）\n  ${r.url}\n`; if (r === S.arms) out += '  游戏里潜水手套的手形由这个模型改造：重塑体积、绑骨骼，手套纹样、潜水服袖子和腕表为自制\n'; if (r === S.redseabream) out += '  游戏里的清蒸真鲷也由这个模型改造：切出刀口、变形、重画熟鱼的皮肤\n'; if (r === S.sevenband) out += '  游戏里的红烧石斑也由这个模型改造：切出刀口、变形、重画熟鱼的皮肤\n'; }
out += '\n岩石、道具、地表贴图与天空：Poly Haven（CC0 1.0）https://polyhaven.com\n\n声音全部由程序实时合成。\n'; fs.writeFileSync('public/CREDITS.txt', out); console.log(rows.length, 'models credited');
