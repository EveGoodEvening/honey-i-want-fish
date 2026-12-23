// The shop's bench: the thing under the cursor turns on the galley table, as it will look once it is bought. After a purchase the new one
// stays a moment before the next level takes its place. Parts and atlas: scripts/blender/gear.py; the speargun is a second copy of the real one.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { GunModel } from '../player/gunModel.js';
import { injectWater } from '../gfx/water.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z), AT = V(0.17, -0.1, 1.22), damp = THREE.MathUtils.damp;
/** props/gear.glb -> { nodeName: geometry in metres, material }. One atlas for all of it. */
export function gearKit(scene, aniso = 8) {
  const out = {}; scene.updateMatrixWorld(true); scene.traverse((o) => { if (!o.isMesh) return; const g = o.geometry, p = g.attributes.position, n = new Float32Array(p.count * 3), v = V(0, 0, 0); for (let i = 0; i < p.count; i++) v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld).toArray(n, i * 3); g.setAttribute('position', new THREE.BufferAttribute(n, 3)); g.computeBoundingSphere(); g.computeBoundingBox(); out[/^foot/.test(o.name) ? 'foot' : o.name] = g; out.material ??= o.material; });
  for (const k of ['map', 'normalMap', 'roughnessMap']) if (out.material?.[k]) out.material[k].anisotropy = aniso; return out;
}
export const GEAR_NAMES = {
  tank: ['旧单瓶，漆都磨没了', '单瓶，带瓶靴', '背架双瓶', '双瓶，外加一支小瓶'], gun: ['两根皮筋的木枪', '硬皮筋，大线轮', '三根皮筋的硬木枪', '四根皮筋的碳杆枪'], fins: ['短脚蹼', '硬一点的短脚蹼', '长脚蹼', '碳纤长脚蹼'],
  bag: ['小网兜', '网兜加浮球', '大网兜', '能装下半条船的网兜'], suit: ['三毫米湿衣', '五毫米湿衣', '护胸护肘的湿衣', '外罩钢丝防咬衣'], torch: ['塑料小手电', '铝壳手电', '手提潜水灯', '双头潜水灯'],
};
// node, x, y, z, turn about y, tint
const T = [0xc99b2a, 0xe8ecea, 0xdfe6e8, 0x3b4448], FT = [0x3a3f42, 0x2c6f9e, 0xd9702c, 0x2b2d30], SETS = {
  tank: (l) => (l < 2 ? [['tank', 0, 0, 0, 0, T[l], l ? 0 : 'worn'], ['valve', 0, 0, 0], ...(l ? [['boot', 0, 0, 0]] : [])] : [['tank', -0.098, 0, 0, 0, T[l]], ['tank', 0.098, 0, 0, 0, T[l]], ['valve', -0.098, 0, 0], ['valve', 0.098, 0, 0], ['twin', 0, 0, 0], ...(l > 2 ? [['pony', 0, 0, 0.135]] : [])]),
  fins: (l) => [-1, 1].flatMap((s) => [[l < 2 ? 'fin' : 'finlong', s * 0.125, 0.05, s * 0.03, s * -0.25, FT[l], l > 2 ? 'carbon' : 0], ['foot', s * 0.125, 0.05, s * 0.03, s * -0.25]]),
  bag: (l) => [['bag', 0, 0, 0], ...(l ? [['float', -0.24, 0.076, 0.12]] : []), ...(l > 2 ? [['float', -0.09, 0.076, 0.25]] : [])],
  suit: (l) => [['suit', 0, 0.86, 0, 0, [0xffffff, 0xa9c4d6, 0xc9c2b8, 0xffffff][l]], ['hanger', 0, 0.86, 0], ...(l === 2 ? [['pads', 0, 0.86, 0]] : l > 2 ? [['mail', 0, 0.86, 0]] : [])],
  torch: (l) => [['torch' + l, 0, 0, 0]],
};
const SIZE = { tank: (l) => (l < 2 ? 0.64 : 0.575), fins: (l) => (l < 2 ? 0.68 : 0.52), bag: (l) => 0.52 + l * 0.07, suit: () => 0.51, torch: (l) => [1.7, 1.55, 1.35, 1.1][l], gun: () => 0.64 };
const LENS = [[[0, 0.031, 0.090, 0.024]], [[0, 0.040, 0.112, 0.031]], [[0, 0.092, 0.092, 0.046]], [[-0.105, 0.112, 0.064, 0.043], [0.105, 0.112, 0.064, 0.043]]], BEAM = [0xffd9a0, 0xfff0d8, 0xf2f6ff, 0xe6f2ff], LOAD = [1, 2, 3, 5];

