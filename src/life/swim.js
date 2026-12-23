// Vertex-shader swimming for every creature: body wave + turn bend + jaw. One mesh, no bones, instanced.
// Sharks from scripts/blender/shark_body.py also carry aRig: jaws, gums, gills, eyes and pectorals, posed by SHARK_RIG.
import * as THREE from 'three';
import { injectWater, heldDepth } from '../gfx/water.js';

/**
 * GLSL deform in model space: +Z head, +Y up, length L centred at 0.
 * swim: x phase, y amplitude, z turn bend (rad), w jaw 0..1 (sharks) or 1 = held up by the diver (instanced fish)
 */
export const SWIM = (kind) => /* glsl */`
void swimDeform(inout vec3 p, inout vec3 n, vec4 sw, float L) {
  float t = clamp(.5 - p.z / L, 0., 1.); // 0 snout .. 1 tail
  ${kind === 'ray' ? `float w = abs(p.x) / (L * .5); float fl = sin(sw.x - w * 1.5 - t * 1.2) * sw.y * w * w; p.y += fl * L * .42; float d = cos(sw.x - w * 1.5) * sw.y * w; n = normalize(n + vec3(-sign(p.x) * d * .8, 0., 0.));`
    : kind === 'turtle' ? `float w = smoothstep(.16, .5, abs(p.x) / L); float fr = smoothstep(.62, .42, t); p.y += sin(sw.x - w * 1.1) * w * L * .26 * fr * (.3 + sw.y); p.z -= cos(sw.x) * w * L * .1 * fr * (.3 + sw.y); p.y += sin(sw.x * .5) * smoothstep(.7,1.,t) * w * L * .05;`
      : kind === 'whale' ? `float e = t * t; float a = sin(sw.x - t * 2.4) * sw.y; p.y += a * e * L * .13; float s = cos(sw.x - t * 2.4) * sw.y * e * .6; n = normalize(vec3(n.x, n.y, n.z + n.y * s)); p.x += sw.z * (t - .35) * abs(t - .35) * L * .7;`
        : kind === 'squid' ? `float fin = smoothstep(.05, .2, abs(p.x) / L) * smoothstep(.6, .1, t); p.y += sin(sw.x * 2. - p.z * 40.) * fin * L * .05; float q = smoothstep(.5, 1., t); p.xz *= mix(1., 1. - .25 * sin(sw.x), q * .5); p.y += sin(sw.x - t * 5.) * q * L * .04;`
          : `float e = ${kind === 'eel' ? '.25 + .75 * t' : kind === 'tuna' ? 'pow(t, 3.2) + .03' : kind === 'lamnid' ? '.05 + .95 * pow(t, 2.7)' : '.09 + .91 * t * t'}; float k = ${kind === 'eel' ? '11.' : kind === 'shark' ? '4.6' : kind === 'lamnid' ? '3.7' : '4.2'}; ${kind === 'lamnid' ? 'sw.x -= smoothstep(.84, .95, t) * abs(p.y) / L * 5.;' : ''} float a = sin(sw.x - t * k); float off = a * e * sw.y * L * .16; float b = sw.z * (t - .3); 
  float dx = (cos(sw.x - t * k) * k * e * sw.y * .16) + sw.z * 1.1 * (t - .3); p.x += off + b * abs(t - .3) * L * .62; float ang = atan(dx); float c = cos(ang), s = sin(ang); n = vec3(n.x * c + n.z * s, n.y, n.z * c - n.x * s);`}
}`;

