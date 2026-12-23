// node scripts/assets/reef.mjs   packs the Blender reef: 16 tiles -> two webp strips (texture array), all growth forms -> flora.glb
import { existsSync, statSync } from 'node:fs';
import sharp from 'sharp';
import { dedup, prune, reorder, quantize } from '@gltf-transform/functions';
import { EXTMeshoptCompression } from '@gltf-transform/extensions';
import { MeshoptEncoder } from 'meshoptimizer';
import { io } from './pipeline.mjs';
const D = '.assets-raw/blender/reef/', OUT = 'public/assets/reef/', S = 512; // order = LAYERS in scripts/blender/reeflib.py
const LAYERS = ['acro', 'tabletop', 'under', 'porites', 'plate', 'sponge', 'fan', 'whip', 'kelp', 'kelpfar', 'grass', 'polyp', 'tissue', 'crust', 'far0', 'brain'];
for (const [k, quality] of [['c', 80], ['n', 84]]) {
  const parts = LAYERS.map((l, i) => ({ input: `${D}${l}_${k}.png`, left: 0, top: i * S })).filter((p) => existsSync(p.input)); const f = `${OUT}flora_${k}.webp`;
  await sharp({ create: { width: S, height: S * LAYERS.length, channels: 3, background: k === 'c' ? '#808080' : { r: 128, g: 128, b: 255 } } }).composite(parts).removeAlpha().webp({ quality, effort: 6, smartSubsample: true }).toFile(f); console.log(f, Math.round(statSync(f).size / 1024), 'KB', parts.length, 'tiles');
}
// 14 bits for the UVs: they span 16 repeats of a 512 px tile, the 12 of pack.mjs would jitter by two texels
const doc = await io.read('.assets-raw/blender/flora.glb'), f = OUT + 'flora.glb';
await doc.transform(dedup(), prune({ keepAttributes: true, keepLeaves: true }), reorder({ encoder: MeshoptEncoder, target: 'size' }), quantize({ quantizePosition: 14, quantizeTexcoord: 14, quantizeNormal: 8, quantizeColor: 8, quantizeGeneric: 12 }));
doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE }); await io.write(f, doc);
const T = {}; for (const m of doc.getRoot().listMeshes()) { const [k, l] = m.getName().split('_lod'); (T[k] ??= [])[+l] = m.listPrimitives().reduce((a, p) => a + p.getIndices().getCount() / 3, 0); } console.log(f, Math.round(statSync(f).size / 1024), 'KB', JSON.stringify(T));
