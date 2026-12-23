// Everything that grows. Shapes and textures come from Blender (scripts/blender/corals.py + reef_tiles.py): one GLB with
// <kind>_lod<i> meshes and one 16-layer texture array, so the whole reef draws with two materials (solid, leaf-thin).
import * as THREE from 'three';
import { WATER, injectWater } from '../gfx/water.js';

/**
 * far: metres before it fades out · lod: switch distances for a 1 m colony · cast: lods that throw shadows · cut: leaf-thin, alpha tested
 * self: casts its own lod, because the coarser one would poke through and stripe it with its own shadow
 * tint: natural colour ranges (linear multipliers); a colony picks one, its neighbours stay close to it.
 */
const ACRO = [[1.05, 0.84, 0.56], [0.74, 0.8, 0.44], [1.25, 1.1, 0.86], [0.78, 0.62, 0.42], [1.0, 0.68, 0.66], [0.8, 0.72, 0.92]], FLESH = [[1.1, 0.92, 0.66], [0.95, 0.8, 0.84], [0.72, 0.78, 0.5], [0.8, 0.66, 0.5]], WEED = [[1, 0.92, 0.6], [0.86, 0.9, 0.52], [0.8, 0.66, 0.42]];
export const FLORA = {
  tableA: { far: 58, cast: 2, lod: [3.8, 9.5, 22], tint: ACRO.slice(0, 5) }, tableB: { far: 58, cast: 2, lod: [3.8, 9.5, 22], tint: ACRO.slice(0, 5) },
  stagA: { far: 50, cast: 2, tint: ACRO }, stagB: { far: 50, cast: 2, tint: ACRO },
  bushA: { far: 44, cast: 2, tint: ACRO }, bushB: { far: 44, cast: 2, tint: [[1.1, 0.7, 0.68], [0.95, 0.8, 0.56], [0.86, 0.66, 0.86], [0.72, 0.78, 0.48]] },
  finger: { far: 46, cast: 2, tint: [[1.05, 0.9, 0.5], [0.74, 0.7, 0.4], [0.86, 0.74, 0.8], [1.1, 0.96, 0.72]] },
  lettuce: { far: 46, cast: 2, tint: [[1.05, 0.82, 0.56], [0.7, 0.76, 0.42], [0.92, 0.7, 0.74], [0.72, 0.58, 0.44]] }, shelf: { far: 46, cast: 2, tint: [[0.95, 0.76, 0.52], [0.8, 0.68, 0.8], [0.68, 0.7, 0.46]] },
  dome: { far: 48, cast: 2, tint: [[0.68, 0.68, 0.42], [0.86, 0.68, 0.46], [0.72, 0.58, 0.46], [0.56, 0.6, 0.42]] }, lobes: { far: 52, cast: 2, tint: [[0.86, 0.72, 0.46], [0.72, 0.62, 0.66], [0.66, 0.64, 0.42], [0.92, 0.8, 0.62]] },
  tubes: { far: 44, cast: 2, tint: [[1.15, 0.8, 0.36], [0.82, 0.62, 0.72], [0.95, 0.62, 0.44], [1.0, 0.86, 0.66]] }, barrel: { far: 56, cast: 2, tint: [[0.9, 0.62, 0.48], [0.78, 0.6, 0.52]] },
  fan: { far: 46, cast: 1, cut: 1, tint: [[0.95, 0.5, 0.5], [1.05, 0.72, 0.4], [0.7, 0.44, 0.6], [1.1, 0.86, 0.62]] }, whip: { far: 46, cast: 1, cut: 1, tint: [[1.1, 0.34, 0.24], [1.15, 0.62, 0.24], [1.1, 0.9, 0.72]] },
  softtree: { far: 32, cast: 1, self: true, lod: [2.6, 7], tint: [[1.12, 0.52, 0.5], [1.12, 0.74, 0.5], [0.98, 0.62, 0.74], [1.12, 1.0, 0.92], [0.86, 0.6, 0.8]] }, leather: { far: 38, cast: 1, lod: [4.2, 13], tint: FLESH }, anemone: { far: 26, cast: 1, tint: [[1.1, 0.9, 0.66], [0.82, 0.9, 0.62], [1.0, 0.78, 0.86]] },
  kelpA: { far: 74, cast: 1, cut: 1, tint: WEED.slice(0, 2), lod: [2.4, 7] }, kelpB: { far: 74, cast: 1, cut: 1, tint: WEED.slice(0, 2), lod: [2.4, 7] },
  grass: { far: 32, cut: 1, tint: [[0.84, 0.9, 0.62], [0.96, 0.92, 0.62], [0.72, 0.82, 0.6]], lod: [6.5, 15] }, algae: { far: 26, cut: 1, tint: [[0.5, 0.54, 0.3], [0.6, 0.5, 0.32], [0.42, 0.4, 0.3], [0.56, 0.44, 0.36]], lod: [9, 20] },
  rubble: { far: 26, tint: [[1.02, 0.95, 0.9], [0.92, 0.88, 0.8], [1.0, 0.86, 0.86]], lod: [7, 1e9] },
};
const SIZE = 512, CRUST = 13, uni = { tFloraC: { value: null }, tFloraN: { value: null } };

