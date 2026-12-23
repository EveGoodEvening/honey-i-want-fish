import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

const BASE = (import.meta.env?.BASE_URL ?? './') + 'assets/';
/** Loads GLBs ({ lods: [geometry…], material, scene }) and textures with progress and one retry. */
export class Assets {
  constructor(renderer) { this.gltf = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder); this.tl = new THREE.TextureLoader(); this.models = {}; this.tex = {}; this.done = 0; this.total = 0; this.onProgress = null; this.aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy()); }
  async _try(fn, what) { this.total++; let r; try { r = await fn(); } catch { try { r = await fn(); } catch (e) { delete this.tex[what]; delete this.models[what.split('/').pop()]; throw new Error(`素材加载失败：${what}`, { cause: e }); } } this.done++; this.onProgress?.(this.done / this.total); return r; }
  model(path) {
    const name = path.split('/').pop();
    return (this.models[name] ??= this._try(async () => {
      const g = await this.gltf.loadAsync(`${BASE}${path}.glb`); const lods = []; let material = null; g.scene.updateMatrixWorld(true);
      for (let i = 0; i < 4; i++) { const o = g.scene.getObjectByName('lod' + i); if (!o) break; const m = o.isMesh ? o : o.children[0]; const geo = m.geometry; bake(geo, m.matrixWorld); geo.computeBoundingSphere(); geo.computeBoundingBox(); lods.push(geo); material ??= m.material; }
      for (const k of ['map', 'normalMap', 'roughnessMap']) if (material?.[k]) material[k].anisotropy = this.aniso;
      return (this.models[name] = { name, lods, material, scene: g.scene });
    }, path));
  }
  /** Many named meshes in one GLB, geometry only -> this.packs[file] = { meshName: geometry }. Custom data: color -> aCol, _dat -> aDat. */
  pack(path) {
    const name = path.split('/').pop(); this.packs ??= {}; return this._try(async () => {
      const g = await this.gltf.loadAsync(`${BASE}${path}.glb`), out = {}; g.scene.updateMatrixWorld(true);
      g.scene.traverse((o) => { if (!o.isMesh) return; const q = o.geometry; bake(q, o.matrixWorld); for (const [a, b] of [['color', 'aCol'], ['_dat', 'aDat']]) if (q.attributes[a]) { q.setAttribute(b, q.attributes[a]); q.deleteAttribute(a); } q.computeBoundingSphere(); out[(o.name.includes('_lod') ? o : o.parent).name] = q; });
      return (this.packs[name] = out);
    }, path);
  }
  /** A GLB used as it comes, with its nodes and materials -> this.kits[file] = scene. */
  kit(path) { const name = path.split('/').pop(); this.kits ??= {}; return this._try(async () => { const g = await this.gltf.loadAsync(`${BASE}${path}.glb`); g.scene.updateMatrixWorld(true); return (this.kits[name] = g.scene); }, path); }
  texture(path, { srgb = false, repeat = true } = {}) { return (this.tex[path] ??= this._try(async () => { const t = await this.tl.loadAsync(BASE + path); t.wrapS = t.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping; t.anisotropy = this.aniso; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return (this.tex[path] = t); }, path)); }
}
/** Quantized attributes -> floats with the node's dequantization matrix applied (vertex shaders work in metres). */
function bake(geo, m) {
  const p = geo.attributes.position, n = new Float32Array(p.count * 3), v = new THREE.Vector3(); for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(m); v.toArray(n, i * 3); } geo.setAttribute('position', new THREE.BufferAttribute(n, 3));
  const r = geo.getAttribute('_rig'); if (r) { geo.setAttribute('aRig', r); geo.deleteAttribute('_rig'); }
  const j = geo.getAttribute('_jaw'); if (j) { const s = new THREE.Vector3().setFromMatrixScale(m).x, a = new Float32Array(j.count * 3); for (let i = 0; i < j.count; i++) { a[i * 3] = j.getX(i) * s; a[i * 3 + 1] = j.getY(i) * s; a[i * 3 + 2] = j.getZ(i) * s; } geo.setAttribute('aJaw', new THREE.BufferAttribute(a, 3)); geo.deleteAttribute('_jaw'); }
}
