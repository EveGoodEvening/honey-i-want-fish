// The trench of day 6 (scripts/blender/deep.py): whale fall, black smokers, basalt. The stack and the smoke carry the scale up to where the megalodon is fought; it swims round the rock (World.keep).
import * as THREE from 'three';
import { WATER, WATER_PARS } from '../gfx/water.js';
import { hulkMaterial } from './wreck.js';
import DATA from './deep.json' with { type: 'json' };

export const DEEP = DATA;

/** Mineral smoke from every vent mouth: puffs that rise, swell, lean with the current and thin out; the lowest ones are lit by the heat of the throat. */
function smoke(x, y, z) {
  const A = [], B = [], n = 30, r = (() => { let s = 11; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();
  for (const [mx, my, mz, w] of DATA.mouths) for (let i = 0; i < n; i++) { A.push(x + mx, y + my, z + mz, w); B.push(i / n, r() * 6.283, r(), 0.7 + r() * 0.6); }
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute('iA', new THREE.InstancedBufferAttribute(new Float32Array(A), 4)); g.setAttribute('iB', new THREE.InstancedBufferAttribute(new Float32Array(B), 4)); g.instanceCount = A.length / 4;
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: { ...WATER },
    vertexShader: `attribute vec4 iA, iB; uniform float uTime; varying vec3 vP; varying vec2 vQ; varying vec3 vK; void main(){ float t = fract(iB.x + uTime * .028), h = 38. * iA.w / .5 * t * (1.25 - .35 * t); vec3 p = iA.xyz + vec3(0., h, 0.); float a = iB.y + uTime * .12;
 p.xz += vec2(sin(h * .32 - uTime * .35 + iB.y * .15), cos(h * .27 - uTime * .3)) * (.10 + h * .055) + vec2(.10, .22) * h * t; float s = iA.w * (.9 + 7.5 * pow(t, .75)) * iB.w; vK = vec3(t, iB.z, h); vec2 q = mat2(cos(a), sin(a), -sin(a), cos(a)) * position.xy; vQ = position.xy; vec4 v = viewMatrix * vec4(p, 1.); v.xy += q * s; vP = (vec4(v.xyz - viewMatrix[3].xyz, 0.) * viewMatrix).xyz; gl_Position = projectionMatrix * v; }`,
    fragmentShader: `precision highp float; ${WATER_PARS} varying vec3 vP; varying vec2 vQ; varying vec3 vK; float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); } float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), f.x), f.y); }
void main(){ float r = length(vQ), n = n2(vQ * 2.1 + vK.y * 40.) * .6 + n2(vQ * 4.7 + vK.y * 70.) * .4, a = smoothstep(1., .25, r + (n - .5) * .75) * (.35 + .8 * n) * mix(.95, .24, pow(vK.x, .7)) * smoothstep(1., .72, vK.x) * smoothstep(0., .02, vK.x); if (a < .004) discard;
 vec3 e = vP - cameraPosition; float d = length(e); e /= d; a *= smoothstep(.4, 2.5, d); float dep = max(0., -vP.y); vec3 c = vec3(.34, .36, .37) * uAmb * waterDown(dep) * 3.14 * (.6 + .7 * n); c += vec3(1., .26, .05) * .16 * exp(-vK.z * 1.6) * (.75 + .25 * sin(uTime * 3.1 + vK.y * 9.)); if (uTorch > 0.) { vec3 q = vP - uTorchPos; float l = length(q); c += vec3(.05) * uTorch * .02 * smoothstep(.86, .98, dot(q / l, uTorchDir)) * exp(-uC * l) / (l * l * .08 + 1.); }
 vec3 T, L = waterScatter(e, -cameraPosition.y, d, T); gl_FragColor = vec4((c * T + L) * a, a) * uUnder; }` });
  const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.renderOrder = 2; return o;
}

/** Detail by the distance to the axis of a stack: from its head to the middle of it are thirty metres of water, and the head is what the diver looks at. */
class Tall extends THREE.LOD {
  update(cam) { const m = this.matrixWorld.elements, y = m[13], b = this.levels[0].object.geometry.boundingBox; m[13] = Math.min(y + b.max.y - 4, Math.max(y + b.min.y, cam.matrixWorld.elements[13])); super.update(cam); m[13] = y; }
}

export function buildDeep(world, x, y, z) {
  const A = world.game.assets, P = A.packs?.deep; if (!P) return; const mat = (world.hulk ??= hulkMaterial(A)), G = (world.deep = new THREE.Group()); world.scene.add(G);
  for (const k of ['bones', 'vents', 'columns', 'southwall', 'northwall']) { const tall = k[0] !== 'b' && k[0] !== 'v', L = tall ? new Tall() : new THREE.LOD(), c = P[`${k}_lod0`].boundingSphere.center.clone(); for (let i = 0; i < 3; i++) { const g = P[`${k}_lod${i}`]; g.translate(-c.x, -c.y, -c.z); g.computeBoundingSphere(); g.computeBoundingBox(); const m = new THREE.Mesh(g, mat); m.castShadow = m.receiveShadow = true; L.addLevel(m, tall ? [0, 22, 46][i] : [0, 26, 50][i]); } L.position.set(x + c.x, y + c.y, z + c.z); G.add(L); }
  G.add(smoke(x, y, z)); G.position.y = 0; world.deepAt = [x, z];
}