/** Vertical strip of 16 tiles -> texture array (repeat + mips per layer, which an atlas cannot do). */
export function toArray(img, srgb, aniso, px = SIZE) {
  const n = Math.round(img.height / px), c = document.createElement('canvas'); c.width = px; c.height = px * n; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(img, 0, 0);
  const t = new THREE.DataArrayTexture(new Uint8Array(x.getImageData(0, 0, px, px * n).data.buffer), px, px, n); t.format = THREE.RGBAFormat; if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = aniso; t.needsUpdate = true; t.onUpdate = () => { t.image.data = null; t.onUpdate = null; }; return t;
}
export const FLORA_FILES = ['reef/flora_c.webp', 'reef/flora_n.webp'];
export function floraTextures(assets) { const [c, n] = FLORA_FILES.map((f) => assets.tex[f]?.image); if (c && n && !uni.tFloraC.value) { uni.tFloraC.value = toArray(c, true, assets.aniso); uni.tFloraN.value = toArray(n, false, assets.aniso); } return uni; }

// ---- shader pieces shared by corals, scanned corals and rocks
// aFade: x, y = distances where this lod takes over / hands on, z = how overgrown a rock is, or (plants) FOOT_V. The dither of two neighbours is exactly complementary.
const FADE_V = `attribute vec3 aFade; varying vec2 vFade;`, FADE_VM = `
 { float fd = distance(cameraPosition, (modelMatrix * vec4(instanceMatrix[3].xyz, 1.)).xyz); vFade = vec2(aFade.x > 0. ? (fd - aFade.x) / (aFade.x * .1) : 1., (fd - aFade.y) / (aFade.y * .1)); }`;
