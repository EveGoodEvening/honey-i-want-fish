// The participating medium. Patches three's fog + light chunks once so every built-in material gets
// per-channel absorption, caustics, underwater ambient light, water reflections and in-scatter.
import * as THREE from 'three';

export const WATER = {
  uK: { value: new THREE.Vector3(0.072, 0.03, 0.022) }, // downwelling attenuation /m
  uC: { value: new THREE.Vector3(0.115, 0.06, 0.05) }, // beam attenuation /m
  uScat: { value: new THREE.Vector3(0.012, 0.05, 0.062) }, // ambient in-scatter radiance/m just under the surface
  uSunScat: { value: new THREE.Vector3(0.02, 0.03, 0.03) }, // extra glow towards the sun
  uAmb: { value: new THREE.Vector3(0.5, 0.95, 1.1) }, // ambient irradiance from above, at the surface
  uSkyAmb: { value: new THREE.Vector3(1, 1.05, 1.2) }, // ambient irradiance in air
  uSunDir: { value: new THREE.Vector3(0.3, 0.9, 0.2) }, // towards the sun, refracted
  uSunDirAir: { value: new THREE.Vector3(0.3, 0.8, 0.2) },
  uSunCol: { value: new THREE.Vector3(3, 2.9, 2.7) },
  uHaze: { value: new THREE.Vector4(0.7, 0.8, 0.95, 0.0009) }, // air haze colour + density
  uTime: { value: 0 },
  uCaustic: { value: null },
  uCausticAmt: { value: 1 },
  uUnder: { value: 1 },
  uSea: { value: 0 }, // height below which things are lit and veiled as submerged: 0 under water; far down when the eye is above, where the opaque surface hides what is really below (Game._render)
  uTorchPos: { value: new THREE.Vector3() },
  uTorchDir: { value: new THREE.Vector3(0, 0, -1) },
  uTorch: { value: 0 }, // radiant intensity; 0 = off
  uDeepLight: { value: 0 }, // floor on visible light in the abyss (eye adaptation / bioluminescent glow)
};
export const CAUSTIC_TILE = 19;
/** Depth range kept for what the diver holds (0.06-0.063 m, where the world never is), so rock and coral cannot cut through the gun. Only the depth
 *  value moves, not the picture. Head above water: real depth, the surface must hide what hangs below it. Post.js undoes it (viewPos). */
export const HELD = 0.05;
export const heldDepth = (on = '1.') => `gl_Position.z = mix(-gl_Position.w, gl_Position.z, mix(1., ${HELD}, (${on}) * step(.5, uUnder)));`;

