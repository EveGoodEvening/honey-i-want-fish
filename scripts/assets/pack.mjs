// node scripts/assets/pack.mjs <in.glb> <out.glb> [--tex 1024] [--q 84]
// Compresses a finished Blender export (webp + meshopt) and keeps its nodes, names, skins, animations, vertex colours and custom attributes.
import { statSync } from 'node:fs';
import sharp from 'sharp';
import { dedup, prune, resample, textureCompress, meshopt } from '@gltf-transform/functions';
import { MeshoptEncoder } from 'meshoptimizer';
import { io } from './pipeline.mjs';
const [src, out, ...A] = process.argv.slice(2); const opt = (k, d) => { const i = A.indexOf('--' + k); return i < 0 ? d : +A[i + 1]; };
const size = opt('tex', 1024); const doc = await io.read(src); const r = doc.getRoot();
await doc.transform(dedup(), resample(), prune({ keepAttributes: true, keepLeaves: true }), textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [size, size], quality: opt('q', 84), effort: 80 }), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
await io.write(out, doc);
const tris = (m) => m.listPrimitives().reduce((a, p) => a + (p.getIndices()?.getCount() ?? p.getAttribute('POSITION').getCount()) / 3, 0);
console.log(JSON.stringify({ out, kb: Math.round(statSync(out).size / 1024), meshes: r.listMeshes().map((m) => `${m.getName()}:${tris(m)}`), materials: r.listMaterials().length, textures: r.listTextures().map((t) => `${t.getName()} ${t.getSize()?.join('x')}`), joints: r.listSkins().map((s) => s.listJoints().length), clips: r.listAnimations().map((a) => a.getName()) }));