const NOISE = /* glsl */`float hN(vec3 p) { /* two quadratic steps modulo a prime: exact in floats */ float h = mod(dot(p, vec3(37., 113., 271.)), 1009.); h = mod(h * (h + 17.) + dot(p, vec3(59., 31., 97.)), 1009.); return mod(h * (h + 5.), 1009.) / 1009.; }
float vN(vec3 x) { vec3 i = floor(x), f = fract(x); f *= f * (3. - 2. * f); return mix(mix(mix(hN(i), hN(i + vec3(1,0,0)), f.x), mix(hN(i + vec3(0,1,0)), hN(i + vec3(1,1,0)), f.x), f.y), mix(mix(hN(i + vec3(0,0,1)), hN(i + vec3(1,0,1)), f.x), mix(hN(i + vec3(0,1,1)), hN(i + vec3(1,1,1)), f.x), f.y), f.z); }`;
/** Open gashes across the flanks, more of them the more it has taken: ridges of a stretched noise, red inside, pale torn rim, a smear below. */
const WOUND = /* glsl */`if (uWound > .01) { vec3 q = vObj / uL; float n = vN(q * vec3(9., 9., 34.) + vN(q * 60.) * .7), r = 1. - abs(n * 2. - 1.), a = vN(q * 7. + 4.) + .25 * vN(q * 31.); float k = smoothstep(1.22 - uWound * .75, 1.32 - uWound * .75, a) * step(-.36, q.z) * step(q.z, .37); float cut = smoothstep(.86, .95, r) * k, rim = smoothstep(.70, .88, r) * k * (1. - cut), smear = smoothstep(.35, .9, r) * k; diffuseColor.rgb = mix(mix(mix(diffuseColor.rgb, vec3(.16, .02, .018), smear * .45), vec3(.42, .20, .17), rim * .6), vec3(.17, .008, .008), cut); roughnessFactor = mix(roughnessFactor, .22, cut); }`;
/** Skin grain finer than the texture, fading out before it can shimmer. */
const FINE = /* glsl */`{ vec3 q = vObj / uL * 1150.; float w = 1. - smoothstep(.25, .8, length(fwidth(q))); if (w > 0.) { float g = vN(q) * .6 + vN(q * vec3(2.3, 2.3, 1.1)) * .4 - .5; diffuseColor.rgb *= 1. + g * .55 * w; roughnessFactor = clamp(roughnessFactor + g * .22 * w, .16, 1.); } }`;

/** Must match pose() in scripts/blender/shark_body.py. aRig: x lower jaw, y gum slide (+ upper, - lower), z gill flap or -1 eyeball, w pectoral fin. */
const SHARK_RIG = /* glsl */`
uniform vec4 uJawA, uJawB, uAct; uniform vec3 uEyeC; uniform float uGrip; // uGrip: upper jaw stays out while the bite closes. hinge y, hinge z, gape, lift | slides | eye roll, gill flare, pectorals up, pectorals bank
void turnX(inout vec3 p, float a, float y, float z) { float c = cos(a), s = sin(a); vec2 d = p.yz - vec2(y, z); p.yz = vec2(d.x * c - d.y * s, d.x * s + d.y * c) + vec2(y, z); }
void sharkRig(inout vec3 p, inout vec3 n, vec4 r, float o, float L) {
  if (r.z < -.5) { float sd = sign(p.x), a = uAct.x * 1.9 * sd, c = cos(a), s = sin(a); vec3 e = uEyeC * vec3(sd, 1., 1.), d = p - e; p = e + vec3(d.x * c - d.z * s, d.y, d.x * s + d.z * c); n = vec3(n.x * c - n.z * s, n.y, n.x * s + n.z * c); }
  float k = r.y > 0. ? r.y * max(o, uGrip) : o * r.y; p.yz += (k > 0. ? vec2(-uJawB.x, uJawB.y) : vec2(-uJawB.z, -uJawB.w)) * k;
  p += n * max(r.z, 0.) * uAct.y * L * .010;
  float a = r.x * o * uJawA.z; turnX(p, a, uJawA.x, uJawA.y); turnX(n, a, 0., 0.);
  float h = -smoothstep(.23, .38, p.z / L) * o * uJawA.w; turnX(p, h, .01 * L, .3 * L); turnX(n, h, 0., 0.);
  p.y += r.w * L * .06 * (uAct.z + uAct.w * sign(p.x));
}`;
/** Per-model constants in body lengths, printed by the Blender script. */
const RIGS = { hammerhead: { hinge: [-0.017, 0.372], gape: 0.95, lift: 0.5, slide: [0.014, 0.006, 0.003, 0.003], eye: [0.1213, -0.0019, 0.4601] }, blacktip: { hinge: [-0.017, 0.374], gape: 0.98, lift: 0.28, slide: [0.012, 0.006, 0.003, 0.003], eye: [0.0421, 0.0018, 0.4174] }, megalodon: { hinge: [-0.026, 0.366], gape: 1.12, lift: 0.42, slide: [0.025, 0.01, 0.004, 0.004], eye: [0.0672, 0.0045, 0.4281] }, greatwhite: { hinge: [-0.021, 0.379], gape: 1.02, lift: 0.32, slide: [0.017, 0.008, 0.003, 0.003], eye: [0.0471, 0.0014, 0.4333] }, mako: { hinge: [-0.017, 0.38], gape: 0.95, lift: 0.28, slide: [0.012, 0.006, 0.003, 0.003], eye: [0.0361, 0.0008, 0.424] } };

