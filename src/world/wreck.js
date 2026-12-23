// The wreck (scripts/blender/wreck.py): what it looks like, what you bump into, the light that falls into it.
import * as THREE from 'three';
import { WATER, WATER_PARS, injectWater } from '../gfx/water.js';
import { CRUST_PARS, PERTURB, floraTextures, toArray } from './flora.js';
import DATA from './wreck.json' with { type: 'json' };

export const WRECK = DATA;
export const WRECK_FILES = ['props/wreck_c.webp', 'props/wreck_n.webp'];

/**
 * Thin walls as world-space triangles in a 1 m grid. A query looks at one cell: triangles are filed in every cell they come within PAD of.
 * Plates have no inside, so whatever touches one is pushed back to the side it is on.
 */
const PAD = 0.75, v0 = new THREE.Vector3();
export class Walls {
  constructor({ v, f }, x, y, z) {
    const n = f.length / 3, T = (this.T = new Float32Array(n * 9)), lo = (this.lo = [1e9, 1e9, 1e9]), hi = (this.hi = [-1e9, -1e9, -1e9]), o = [x, y, z];
    for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) for (let c = 0; c < 3; c++) { const q = v[f[i * 3 + k] * 3 + c] / 100 + o[c]; T[i * 9 + k * 3 + c] = q; lo[c] = Math.min(lo[c], q - PAD); hi[c] = Math.max(hi[c], q + PAD); }
    const N = (this.N = lo.map((a, c) => Math.ceil(hi[c] - a))), cells = Array.from({ length: N[0] * N[1] * N[2] }, () => []);
    for (let i = 0; i < n; i++) {
      const a = [0, 1, 2].map((c) => Math.min(T[i * 9 + c], T[i * 9 + 3 + c], T[i * 9 + 6 + c]) - PAD - lo[c]), b = [0, 1, 2].map((c) => Math.max(T[i * 9 + c], T[i * 9 + 3 + c], T[i * 9 + 6 + c]) + PAD - lo[c]);
      for (let p = Math.max(0, a[0] | 0); p <= Math.min(N[0] - 1, b[0]); p++) for (let q = Math.max(0, a[1] | 0); q <= Math.min(N[1] - 1, b[1]); q++) for (let r = Math.max(0, a[2] | 0); r <= Math.min(N[2] - 1, b[2]); r++) { this._near(i, lo[0] + p + 0.5, lo[1] + q + 0.5, lo[2] + r + 0.5); if (this.d2 < (PAD + 0.867) ** 2) cells[(p * N[1] + q) * N[2] + r].push(i); }
    }
    this.at = new Uint32Array(cells.length + 1); cells.forEach((c, i) => { this.at[i + 1] = this.at[i] + c.length; }); this.ix = Uint16Array.from(cells.flat()); this.count = n;
  }
  _cell(x, y, z) { const { lo, hi, N } = this; if (x <= lo[0] || y <= lo[1] || z <= lo[2] || x >= hi[0] || y >= hi[1] || z >= hi[2]) return -1; return (Math.min(N[0] - 1, (x - lo[0]) | 0) * N[1] + Math.min(N[1] - 1, (y - lo[1]) | 0)) * N[2] + Math.min(N[2] - 1, (z - lo[2]) | 0); }
  /** Nearest point of triangle i to a point -> this.cx.. and this.d2 (Ericson, Real-Time Collision Detection 5.1.5). */
  _near(i, px, py, pz) {
    const T = this.T, o = i * 9, ax = T[o], ay = T[o + 1], az = T[o + 2], bx = T[o + 3] - ax, by = T[o + 4] - ay, bz = T[o + 5] - az, cx = T[o + 6] - ax, cy = T[o + 7] - ay, cz = T[o + 8] - az, x = px - ax, y = py - ay, z = pz - az; let u = 0, w = 0;
    const d1 = bx * x + by * y + bz * z, d2 = cx * x + cy * y + cz * z;
    if (d1 > 0 || d2 > 0) {
      const bb = bx * bx + by * by + bz * bz, cc = cx * cx + cy * cy + cz * cz, bc = bx * cx + by * cy + bz * cz, d3 = d1 - bb, d4 = d2 - bc, d5 = d1 - bc, d6 = d2 - cc;
      if (d3 >= 0 && d4 <= d3) u = 1; else if (d6 >= 0 && d5 <= d6) w = 1; else { const vc = d1 * d4 - d3 * d2, vb = d5 * d2 - d1 * d6, va = d3 * d6 - d5 * d4; if (vc <= 0 && d1 >= 0 && d3 <= 0) u = d1 / (d1 - d3); else if (vb <= 0 && d2 >= 0 && d6 <= 0) w = d2 / (d2 - d6); else if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { w = (d4 - d3) / (d4 - d3 + (d5 - d6)); u = 1 - w; } else { const k = 1 / (va + vb + vc); u = vb * k; w = vc * k; } }
    }
    this.cx = ax + bx * u + cx * w; this.cy = ay + by * u + cy * w; this.cz = az + bz * u + cz * w; const ex = px - this.cx, ey = py - this.cy, ez = pz - this.cz; this.d2 = ex * ex + ey * ey + ez * ez;
  }
  collide(p, r) {
    const c = this._cell(p.x, p.y, p.z); if (c < 0) return false; let hit = false; r = Math.min(r, PAD);
    for (let j = this.at[c]; j < this.at[c + 1]; j++) { this._near(this.ix[j], p.x, p.y, p.z); if (this.d2 >= r * r || this.d2 < 1e-9) continue; const d = Math.sqrt(this.d2), k = (r - d) / d; p.x += (p.x - this.cx) * k; p.y += (p.y - this.cy) * k; p.z += (p.z - this.cz) * k; hit = true; }
    return hit;
  }
  near(p, m) { const { lo, hi } = this; return p.x > lo[0] - m && p.x < hi[0] + m && p.y > lo[1] - m && p.y < hi[1] + m && p.z > lo[2] - m && p.z < hi[2] + m; }
  /** First wall along a segment, 0..1, or -1. Exact, however long the segment. */
  ray(a, b) {
    const { lo, hi, T } = this; let t0 = 0, t1 = 1; for (let c = 0; c < 3; c++) { const o = a.getComponent(c), d = b.getComponent(c) - o; if (Math.abs(d) < 1e-9) { if (o < lo[c] || o > hi[c]) return -1; continue; } const p = (lo[c] - o) / d, q = (hi[c] - o) / d; t0 = Math.max(t0, Math.min(p, q)); t1 = Math.min(t1, Math.max(p, q)); } if (t0 > t1) return -1;
    const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, short = dx * dx + dy * dy + dz * dz < 1.9 ? this._cell(a.x + dx / 2, a.y + dy / 2, a.z + dz / 2) : -1, n = short < 0 ? this.count : this.at[short + 1]; let best = 2; // a segment shorter than 2 PAD lies inside the reach of the cell round its middle
    for (let j = short < 0 ? 0 : this.at[short]; j < n; j++) {
      const o = (short < 0 ? j : this.ix[j]) * 9, ax = T[o], ay = T[o + 1], az = T[o + 2], ex = T[o + 3] - ax, ey = T[o + 4] - ay, ez = T[o + 5] - az, fx = T[o + 6] - ax, fy = T[o + 7] - ay, fz = T[o + 8] - az, px = dy * fz - dz * fy, py = dz * fx - dx * fz, pz = dx * fy - dy * fx, det = ex * px + ey * py + ez * pz; if (Math.abs(det) < 1e-9) continue;
      const k = 1 / det, sx = a.x - ax, sy = a.y - ay, sz = a.z - az, u = (sx * px + sy * py + sz * pz) * k; if (u < 0 || u > 1) continue; const qx = sy * ez - sz * ey, qy = sz * ex - sx * ez, qz = sx * ey - sy * ex, w = (dx * qx + dy * qy + dz * qz) * k; if (w < 0 || u + w > 1) continue; const t = (fx * qx + fy * qy + fz * qz) * k; if (t >= 0 && t < best) best = t;
    }
    return best <= 1 ? best : -1;
  }
  /** Is there a wall within R of the column over (x, z), up to y? For placement only. */
  crowded(x, z, R, y) { const T = this.T; for (let i = 0; i < T.length; i += 3) if (T[i + 1] < y && (T[i] - x) ** 2 + (T[i + 2] - z) ** 2 < R * R) return true; return false; }
}