export const WATER_PARS = /* glsl */`
uniform vec3 uK, uC, uScat, uSunScat, uAmb, uSkyAmb, uSunDir, uSunDirAir, uSunCol, uTorchPos, uTorchDir;
uniform vec4 uHaze; uniform float uTime, uCausticAmt, uUnder, uTorch, uDeepLight, uSea; uniform sampler2D uCaustic;
vec3 waterDown(float d) { return exp(-uK * d) + vec3(0.25, 0.8, 1.0) * uDeepLight; }
vec3 waterCaustic(vec3 p, float d) {
  vec2 q = (p.xz + uSunDir.xz / max(uSunDir.y, 0.25) * d) / ${CAUSTIC_TILE}.0;
  // Two nets of unrelated size, each bent by a slow warp. A thread shines where both agree and fades where they do not, so no closed honeycomb
  // survives: broken filaments that blur with depth and gather in patches of swell. lod counts from a 256 px net, so quality levels look alike.
  vec2 w = vec2(sin(q.y * 7.1 + uTime * 0.23) + sin(q.x * 3.3 - uTime * 0.13), cos(q.x * 6.3 - uTime * 0.19) + sin(q.y * 2.9 + uTime * 0.11)) * 0.045;
  float lod = log2(float(textureSize(uCaustic, 0).x) / 256.0) + 0.7 + d * 0.13; vec2 o = uSunDir.xz * 0.0008, a = (q + w) * 2.6, b = vec2(q.y * 0.83 - q.x * 0.56 - w.y, -q.x * 0.83 - q.y * 0.56 - w.x) * 1.83 + 0.37;
  float n0 = textureLod(uCaustic, a - o, lod).r, n1 = textureLod(uCaustic, a + o, lod).r, m = textureLod(uCaustic, b, lod).r;
  float swell = smoothstep(0.7, 1.35, textureLod(uCaustic, q * 0.31 + w * 0.5, 3.6).r);
  vec3 c = vec3(n0, (n0 + n1) * 0.5, n1); c = mix((c + m) * 0.5, c * m, 0.6); c = c * 1.45 / (1.0 + 0.45 * c); // shoulder: threads glow, never burn
  c = 1.0 + (c - 0.95) * (0.28 + 0.62 * swell);
  return mix(vec3(1.0), max(c, 0.4), uCausticAmt * smoothstep(0.0, 1.5, d) * exp(-d * 0.05));
}
// Sunlight reaching p (multiplier on the sun colour).
vec3 waterSun(vec3 p) { float d = -p.y; if (d <= 0.0) return vec3(1.0); return waterDown(d / max(uSunDir.y, 0.35)) * waterCaustic(p, d) * 0.92; }
// In-scatter along a ray from depth d0, direction dir, length s: closed form of exp(-C s) exp(-K depth(s)).
vec3 waterScatter(vec3 dir, float d0, float s, out vec3 T) {
  T = exp(-uC * s);
  vec3 k = max(uC - uK * dir.y, vec3(0.006));
  float mu = dot(dir, uSunDir); float ph = pow(max(mu, 0.0), 6.0) * 1.1 + pow(max(mu, 0.0), 40.0) * 1.1;
  vec3 src = uScat * (0.72 + 0.28 * dir.y) + uSunScat * ph;
  return src * waterDown(max(d0, 0.0)) * (1.0 - exp(-k * s)) / k;
}
vec3 waterEnv(vec3 dir, float d) { vec3 T; vec3 c = waterScatter(dir, d, 60.0, T); float up = smoothstep(0.55, 0.85, dir.y); return c + uAmb * waterDown(d) * up * 0.55; }
vec3 waterAmbient(vec3 n, float d) {
  float u = n.y * 0.5 + 0.5; vec3 side = vec3(0.30, 0.52, 0.62), below = vec3(0.16, 0.17, 0.15);
  return uAmb * waterDown(d) * mix(mix(below, side, smoothstep(0.0, 0.5, u)), vec3(1.0), smoothstep(0.4, 1.0, u)) * 3.14159;
}
`;

const C = THREE.ShaderChunk;
C.fog_pars_vertex = '#ifdef USE_FOG\n varying vec3 vWPos;\n#endif\n';
C.fog_vertex = '#ifdef USE_FOG\n vWPos = (vec4(mvPosition.xyz - viewMatrix[3].xyz, 0.0) * viewMatrix).xyz;\n#endif\n';
C.fog_pars_fragment = `#ifdef USE_FOG\n varying vec3 vWPos;\n ${WATER_PARS}\n#endif\n`;
C.fog_fragment = /* glsl */`
#ifdef USE_FOG
{ vec3 wd = vWPos - cameraPosition; float ws = length(wd); wd /= max(ws, 1e-4);
  if (uUnder > 0.5) {
    float lv = max(0.0, cameraPosition.y + 0.15); if (vWPos.y > lv) { ws *= (lv - cameraPosition.y) / (vWPos.y - cameraPosition.y); } // only the wet part of the way; under a crest the eye is above y = 0
    vec3 wT; vec3 wL = waterScatter(wd, -cameraPosition.y, ws, wT);
    #ifdef ADDITIVE_FOG
      gl_FragColor.rgb *= wT;
    #else
      gl_FragColor.rgb = gl_FragColor.rgb * wT + wL;
    #endif
  } else {
    float h = 1.0 - exp(-uHaze.w * ws);
    if (vWPos.y < uSea) { vec3 wT = exp(-uC * min(ws, (uSea - vWPos.y) / max(-wd.y, 0.12)) * 1.6); gl_FragColor.rgb = gl_FragColor.rgb * wT + uScat / uC * (1.0 - wT) * 0.6; }
    gl_FragColor.rgb = mix(gl_FragColor.rgb, uHaze.rgb, h);
  }
}
#endif
`;
{
  let s = C.lights_fragment_begin;
  const at = s.indexOf('#if ( NUM_DIR_LIGHTS > 0 )'); const head = s.slice(0, at), tail = s.slice(at);
  const re = 'RE_Direct( directLight, geometryPosition';
  s = head.replace(/(getSpotLightInfo\( spotLight, geometryPosition, directLight \);)/, '$1\n#ifdef USE_FOG\n directLight.color *= exp(-uC * length(spotLight.position - geometryPosition) * 0.8 * step(vWPos.y, 0.0));\n#endif\n')
    + tail.replace(re, '#ifdef USE_FOG\n directLight.color *= waterSun(vWPos - vec3(0., uSea, 0.));\n#endif\n' + re);
  s += /* glsl */`
#if defined( RE_IndirectDiffuse ) && defined( USE_FOG )
  vec3 wN = transformNormalByInverseViewMatrix( geometryNormal, viewMatrix );
  float wDepth = max(0.0, uSea - vWPos.y);
  irradiance += vWPos.y < uSea ? waterAmbient(wN, wDepth) : uSkyAmb * (0.62 + 0.38 * wN.y) * 3.14159;
  #if defined( RE_IndirectSpecular ) && defined( STANDARD )
    vec3 wR = transformNormalByInverseViewMatrix( normalize(mix(reflect(-geometryViewDir, geometryNormal), geometryNormal, material.roughness * material.roughness)), viewMatrix );
    radiance += vWPos.y < uSea ? waterEnv(wR, wDepth) : uSkyAmb * mix(0.35, 1.1, smoothstep(-0.2, 0.4, wR.y));
  #endif
#endif
`;
  C.lights_fragment_begin = s;
}