const REST = { tilt: 0.33, roll: 0.46, mid: -0.30, post: -0.44 }, PATCH = { tank: [0.24, 0.24], fins: [0.34, 0.22], bag: [0.42, 0.34], torch: [0.30, 0.34], gun: [0.50, 0.22] };
/** A lamp face: hot in the middle, reflector rings towards the rim. */
function lens() { const g = new THREE.RingGeometry(0.001, 1, 36, 10), p = g.attributes.position, c = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) { const r = Math.hypot(p.getX(i), p.getY(i)); c.fill(Math.max(0.10, Math.exp(-r * r * 9) * 1.5 + 0.16 + 0.10 * Math.cos(r * 24)), i * 3, i * 3 + 3); } g.setAttribute('color', new THREE.BufferAttribute(c, 3)); return g; }
/** Lowest point of the gun as it is turned now, in metres: it is what touches the table. */
function low(gun, g) { const p = V(0, 0, 0), M = new THREE.Matrix4(), I = new THREE.Matrix4(), R = new THREE.Matrix4().makeRotationFromEuler(g.rotation); g.updateMatrixWorld(true); I.copy(g.matrixWorld).invert(); let y = 9; for (const h of [gun.stock, gun.stock3, gun.body]) if (h.visible) h.traverse((o) => { if (!o.isMesh) return; M.copy(I).multiply(o.matrixWorld).premultiply(R); const A = o.geometry.attributes.position; for (let i = 0; i < A.count; i++) y = Math.min(y, p.fromBufferAttribute(A, i).applyMatrix4(M).y); }); return y; }

