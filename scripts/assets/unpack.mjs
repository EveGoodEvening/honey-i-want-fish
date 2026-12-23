// node scripts/assets/unpack.mjs <fish/redseabream …>   shipped GLBs -> plain GLBs Blender can read (.assets-raw/blender/unpacked/), for scripts/blender/food.py
import { mkdirSync } from 'node:fs';
import sharp from 'sharp';
import { dequantize, textureCompress } from '@gltf-transform/functions';
import { io } from './pipeline.mjs';
const out = '.assets-raw/blender/unpacked/'; mkdirSync(out, { recursive: true });
for (const f of process.argv.slice(2)) { const d = await io.read(`public/assets/${f}.glb`); await d.transform(dequantize(), textureCompress({ encoder: sharp, targetFormat: 'png' })); for (const e of d.getRoot().listExtensionsUsed()) if (/meshopt|webp|quant/i.test(e.extensionName)) e.dispose(); await io.write(out + f.split('/').pop() + '.glb', d); console.log(out + f.split('/').pop() + '.glb'); }