export function injectWater(shader) { for (const k in WATER) shader.uniforms[k] = WATER[k]; }
// Default hook of every material: share the medium uniforms by reference. Own hooks must call injectWater.
THREE.Material.prototype.onBeforeCompile = function injectShared(shader) { injectWater(shader); };

/** Refracts the direction towards the sun into the water. */
export function refractSun(air, out) { const n = 1 / 1.333; out.set(air.x * n, 0, air.z * n); out.y = Math.sqrt(Math.max(0.05, 1 - out.x * out.x - out.z * out.z)); return out.normalize(); }

/** Animated tiling caustics: refract a grid of rays through a periodic wave field, brightness = area ratio. */
export class Caustics {
  constructor(renderer, size = 512, grid = 180) {
    this.renderer = renderer;
    this.rt = new THREE.WebGLRenderTarget(size, size, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: 4 });
    const waves = []; let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    for (let i = 0; i < 16; i++) { const a = rnd() * Math.PI * 2, m = 2.2 + rnd() * rnd() * 9; const kx = Math.round(Math.cos(a) * m), kz = Math.round(Math.sin(a) * m); if (!kx && !kz) continue; const k = Math.hypot(kx, kz) * 2 * Math.PI / CAUSTIC_TILE; waves.push([kx, kz, Math.sqrt(9.81 * k) * 0.8, 0.52 / (k * k + 1.4)]); }
    const g = new THREE.PlaneGeometry(1.3, 1.3, grid, grid); g.translate(0.5, 0.5, 0);
    this.mat = new THREE.ShaderMaterial({
      uniforms: { t: { value: 0 }, focus: { value: 1 } }, depthTest: false, depthWrite: false, transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, side: THREE.DoubleSide,
      vertexShader: `uniform float t, focus; varying vec2 a, b; void main(){ vec2 p = position.xy; vec2 g = vec2(0.); ${waves.map(([x, z, w, h], i) => `{ vec2 k = vec2(${x}.,${z}.); g += k * cos(6.28318530718*dot(k,p) - ${w.toFixed(4)}*t + ${(i * 1.7).toFixed(2)}) * ${(h * 0.022).toFixed(5)}; }`).join('\n')} a = p; b = p - g * focus; gl_Position = vec4(b * 2. - 1., 0., 1.); }`,
      fragmentShader: `varying vec2 a, b; void main(){ float o = abs(dFdx(a.x)*dFdy(a.y) - dFdx(a.y)*dFdy(a.x)), n = abs(dFdx(b.x)*dFdy(b.y) - dFdx(b.y)*dFdy(b.x)); gl_FragColor = vec4(min(o / max(n, 1e-9), 14.), 0., 0., 1.); }`,
    });
    this.scene = new THREE.Scene(); const m = new THREE.Mesh(g, this.mat); m.frustumCulled = false; this.scene.add(m); this.cam = new THREE.OrthographicCamera(); WATER.uCaustic.value = this.rt.texture;
  }

  update(t) {
    const r = this.renderer, prev = r.getRenderTarget(), ac = r.autoClear, cc = r.getClearColor(new THREE.Color()), ca = r.getClearAlpha();
    this.mat.uniforms.t.value = t; r.setRenderTarget(this.rt); r.setClearColor(0, 1); r.autoClear = true; r.render(this.scene, this.cam); r.setRenderTarget(prev); r.setClearColor(cc, ca); r.autoClear = ac;
  }
}