// aFade.z of a plant: from 1 up it stands on a thin plate, so its root spreads into a disc on the surface instead of going down; what is above 1 is the share of the sky the wreck hides from it.
const FOOT_V = 'if (aFade.z > .5 && transformed.y < 0.) { transformed.xz *= 1. + min(-transformed.y * 5., 1.); transformed.y *= .07; }';
const FADE_F = 'varying vec2 vFade; float ign(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }';
const fade = (a, b) => `{ float dn = ign(gl_FragCoord.xy) * .996 + .002; if (dn > vFade.x || dn <= vFade.y || length(vViewPosition) < ${a} + ${b} * dn) discard; }`, FADE_FM = fade('.2', '.25'), FADE_ROCK = fade('.1', '.06'), FADE_LEAF = fade('.3', '.35'); // lod crossfade; and never a face full of coral. Rock stays solid: World.collide keeps the eye out of it
export const PERTURB = `vec3 bumpUv(vec3 n, vec2 uv, vec3 t) { vec3 q0 = dFdx(-vViewPosition), q1 = dFdy(-vViewPosition); vec2 a = dFdx(uv), b = dFdy(uv); vec3 q1p = cross(q1, n), q0p = cross(n, q0), T = q1p * a.x + q0p * b.x, B = q1p * a.y + q0p * b.y; float d = max(dot(T, T), dot(B, B)); float s = d == 0. ? 0. : inversesqrt(d); return normalize(T * (t.x * s) - B * (t.y * s) + n * t.z); }`;
// The current: slow surge along z (the wall runs that way, fans stand across it) with a flutter on top. aDat.x = swing in units of 4 m.
const SWAY = `
#ifdef USE_INSTANCING
 vec3 ip = instanceMatrix[3].xyz; float isc = length(instanceMatrix[1].xyz); mat3 swM = mat3(instanceMatrix);
#else
 vec3 ip = vec3(0.); float isc = 1.; mat3 swM = mat3(1.);
#endif
 { float sw = aDat.x * 4.; float ph = uTime * .8 + ip.x * .19 + ip.z * .13; vec3 cu = vec3(.35 * sin(ph * .83 + 1.) + .22 * sin(ph * 2.3 + position.y * .8), 0., .35 + sin(ph + position.y * .16) + .3 * sin(ph * 1.9 + position.y)); cu.xz += .22 * sin(uTime * 2.1 + position.zx * 23. + position.y * 9.) * step(position.y, 2.);
 transformed += (cu * swM) / isc * sw * .30; transformed.y -= dot(cu, cu) * sw * .035; }`;

function floraMaterial(cut, msaa) {
  const m = new THREE.MeshStandardMaterial({ roughness: cut ? 0.6 : 0.82, side: cut ? THREE.DoubleSide : THREE.FrontSide }); m.alphaToCoverage = cut; m.customProgramCacheKey = () => 'flora' + +cut;
  m.onBeforeCompile = (s) => {
    injectWater(s); Object.assign(s.uniforms, uni, { uMsaa: msaa });
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nattribute vec2 aDat; attribute vec3 aCol; uniform float uTime; varying vec3 vCol; varying vec3 vTile; varying float vSky; ${FADE_V}`).replace('#include <begin_vertex>', `vec3 transformed = position; vCol = aCol; vSky = aFade.z > 1. ? 2. - aFade.z : 1.; vTile = vec3(uv * 16., floor(aDat.y * 16.)); ${SWAY} ${FOOT_V} ${FADE_VM}`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vCol; varying vec3 vTile; varying float vSky; uniform sampler2DArray tFloraC, tFloraN; uniform float uMsaa; ${FADE_F}`)
      .replace('void main() {', `${PERTURB}\nvoid main() {`)
      .replace('#include <map_fragment>', `${cut ? FADE_LEAF : FADE_FM}
 vec3 tuv = vec3(vTile.xy, floor(vTile.z + .5)); vec4 tn = texture(tFloraN, tuv);
 ${cut ? `{ vec2 tx = vTile.xy * ${SIZE}.; vec2 a = dFdx(tx), b = dFdy(tx); float lv = max(0., .5 * log2(max(dot(a, a), dot(b, b)))); float raw = tn.b, al = raw * (1. + lv * .3); al = clamp((al - .5) / max(fwidth(al), 1e-3) + .5, 0., 1.); al = mix(al, min(1., raw * 1.35), smoothstep(.6, 2.2, lv) * uMsaa); if (al < mix(.5, .1, uMsaa)) discard; diffuseColor.a = al; } // holes keep their share of light when they get smaller than a pixel` : ''}
 diffuseColor.rgb *= texture(tFloraC, tuv).rgb * vCol * 2.9;${cut ? '' : '\n #if defined( USE_COLOR ) || defined( USE_INSTANCING_COLOR )\n if (tuv.z > 11.5 && tuv.z < 12.5) diffuseColor.rgb *= mix(vec3(1.), vec3(dot(vColor.rgb, vec3(.33))) / max(vColor.rgb, vec3(.05)), .6); // watery stalks stay pale, the polyps carry the colour\n #endif'}`)
      .replace('#include <normal_fragment_maps>', `vec2 txy = tn.xy * 2. - 1.; normal = bumpUv(normal, vTile.xy, vec3(txy${cut ? ' * faceDirection' : ''}, sqrt(max(.04, 1. - dot(txy, txy)))));`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
 #ifdef USE_FOG
 { float ly = tuv.z; float thin = ly > 7.5 && ly < 10.5 ? .85 : ly > 10.5 && ly < 12.5 ? .28 : ${cut ? '.35' : 'ly > 3.5 && ly < 4.5 ? .55 : ly > 1.5 && ly < 2.5 ? .3 : .05'}; vec3 wn = transformNormalByInverseViewMatrix(normal, viewMatrix); reflectedLight.directDiffuse += diffuseColor.rgb * (diffuseColor.rgb * .6 + .2) * waterSun(vWPos) * uSunCol * (max(-dot(wn, uSunDir), 0.) * .8 + .2) * thin * 1.1 * vSky;
 reflectedLight.indirectDiffuse += diffuseColor.rgb * waterDown(max(0., -vWPos.y)) * uSunCol * .16 * pow(.5 - .5 * wn.y, 1.5); } // light through living tissue (a coral plate is a few mm thick), and the glow of lit sand on whatever faces down
 #endif
 reflectedLight.indirectDiffuse *= vSky; reflectedLight.indirectSpecular *= vSky; // in the lee of a plate`);
  };
  return m;
}
/** Shadows of nets and leaves need the same sway and the same holes. */
function floraDepth() {
  const d = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide }); d.customProgramCacheKey = () => 'floraD';
  d.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uni, { uTime: WATER.uTime });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aDat; uniform float uTime; varying vec3 vTile;').replace('#include <begin_vertex>', `vec3 transformed = position; vTile = vec3(uv * 16., floor(aDat.y * 16.)); ${SWAY}`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vTile; uniform sampler2DArray tFloraN;').replace('#include <map_fragment>', 'if (texture(tFloraN, vec3(vTile.xy, floor(vTile.z + .5))).b < .42) discard;');
  };
  return d;
}