export class GearShow {
  constructor(game) { this.game = game; this.id = 'tank'; this.g = new THREE.Group(); this.g.position.copy(AT); this.turn = new THREE.Group(); this.g.add(this.turn); this.key = ''; this.a = 0.5; this.k = 1; this.hot = 0; this.on = false; this.kinds = new Map(); game.events.on('buy', ({ id }) => { this.id = id; this.hot = 2.4; }); }
  /** Before the view model takes the parts of the original. */
  build() { const S = this.game.assets.models.speargun?.scene; if (!S) return; this.src = S.clone(true); const own = new Map(); this.src.traverse((o) => { if (o.isMesh) o.material = own.get(o.material) ?? own.set(o.material, o.material.clone()).get(o.material); }); } // own materials: the level tints the wood
  pick(id) { if (id !== this.id) { this.id = id; this.hot = 0; } }
  get level() { const l = this.game.save.up[this.id] ?? 0; return this.hot > 0 ? l : Math.min(3, l + 1); }
  get caption() { const l = this.level; return [this.hot > 0 ? '归你了' : (this.game.save.up[this.id] ?? 0) >= 3 ? '手上这件' : '下一件', GEAR_NAMES[this.id][l]]; }
  /** One program for everything on show: a warm edge light off the lamp behind (a real extra light would recompile the galley), and two finishes the atlas
   *  does not hold: paint knocked off an old cylinder, and carbon cloth under lacquer. */
  _mat(tint = 0xffffff, gain = 1, look = 0) { const id = tint + ':' + gain + look; let m = this.kinds.get(id); if (!m) { m = this.game.assets.gear.material.clone(); const uLook = { value: new THREE.Vector2(+(look === 'worn'), +(look === 'carbon')) }; m.customProgramCacheKey = () => 'gearshow'; m.onBeforeCompile = (s) => { injectWater(s); s.uniforms.uLook = uLook; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vO;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvO = position;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vO; uniform vec2 uLook; float gh(vec3 p){ return fract(sin(dot(p, vec3(41.3, 289.1, 97.7))) * 43758.5453); } float gn(vec3 p){ vec3 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); vec2 e = vec2(0., 1.); return mix(mix(mix(gh(i), gh(i+e.yxx), f.x), mix(gh(i+e.xyx), gh(i+e.yyx), f.x), f.y), mix(mix(gh(i+e.xxy), gh(i+e.yxy), f.x), mix(gh(i+e.xyy), gh(i+e.yyy), f.x), f.y), f.z); } float steel = 0., weave = 0.;`)
        .replace('#include <map_fragment>', `#include <map_fragment>
  if (uLook.x > .5) { float n = gn(vO * 21.) * .5 + gn(vO * 55.) * .3 + gn(vO * 150.) * .2, sc = gn(vec3(vO.x * 34., vO.y * 420., vO.z * 34.)) * gn(vO * 13. + 5.), hard = smoothstep(.13, .01, vO.y) * .30 + smoothstep(.44, .56, vO.y) * .30 + smoothstep(.052, .075, vO.x) * .13; float k = n + hard + smoothstep(.42, .58, sc) * .28; steel = smoothstep(.665, .69, k); float edge = smoothstep(.63, .66, k) * (1. - steel); float grime = gn(vec3(vO.x * 16., vO.y * 4., vO.z * 16.));
    diffuseColor.rgb = mix(diffuseColor.rgb * mix(.42, .92, grime), vec3(.46, .42, .34), edge); diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(.30, .30, .29), vec3(.17, .065, .025), smoothstep(.50, .72, gn(vO * 31. + 9.))), steel); }
  if (uLook.y > .5) { vec2 g = vec2(vO.x + vO.y, vO.y - vO.x) * 96., c = floor(g), f = fract(g) - .5; weave = mod(c.x + c.y, 2.); float ro = weave > .5 ? 1. - f.x * f.x * 3. : 1. - f.y * f.y * 3.; diffuseColor.rgb = mix(vec3(.030, .032, .037), vec3(.072, .077, .086), weave) * ro; }`)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nif (uLook.x > .5) roughnessFactor = mix(max(roughnessFactor, .52), .38, steel); if (uLook.y > .5) roughnessFactor = .20;').replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nif (uLook.x > .5) metalnessFactor = steel * .75; if (uLook.y > .5) metalnessFactor = 0.;')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n{ vec3 e = normalize(vViewPosition); float r = pow(1. - clamp(dot(normal, e), 0., 1.), 3.2); totalEmissiveRadiance += (vec3(1., .62, .34) * smoothstep(-.1, .8, normal.x) + vec3(.35, .55, .75) * smoothstep(.1, -.8, normal.x) * .5) * r * mix(.42, .75, uLook.y); }'); };
      m.color.setHex(tint).multiplyScalar(gain); /* black neoprene needs help under a table lamp */ this.kinds.set(id, m); } return m; }
  _set() {
    const K = this.game.assets.gear, G = this.turn, l = this.level, id = this.id; if (!K) return; const key = id + l; if (key === this.key) return; this.key = key; this.k = 0; G.clear(); G.rotation.set(0, 0, 0); G.position.set(0, 0, 0);
    if (id === 'gun') { if (!this.gun && this.src) { this.gun = new GunModel({ scene: this.src }, this.game.assets.aniso); this.gun.group.traverse((o) => { if (o.isMesh) o.castShadow = true; }); this.gun.tip.visible = false; } if (this.gun) { this.gun.setLevel(l); const m = this.gun.mats; m.wood.color.multiplyScalar(2.4); m.parts.color.setScalar(1.7); m.carbon.color.setScalar(2.6); m.carbon.emissiveMap = m.carbon.map; m.carbon.emissive.setScalar(0.9); /* made to be seen in daylight, at arm's length */ this.gun.setBands([1, 1, 1, 1]); G.add(this.gun.group, this._stand()); } }
    else {
      for (const [n, x, y, z, ry = 0, tint, look] of SETS[id](l)) { const m = new THREE.Mesh(K[n], this._mat(tint, n === 'suit' || n === 'foot' ? 1.8 : 1, look)); m.position.set(x, y, z); m.rotation.y = ry; m.castShadow = m.receiveShadow = true; G.add(m); }
      if (id === 'torch') for (const [x, y, z, r] of LENS[l]) { const c = new THREE.Color(BEAM[l]).multiplyScalar(2.2 + l), m = new THREE.Mesh((this.disc ??= lens()), new THREE.MeshBasicMaterial({ color: c, vertexColors: true })); m.position.set(x, y, z + 0.004); m.scale.setScalar(r); G.add(m); }
      if (id === 'bag') { const A = this.game.assets.models.redseabream; if (A?.lods) { this.fishMat ??= Object.assign(A.material.clone(), { metalness: 0, metalnessMap: null }); for (let i = 0; i < LOAD[l]; i++) { const m = new THREE.Mesh(A.lods[1] ?? A.lods[0], this.fishMat), a = i * 2.4; m.scale.setScalar(0.62 - i * 0.03); m.position.set(Math.cos(a) * 0.055 * +(i > 0), 0.21 + (i % 3) * 0.035, Math.sin(a) * 0.04 * +(i > 0)); m.rotation.set(Math.PI / 2 * (i % 2 ? 1 : -1) + 0.25 * Math.sin(i * 3), a, 0); m.castShadow = true; G.add(m); } } }
      if (id === 'suit') { const c = new THREE.Mesh((this.cord ??= new THREE.CylinderGeometry(0.004, 0.004, 1.2, 6).translate(0, 0.6, 0)), this._mat()); c.position.y = 0.91; G.add(c); }
    } G.scale.setScalar(SIZE[id](l));
  }
  /** Broadside and close, grip, reel and hooks of the rubbers in the lamp light, the muzzle running out of the picture: a whole gun is a stick at this size.
   *  A plain wooden rest: the butt stands on the table, a notched post carries the fore end. Drawn from the pose of the gun, both turn together. */
  _stand() {
    const g = this.gun.group; g.rotation.set(0, 0, 0); g.rotation.order = 'YXZ'; g.rotation.set(REST.tilt, -Math.PI / 2, REST.roll); g.position.set(0, 0, 0); g.updateMatrixWorld(true); const at = (z, y) => V(0, y, z).applyEuler(g.rotation), mid = at(REST.post, -0.045); g.position.set(-at(REST.mid, 0).x, -low(this.gun, g), 0); mid.add(g.position); if (this.stand) { this.stand.position.x = mid.x; return this.stand; }
    const box = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z), H = mid.y, S = (this.stand = new THREE.Mesh(mergeGeometries([box(0.036, H + 0.02, 0.016, 0, H / 2, 0.034), box(0.036, H + 0.02, 0.016, 0, H / 2, -0.034), box(0.034, 0.03, 0.054, 0, H - 0.05, 0), ...[1, -1].flatMap((k) => [box(0.36, 0.022, 0.030, 0.03, 0.011, 0.062 * k), box(0.034, 0.024, 0.17, 0.10 * k, 0.032, 0)])]), new THREE.MeshStandardMaterial({ color: 0x2c1509, roughness: 0.6 }))); S.castShadow = S.receiveShadow = true; S.position.x = mid.x; return S;
  }
  /** Soft dark patch where the thing meets the table: the lamp's own shadow is too wide to seat it. */
  _ground() { const c = (this.blob ??= new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, vertexShader: 'varying vec2 p; void main(){ p = uv * 2. - 1.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'varying vec2 p; void main(){ float r = length(p); gl_FragColor = vec4(vec3(.010, .004, .002), .85 * pow(1. - smoothstep(.0, 1., r), 1.3)); }' }))); if (!c.parent) { c.position.y = 0.0015; c.renderOrder = 2; this.g.add(c); } const s = PATCH[this.id]; c.visible = !!s; if (s) { c.scale.set(s[0], 1, s[1]); const x = this.id === 'gun' ? -0.04 : 0, r = this.turn.rotation.y; c.position.x = Math.cos(r) * x; c.position.z = -Math.sin(r) * x; } }
  update(dt) {
    const C = this.game.cook; if (!C.ready || !this.game.assets.gear) return; if (!this.on) { this.on = true; C.scene.add(this.g); if (C.n) { C.n = 0; C._dress(0); C._set(3); } C.shot = { eye: [-0.02, 0.22, 2.36], look: [-0.215, 0.115, 1.22], fov: 34 }; C._still = 3; const L = C.lampB; this.lamp ??= [L.position.clone(), L.target.position.clone(), L.intensity]; L.position.set(-0.42, 0.62, 2.05); L.target.position.set(AT.x, 0.08, AT.z); } // the table lamp swings round to light the front
    this.g.visible = true; for (const s of C.seat) s.visible = false; if (this.hot > 0) this.hot -= dt; this._set(); this.k = damp(this.k, 1, 5, dt); this.a += dt * (0.42 + (1 - this.k) * 5); const t = this.turn; t.rotation.y = this.id === 'torch' ? 0.10 + Math.sin(this.a * 0.8) * 0.75 : this.id === 'gun' ? 0.10 + Math.sin(this.a * 0.5) * 0.24 - (1 - this.k) * 0.8 : this.id === 'suit' ? Math.sin(this.a * 0.6) * 0.75 : this.id === 'fins' || this.id === 'bag' ? Math.sin(this.a * 0.6) * 0.95 : this.a; this._ground();
    t.position.y = (1 - this.k) * 0.05; t.scale.setScalar(SIZE[this.id](this.level) * (0.90 + 0.10 * this.k));
  }
  hide() { if (!this.on) return; this.on = false; this.key = ''; const C = this.game.cook; C.scene.remove(this.g); C.shot = null; if (this.lamp) { C.lampB.position.copy(this.lamp[0]); C.lampB.target.position.copy(this.lamp[1]); } for (const s of C.seat) s.visible = true; }
}