const uni = { tWreckC: { value: null }, tWreckN: { value: null } };
function textures(A) { const [c, n] = WRECK_FILES.map((f) => A.tex[f]?.image); if (c && n && !uni.tWreckC.value) { uni.tWreckC.value = toArray(c, true, A.aniso, 1024); uni.tWreckN.value = toArray(n, false, A.aniso, 1024); } return uni; }

/** Share of the sky the sand under the wreck still sees, baked by wreck.py: 0.25 m texels, 36 m square, centred on her. */
let roof = null; export function roofUniforms([x, z]) {
  if (!roof) { const n = 144, d = DATA.roof ? Uint8Array.from(atob(DATA.roof), (c) => c.charCodeAt(0)) : new Uint8Array(n * n).fill(255), t = new THREE.DataTexture(d, n, n, THREE.RedFormat); t.minFilter = t.magFilter = THREE.LinearFilter; t.unpackAlignment = 1; t.needsUpdate = true; roof = { tRoof: { value: t }, uRoof: { value: new THREE.Vector4(x, z, 1 / (n * 0.25), 0) } }; } return roof;
}
/** Everything of steel, wood, bone and vent rock draws with this. Tiles are mixed per vertex; paint flakes off where the baked wear says so. */
export function hulkMaterial(assets) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.86, metalness: 0 }); m.customProgramCacheKey = () => 'hulk';
  m.onBeforeCompile = (s) => {
    injectWater(s); Object.assign(s.uniforms, textures(assets), floraTextures(assets));
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aCol, aDat; varying vec4 vCol, vDat; varying vec2 vTile;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vCol = vec4(aCol.rgb * aCol.rgb, aCol.a); vDat = aDat; vTile = uv * 32.;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec4 vCol, vDat; varying vec2 vTile; uniform sampler2DArray tWreckC, tWreckN; float occ; ${CRUST_PARS}`).replace('void main() {', `${PERTURB}\nvoid main() {`)
      .replace('#include <map_fragment>', `
 float ly = floor(vCol.a * 8.); vec4 rc = texture(tWreckC, vec3(vTile, 1.)), rn = texture(tWreckN, vec3(vTile, 1.)), tc = texture(tWreckC, vec3(vTile, ly)), tn = texture(tWreckN, vec3(vTile, ly)); float pn = 1., big = cn(vWPos * .7);
 if (ly < .5) { float w = vDat.z + (texture(tWreckN, vec3(vTile * vec2(1.3, .09), 1.)).b - .86) * 1.6 + (big - .5) * .25; pn = smoothstep(w - .03, w + .02, tn.b); tc.rgb = mix(tc.rgb * vCol.rgb * 1.9, tc.rgb * rc.rgb * 2.2, (1. - smoothstep(w, w + .16, tn.b)) * .55); } // rust bleeds out from under the edge of what paint is left
 if (ly > 3.5) tc.rgb *= vCol.rgb * 2.; // every chimney and column its own grey
 if (ly > 5.5) tc.rgb = mix(tc.rgb, texture(tWreckC, vec3(vTile * .29 + .13, 6.)).rgb * vCol.rgb * 2., .5) * (.75 + .6 * big); // fifty metres of basalt must not show a two metre tile
 diffuseColor.rgb = mix(rc.rgb * (1.1 + .9 * big), tc.rgb * (ly > .5 ? 1.35 : 1.), pn); vec2 txy = mix(rn.xy * 2. - 1., tn.xy * 2. - 1., pn); if (ly < .5) txy.x += .075 * sin(vTile.x * 20.27); // plates have sunk in between the frames
 occ = mix(.17, 1., vDat.y) * mix(.45, 1., vDat.x);`)
      .replace('#include <normal_fragment_maps>', `normal = bumpUv(normal, vTile, vec3(txy, sqrt(max(.04, 1. - dot(txy, txy)))));
 { vec3 gn = transformNormalByInverseViewMatrix(nonPerturbedNormal, viewMatrix), wn = transformNormalByInverseViewMatrix(normal, viewMatrix), cb, cc = crustAt(vWPos, gn, .7, cb); float q = cn(vWPos * 1.1) * .55 + cn(vWPos * 3.7) * .3 + cn(vWPos * 11.) * .15, old = dot(diffuseColor.rgb, vec3(.33));
 float slt = smoothstep(.25, .85, gn.y + (q - .5) * .7) * (.35 + .55 * (1. - vDat.w)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.30, .255, .18) * (.7 + .6 * q), slt); wn = normalize(mix(wn, gn, slt * .7)); // silt settles on whatever faces up
 float k = smoothstep(.60, .44, q + (1. - vDat.w) * .62 - .06); diffuseColor.rgb = mix(diffuseColor.rgb, mix(cc, vec3(dot(cc, vec3(.33))) * vec3(.95, 1., .72), .35) * (.55 + .8 * q), k * .9); wn = normalize(wn + cb * k * .8); normal = normalize((viewMatrix * vec4(wn, 0.)).xyz); } // life takes the lit upper side`)
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n reflectedLight.indirectDiffuse *= occ; reflectedLight.indirectSpecular *= occ * .6; reflectedLight.directDiffuse *= mix(.6, 1., vDat.x);');
  };
  return m;
}
/** Netting: cut out, both sides, swings a little where it hangs free. */
export function netMaterial(assets, msaa) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.9, side: THREE.DoubleSide }); m.alphaToCoverage = true; m.customProgramCacheKey = () => 'net';
  m.onBeforeCompile = (s) => {
    injectWater(s); Object.assign(s.uniforms, textures(assets), { uMsaa: msaa });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aDat; uniform float uTime; varying vec4 vDat; varying vec2 vTile;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vDat = aDat; vTile = uv * 64.; transformed += vec3(sin(uTime * .7 + position.y * .6 + position.x * .4), 0., sin(uTime * .55 + position.y * .5 + position.z * .3)) * aDat.z * vec3(.12, 0., .16);');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vDat; varying vec2 vTile; uniform sampler2DArray tWreckC, tWreckN; uniform float uMsaa;')
      .replace('#include <map_fragment>', `vec4 tn = texture(tWreckN, vec3(vTile, 5.)); { vec2 a = dFdx(vTile * 1024.), b = dFdy(vTile * 1024.); float lv = max(0., .5 * log2(max(dot(a, a), dot(b, b)))), al = tn.b * (1. + lv * .22); al = clamp((al - .5) / max(fwidth(al), 1e-3) + .5, 0., 1.); al = mix(al, tn.b * 1.25, smoothstep(2., 4., lv)); if (al < mix(.5, .1, uMsaa)) discard; diffuseColor.a = al; } diffuseColor.rgb = texture(tWreckC, vec3(vTile, 5.)).rgb * 1.1; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.24, .22, .11), vDat.w * .6);`)
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n reflectedLight.indirectDiffuse *= mix(.2, 1., vDat.y) * mix(.5, 1., vDat.x);');
  };
  return m;
}