export const CRUST_PARS = `uniform sampler2DArray tFloraC, tFloraN;
float ch(vec3 p){ p = fract(p * .3183 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); } float cn(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f); return mix(mix(mix(ch(i), ch(i + vec3(1,0,0)), f.x), mix(ch(i + vec3(0,1,0)), ch(i + vec3(1,1,0)), f.x), f.y), mix(mix(ch(i + vec3(0,0,1)), ch(i + vec3(1,0,1)), f.x), mix(ch(i + vec3(0,1,1)), ch(i + vec3(1,1,1)), f.x), f.y), f.z); }
// Living crust at a world position, projected along the strongest axis (seams hide in the noise). n: bump to add to the world normal.
vec3 crustAt(vec3 p, vec3 N, float sc, out vec3 n) { vec3 w = pow(abs(N), vec3(6.)); w /= w.x + w.y + w.z; vec3 a = vec3(p.zy * sc, ${CRUST}.), b = vec3(p.xz * sc, ${CRUST}.), c = vec3(p.xy * sc, ${CRUST}.); vec2 x = texture(tFloraN, a).xy * 2. - 1., y = texture(tFloraN, b).xy * 2. - 1., z = texture(tFloraN, c).xy * 2. - 1.; n = vec3(0., -x.y, x.x) * w.x + vec3(y.x, 0., -y.y) * w.y + vec3(z.x, -z.y, 0.) * w.z; return texture(tFloraC, a).rgb * w.x + texture(tFloraC, b).rgb * w.y + texture(tFloraC, c).rgb * w.z; }`;