export function swimMaterial(src, { kind = 'fish', L, jaw = false, instanced = false, rig = null, env = 1, color = 0xffffff, normalScale = 1, wound = false }) {
  const m = new THREE.MeshStandardMaterial({ map: src.map, normalMap: src.normalMap, roughnessMap: src.roughnessMap, roughness: src.roughnessMap ? 1 : src.roughness, metalness: 0, color, side: src.side }); m.normalScale.set(normalScale, -normalScale); // glTF maps point up the image, uv.y runs down
  const uni = { uSwim: { value: new THREE.Vector4() }, uL: { value: L }, uWound: { value: 0 }, uShade: { value: 1 } }; if (rig) { const R = RIGS[rig], S = R.slide; Object.assign(uni, { uJawA: { value: new THREE.Vector4(R.hinge[0] * L, R.hinge[1] * L, R.gape, R.lift) }, uJawB: { value: new THREE.Vector4(...S).multiplyScalar(L) }, uAct: { value: new THREE.Vector4() }, uGrip: { value: 0 }, uEyeC: { value: new THREE.Vector3(...R.eye).multiplyScalar(L) } }); } m.userData.uni = uni;
  const hook = (s) => {
    injectWater(s); Object.assign(s.uniforms, uni);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${instanced ? 'attribute vec4 aSwim; uniform float uUnder;' : 'uniform vec4 uSwim;'} uniform float uL; ${jaw ? 'attribute vec3 aJaw;' : ''} ${rig ? 'attribute vec4 aRig;' + SHARK_RIG : ''} varying vec3 vObj; ${SWIM(kind)}`);
    const def = `vec3 sP = position; vec3 sN = normal; vec4 sw = ${instanced ? 'aSwim' : 'uSwim'}; ${jaw ? 'sP += aJaw * sw.w;' : ''} ${rig ? 'sharkRig(sP, sN, aRig, sw.w, uL);' : ''} swimDeform(sP, sN, sw, uL); vObj = position;`;
    if (s.fragmentShader.includes('#include <lights_fragment_end>')) s.vertexShader = s.vertexShader.replace('#include <beginnormal_vertex>', `${def} vec3 objectNormal = sN;`).replace('#include <begin_vertex>', 'vec3 transformed = sP;').replace('#include <project_vertex>', `#include <project_vertex>\n${instanced ? heldDepth('aSwim.w') : ''}`); else s.vertexShader = s.vertexShader.replace('#include <begin_vertex>', `${def} vec3 transformed = sP;`);
    if (s.fragmentShader.includes('#include <lights_fragment_end>')) s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vObj; uniform float uWound, uL, uShade; ${wound ? NOISE : ''}`)
      .replace('#include <fog_fragment>', '#include <fog_fragment>\n gl_FragColor.rgb *= uShade;')
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n roughnessFactor = clamp(roughnessFactor * ${env > 1 ? '.75' : '1.'}, .16, 1.);${wound ? WOUND + FINE : ''}`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\n${env > 1 ? `#ifdef USE_FOG\n { float fr = pow(1. - saturate(dot(geometryNormal, geometryViewDir)), 3.); reflectedLight.indirectSpecular += radiance * diffuseColor.rgb * (${(env * 0.42).toFixed(3)} + fr * .3); reflectedLight.directSpecular += waterSun(vWPos) * uSunCol * diffuseColor.rgb * pow(saturate(dot(reflect(-geometryViewDir, geometryNormal), normalize((viewMatrix * vec4(uSunDir, 0.)).xyz))), 7.) * ${(env * 0.3).toFixed(3)}; }\n#endif` : ''}`);
  };
  m.onBeforeCompile = hook; const key = `swim${kind}${+jaw}${+instanced}${env}${+wound}${+!!rig}`; m.customProgramCacheKey = () => key;
  const d = new THREE.MeshDepthMaterial({ side: src.side }); d.onBeforeCompile = hook; d.customProgramCacheKey = () => 'd' + key; m.userData.depth = d;
  return m;
}