/** Sunlight standing in the openings: soft ribbons along the refracted sun, turned to the eye. The god rays of Post know nothing of walls, these do the work indoors. */
export function lightShafts(ox, oy, oz) {
  const rnd = (() => { let s = 5; return () => (s = (s * 16807) % 2147483647) / 2147483647; })(), C = [], N = [], R = [], c = new THREE.Vector3(), u = new THREE.Vector3(), w = new THREE.Vector3(), n = new THREE.Vector3();
  for (const q of DATA.shafts) {
    c.fromArray(q); u.fromArray(q, 3); w.fromArray(q, 6); n.crossVectors(u, w).normalize(); if (Math.abs(n.y) > 0.6) n.multiplyScalar(Math.sign(n.y)); else { let b = null, d = 1e9; for (const r of DATA.rooms) { const p = new THREE.Vector3((r.a[0] + r.b[0]) / 2, (r.a[1] + r.b[1]) / 2, (r.a[2] + r.b[2]) / 2), m = r.m; const x = m[0] * p.x + m[3] * p.y + m[6] * p.z + r.t[0], y = m[1] * p.x + m[4] * p.y + m[7] * p.z + r.t[1], z = m[2] * p.x + m[5] * p.y + m[8] * p.z + r.t[2], e = (x - c.x) ** 2 + (y - c.y) ** 2 + (z - c.z) ** 2; if (e < d) { d = e; b = [x, y, z]; } } if (n.x * (c.x - b[0]) + n.y * (c.y - b[1]) + n.z * (c.z - b[2]) < 0) n.negate(); } // outward
    const k = Math.min(9, 3 + Math.round(u.length() * w.length() * 4)); for (let i = 0; i < k; i++) { const a = Math.sqrt((i + 0.5) / k) * 0.86, t = i * 2.4 + 0.4; v0.copy(c).addScaledVector(u, Math.cos(t) * a).addScaledVector(w, Math.sin(t) * a); C.push(v0.x + ox, v0.y + oy, v0.z + oz); N.push(n.x, n.y, n.z); R.push(0.10 + rnd() * 0.24, rnd() * 50, 0.6 + rnd() * 0.6); }
  }
  const g = new THREE.InstancedBufferGeometry(); const P = [], I = []; for (let i = 0; i < 2; i++) P.push(-1, i, 0, 1, i, 0); I.push(0, 1, 3, 0, 3, 2); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.instanceCount = C.length / 3; for (const [k, a] of [['iC', C], ['iN', N], ['iR', R]]) g.setAttribute(k, new THREE.InstancedBufferAttribute(new Float32Array(a), 3));
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { ...WATER, uFloor: { value: oy } },
    vertexShader: `attribute vec3 iC, iN, iR; uniform vec3 uSunDir; uniform float uFloor; varying vec3 vP; varying vec2 vQ; varying float vK; varying float vS; void main(){ float in_ = dot(iN, uSunDir); vK = smoothstep(.12, .5, in_) * iR.z; vS = iR.y; float L = clamp((iC.y - uFloor) / max(uSunDir.y, .3), .5, 7.5); vec3 p = iC - uSunDir * L * position.y; vec3 e = cameraPosition - p; vec3 s = cross(uSunDir, e); s /= max(length(s), 1e-3); vK *= smoothstep(.12, .45, length(cross(uSunDir, normalize(e)))); vQ = position.xy; p += s * position.x * iR.x * (1. + position.y * .5); vP = p; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); }`,
    fragmentShader: `precision highp float; ${WATER_PARS} varying vec3 vP; varying vec2 vQ; varying float vK; varying float vS; void main(){ vec3 e = vP - cameraPosition; float d = length(e), x = 1. - vQ.x * vQ.x, a = x * x * smoothstep(0., .05, vQ.y) * (1. - vQ.y * vQ.y) * vK * smoothstep(.3, 1.6, d); float fl = .55 + .45 * sin(uTime * .7 + vS) * sin(uTime * .43 + vS * 1.7); float ph = .55 + .9 * pow(max(dot(e / d, uSunDir), 0.), 3.); gl_FragColor = vec4(uSunCol * (uSunScat * 1.0 + uScat * .25) * waterDown(-vP.y / max(uSunDir.y, .35)) * exp(-uC * d) * a * fl * ph * 9. * uUnder, 1.); }` });
  const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.renderOrder = 3; return o;
}

/** Puts it all into the scene; returns the hull mesh for things that want to grow on it. */
export function buildWreck(world, x, y, z) {
  const A = world.game.assets, P = A.packs?.wreck; if (!P) return null; // headless runs only need the walls
  const hulk = (world.hulk ??= hulkMaterial(A)), net = netMaterial(A, world.flora.msaa), lod = (k, mat, at, cast) => { const L = new THREE.LOD(); at.forEach((d, i) => { const g = P[`${k}_lod${i}`]; if (!g) return; const m = new THREE.Mesh(g, mat); m.castShadow = cast; m.receiveShadow = true; L.addLevel(m, d); }); L.position.set(x, y, z); world.scene.add(L); L.updateMatrixWorld(true); return L; };
  world.wreck = lod('hull', hulk, [0, 24, 46], true); lod('net', net, [0, 22], false).addLevel(new THREE.Object3D(), 60); world.scene.add((world.shafts = lightShafts(x, y, z))); return P.hull_lod1;
}
