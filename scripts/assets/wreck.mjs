// node scripts/assets/wreck.mjs   packs the Blender wreck and trench: seven 1024 px tiles -> two webp strips (texture array), wreck.glb / deep.glb (geometry only)
import { existsSync, statSync } from 'node:fs';
import sharp from 'sharp';
import { dedup, prune, reorder, quantize, weld } from '@gltf-transform/functions';
import { EXTMeshoptCompression } from '@gltf-transform/extensions';
import { MeshoptEncoder } from 'meshoptimizer';
import { io } from './pipeline.mjs';
const D = '.assets-raw/blender/', OUT = 'public/assets/props/', S = 1024, LAYERS = ['paint', 'rust', 'planks', 'bone', 'vent', 'net', 'basalt']; // order = LAYERS in scripts/blender/wrecklib.py
for (const [k, quality] of [['c', 74], ['n', 72]]) {
  const parts = LAYERS.map((l, i) => ({ input: `${D}wreck/${l}_${k}.png`, left: 0, top: i * S })), f = `${OUT}wreck_${k}.webp`;
  await sharp({ create: { width: S, height: S * LAYERS.length, channels: 3, background: '#808080' } }).composite(parts).removeAlpha().webp({ quality, effort: 6, smartSubsample: true }).toFile(f); console.log(f, Math.round(statSync(f).size / 1024), 'KB');
}
for (const n of ['wreck', 'deep']) {
  const src = `${D}${n}.glb`, f = `${OUT}${n}.glb`; if (!existsSync(src)) continue; const doc = await io.read(src);
  for (const m of doc.getRoot().listMeshes()) for (const p of m.listPrimitives()) p.setAttribute('COLOR_1', null); // the exporter writes _DAT a second time
  // 16 bit uvs: they span 64 m
  await doc.transform(dedup(), prune({ keepAttributes: true, keepLeaves: true }), quantize({ quantizePosition: n === 'deep' ? 13 : 14, quantizeTexcoord: 16, quantizeNormal: 8, quantizeColor: 8, quantizeGeneric: 8 }), weld(), reorder({ encoder: MeshoptEncoder, target: 'size' })); // welded once quantized: Blender keeps every plate's corners apart
  doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE }); await io.write(f, doc);
  console.log(f, Math.round(statSync(f).size / 1024), 'KB', doc.getRoot().listMeshes().map((m) => { const p = m.listPrimitives()[0]; return `${m.getName()} ${p.getIndices().getCount() / 3} [${p.listSemantics()}]`; }).join(' · '));
}