/** Scanned corals and boulders: same crossfade; rocks also wear crust (aFade.z). */
export function scanMaterial(src, rock) {
  const m = new THREE.MeshStandardMaterial({ map: src.map, normalMap: src.normalMap, roughness: rock ? 0.9 : 0.8, metalness: 0 }); const key = `scan${+rock}`; m.customProgramCacheKey = () => key;
  m.onBeforeCompile = (s) => {
    injectWater(s); Object.assign(s.uniforms, uni); s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${FADE_V} ${rock ? 'varying float vOver;' : ''}`).replace('#include <begin_vertex>', `#include <begin_vertex>${FADE_VM} ${rock ? 'vOver = aFade.z;' : ''}`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${FADE_F} ${rock ? `varying float vOver; ${CRUST_PARS}` : ''}`).replace('#include <map_fragment>', `${rock ? FADE_ROCK : FADE_FM}\n#include <map_fragment>`);
    if (rock) s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
 { vec3 wn = transformNormalByInverseViewMatrix(normal, viewMatrix), cb; vec3 cc = crustAt(vWPos, transformNormalByInverseViewMatrix(nonPerturbedNormal, viewMatrix), .55, cb); float k = cn(vWPos * .9) * .6 + cn(vWPos * 2.7) * .4; k = smoothstep(.62, .40, k + (1. - vOver) * .75 - .10 * wn.y);
 float old = dot(diffuseColor.rgb, vec3(.33)); diffuseColor.rgb *= mix(vec3(1.), vec3(.74, .71, .56), vOver) / (1. + max(0., old - .22) * 1.6); // turf and silt: no stone stays white down here
 diffuseColor.rgb = mix(diffuseColor.rgb, cc * (.75 + 1.1 * old) * (.75 + .5 * cn(vWPos * .37)), k); wn = normalize(wn + cb * k * .9); normal = normalize((viewMatrix * vec4(wn, 0.)).xyz); }`);
  };
  return m;
}

/** Concatenate one attribute; stays packed when every lod is quantized alike, else becomes float. */
function join(A, n) {
  const a = A[0], z = a.itemSize, packed = A.every((q) => q.array.constructor === a.array.constructor && q.normalized === a.normalized && q.itemSize === z), out = new THREE.BufferAttribute(packed ? new a.array.constructor(n * z) : new Float32Array(n * z), z, packed && a.normalized); let o = 0;
  for (const q of A) { for (let i = 0; i < q.count; i++) for (let c = 0; c < z; c++) out.setComponent(o + i, c, q.getComponent(i, c)); o += q.count; } return out;
}
/** All lods in one set of buffers, one geometry (= draw range) each: the shadow pass can then borrow the next coarser range. */
export function lodSet(src, self) {
  const all = new THREE.BufferGeometry(); let nv = 0; const ix = []; for (const g of src) { for (let i = 0, I = g.index.array; i < I.length; i++) ix.push(I[i] + nv); nv += g.attributes.position.count; } all.setIndex(new THREE.BufferAttribute(new Uint32Array(ix), 1)); for (const k in src[0].attributes) all.setAttribute(k, join(src.map((g) => g.attributes[k]), nv));
  let at = 0; const R = src.map((g) => { const r = [at, g.index.count]; at += g.index.count; return r; });
  const bs = src[0].boundingSphere ?? (src[0].computeBoundingSphere(), src[0].boundingSphere);
  return R.map((r, i) => { const g = new THREE.BufferGeometry(); for (const k in all.attributes) g.setAttribute(k, all.attributes[k]); g.setIndex(all.index); g.setDrawRange(...r); g.boundingSphere = bs; g.userData = { own: r, shadow: R[self ? i : Math.min(R.length - 1, i + 1)] }; return g; });
}
/** The two reef materials plus geometry per kind. Headless runs (sim.mjs) have no pack and get boxes. */
export function buildFlora(assets, quality) {
  const pack = assets.packs?.flora, box = pack ? null : new THREE.BoxGeometry(1, 1, 1), msaa = { value: 1 }; floraTextures(assets);
  const hard = floraMaterial(false, msaa), cut = floraMaterial(true, msaa), depth = floraDepth(), kinds = {}; void quality;
  for (const k in FLORA) { const g = []; for (let i = 0; pack?.[`${k}_lod${i}`]; i++) g.push(pack[`${k}_lod${i}`]); kinds[k] = { lods: lodSet(g.length ? g : [box], FLORA[k].self), mat: FLORA[k].cut ? cut : hard, depth: FLORA[k].cut ? depth : undefined, ...FLORA[k] }; }
  return { kinds, msaa };
}
