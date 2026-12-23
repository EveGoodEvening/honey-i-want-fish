import * as THREE from 'three';
import { injectWater } from '../gfx/water.js';
import { height as H, normal, reefMask, rng, fbm, noise, PLACES, R_WORLD } from './terrain.js';
import * as F from './flora.js';
import { WRECK, WRECK_FILES, Walls, buildWreck, roofUniforms } from './wreck.js';
import { DEEP, buildDeep } from './deep.js';

const M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), Q2 = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0), v0 = new THREE.Vector3(), v1 = new THREE.Vector3(), N3 = [0, 1, 0];
const S = 1.25, HN = Math.ceil((R_WORLD * 2 + 60) / S) + 1, H0 = -(R_WORLD + 30);

/** Instances of one model across LODs; re-bucketed as the camera moves so only visible detail is drawn. Neighbouring lods overlap and cross-dither. */
class Scatter {
  constructor(scene, geos, mat, items, { kind, cast = 2, far = 62, lod = [3.1, 9, 22], depth } = {}) {
    this.kind = kind; this.cast = cast; this.items = items; this.far = far; const cap = Math.max(1, items.length); this.lod = lod; this.r = geos[0].boundingSphere.radius + geos[0].boundingSphere.center.length() * 0.5;
    this.meshes = geos.map((g, i) => {
      const f = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3).setUsage(THREE.DynamicDrawUsage); g.setAttribute('aFade', f); const m = new THREE.InstancedMesh(g, mat, cap); m.count = 0; m.frustumCulled = false; m.castShadow = i < cast; m.receiveShadow = true; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3); if (depth) m.customDepthMaterial = depth;
      const { own, shadow } = g.userData; m.onBeforeShadow = () => g.setDrawRange(shadow[0], shadow[1]); m.onAfterShadow = () => g.setDrawRange(own[0], own[1]); // half the triangles used to be spent on shadows nobody could tell apart
      scene.add(m); return m;
    }); this.n = new Int32Array(geos.length);
  }
  _put(l, it, lo, hi) { const m = this.meshes[l], k = this.n[l]++, f = m.geometry.attributes.aFade.array; m.instanceMatrix.array.set(it.m, k * 16); m.instanceColor.array.set(it.c, k * 3); f[k * 3] = lo; f[k * 3 + 1] = hi; f[k * 3 + 2] = it.o; }
  update(cam, frustum, q) {
    const n = this.n.fill(0), F2 = (this.far * 1.27 + 1) ** 2, s = frustum._s, c = cam.position, L = this.meshes.length - 1, T = this.lod;
    for (const it of this.items) {
      const dx = it.x - c.x, dy = it.y - c.y, dz = it.z - c.z; if (dx * dx + dz * dz > F2) continue; const r = this.r * it.s, far = this.far * (0.75 + Math.min(it.s, 1.6) * 0.25), d = Math.sqrt(dx * dx + dy * dy + dz * dz); if (d > far * 1.1 + 1) continue; s.center.set(it.x, it.y, it.z); s.radius = r + 0.8 + d * 0.042; if (!frustum.intersectsSphere(s)) { s.radius = r + 5; if (this.cast && d < Math.min(30, T[this.cast - 1] * Math.max(0.35, r * 0.75) * q) && frustum.intersectsSphere(s)) this._put(Math.min(L, this.cast - 1), it, 0, far); continue; } // just out of view: only its shadow matters, a coarse stand-in casts it

      const k = Math.max(0.35, r * 0.75) * q; let lo = 0; for (let l = 0; l <= L; l++) { const hi = l === L ? far : Math.min(far, T[l] * k); if (d < hi * 1.1 + 0.8 && d > lo - 0.8) this._put(l, it, lo, hi); if (hi >= far) break; lo = hi; }
    }
    this.meshes.forEach((m, i) => { m.count = n[i]; m.visible = n[i] > 0; if (!n[i]) return; for (const [a, w] of [[m.instanceMatrix, 16], [m.instanceColor, 3], [m.geometry.attributes.aFade, 3]]) { a.clearUpdateRanges(); a.addUpdateRange(0, n[i] * w); a.needsUpdate = true; } });
  }
}

export const WORLD_MODELS = ['reef/pavona', 'reef/deepcoral', 'reef/boulder1', 'reef/boulder2', 'reef/boulder4', 'reef/boulder5', 'reef/rocks', 'props/helicopter', 'props/shell'];
export const WORLD_TEX = ['sand', 'reef', 'wall', 'rock'];
export const WORLD_JOBS = (A) => [() => A.pack('reef/flora'), ...F.FLORA_FILES.map((f) => () => A.texture(f, { srgb: f.endsWith('_c.webp') })), () => A.pack('props/wreck'), () => A.pack('props/deep'), ...WRECK_FILES.map((f) => () => A.texture(f, { srgb: f.endsWith('_c.webp') }))];

export class World {
  constructor(game) {
    this.game = game; const { scene, assets } = game; this.scene = scene; this.colliders = []; this.hash = new Map(); this.scatters = []; this.homes = { reef: [], ambush: [], crawl: [], moray: [] };
    this.frustum = new THREE.Frustum(); this.frustum._s = new THREE.Sphere(); this.last = new THREE.Vector3(1e9, 0, 0); this.lastQ = new THREE.Quaternion(); this.T = assets.tex; this.A = assets.models;
  }

  async build(progress) {
    const hg = (this.hg = new Float32Array(HN * HN)); for (let j = 0; j < HN; j++) { for (let i = 0; i < HN; i++) hg[j * HN + i] = H(H0 + i * S, H0 + j * S); if (j % 60 === 59) { progress(j / HN * 0.5); await 0; await new Promise((r) => setTimeout(r)); } }
    { const [x, z] = PLACES.wreck; this.walls = new Walls(WRECK, x, this.height(x, z), z); const [a, b] = DEEP.at; this.crags = new Walls(DEEP, a, this.height(a, b), b);
      // what sharks swim round: the two halves of the hull, the wheelhouse, the tall basalt. Capsules { a, b, r }
      const Y = this.height(x, z), ship = (k, p) => { const { m, t } = WRECK.rooms[k]; return new THREE.Vector3(m[0] * p[0] + m[3] * p[1] + m[6] * p[2] + t[0] + x, m[1] * p[0] + m[4] * p[1] + m[7] * p[2] + t[1] + Y, m[2] * p[0] + m[5] * p[1] + m[8] * p[2] + t[2] + z); }; this.keep = [[0, [-1.5, 3, 0], [10.5, 3.6, 0], 3.3], [2, [-4.5, 3, 0], [-11, 3.2, 0], 3.3], [2, [-6.6, 4, 0], [-6.6, 7, 0], 2.6]].map(([k, p, q, r]) => ({ a: ship(k, p), b: ship(k, q), r })); for (const [px, pz, y0, y1, r] of DEEP.pillars ?? []) this.keep.push({ a: new THREE.Vector3(a + px, y0 + this.height(a, b), b + pz), b: new THREE.Vector3(a + px, y1 + this.height(a, b), b + pz), r }); }
    this.grown = new Float32Array(HN * HN); this.litter = new Float32Array(HN * HN); this._terrain(); progress(0.65); await new Promise((r) => setTimeout(r)); await this._place(); this._overgrow(); progress(0.95); await new Promise((r) => setTimeout(r)); this._wreck();
    for (const c of this.colliders) { const x0 = Math.floor((c.x - c.r) / 8), x1 = Math.floor((c.x + c.r) / 8), z0 = Math.floor((c.z - c.r) / 8), z1 = Math.floor((c.z + c.r) / 8); for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) { const k = x * 4096 + z; (this.hash.get(k) ?? this.hash.set(k, []).get(k)).push(c); } }
    for (const k of ['reef', 'ambush', 'moray', 'crawl']) for (const h of this.homes[k]) { v1.set(h[0], h[1] || this.height(h[0], h[2]) + 0.15, h[2]); for (let i = 0; i < 6 && this.collide(v1, k === 'reef' ? 0.4 : k === 'crawl' ? 0.24 : 0.12); i++) if (k === 'crawl') v1.y = this.height(v1.x, v1.z) + 0.15; h[0] = v1.x; if (h[1]) h[1] = v1.y; h[2] = v1.z; } // a den lies beside the stone, not in it
  }

  height(x, z) { const fx = Math.min(HN - 1.001, Math.max(0, (x - H0) / S)), fz = Math.min(HN - 1.001, Math.max(0, (z - H0) / S)), i = fx | 0, j = fz | 0, a = fx - i, b = fz - j, h = this.hg, k = j * HN + i; return (h[k] * (1 - a) + h[k + 1] * a) * (1 - b) + (h[k + HN] * (1 - a) + h[k + HN + 1] * a) * b; }

  /** Pushes sphere (p, r) out of rock and seabed. Returns true if it touched. */
  collide(p, r) {
    let hit = false; const L = this.hash.get(Math.floor(p.x / 8) * 4096 + Math.floor(p.z / 8));
    if (L) for (const c of L) { const dx = p.x - c.x, dy = (p.y - c.y) / c.f, dz = p.z - c.z, d2 = dx * dx + dy * dy + dz * dz, R = c.r + r; if (d2 < R * R && d2 > 1e-6) { const d = Math.sqrt(d2), k = (R - d) / d; p.x += dx * k; p.y += dy * k * c.f; p.z += dz * k; hit = true; } }
    if (this.walls.collide(p, r) || this.crags.collide(p, r)) hit = true;
    const h = this.height(p.x, p.z) + r; if (p.y < h) { const e = 0.8, gx = this.height(p.x + e, p.z) - this.height(p.x - e, p.z), gz = this.height(p.x, p.z + e) - this.height(p.x, p.z - e), l = Math.hypot(gx, 2 * e, gz), pen = (h - p.y) * (2 * e / l); p.x -= gx / l * pen; p.y += 2 * e / l * pen; p.z -= gz / l * pen; hit = true; }
    return hit;
  }
  /** Plates and crags only: exact and cheap, for bodies longer than a sphere. */
  solid(a, b) { const w = this.walls.ray(a, b); return w >= 0 ? w : this.crags.ray(a, b); }
  touch(p, r) { const w = this.walls.collide(p, r); return this.crags.collide(p, r) || w; }
  /** Nearest point on the axes of `keep` -> o. */
  nearKeep(p, o) { let m = 1e9; for (const k of this.keep) { v1.copy(k.b).sub(k.a); v1.multiplyScalar(Math.min(1, Math.max(0, v0.copy(p).sub(k.a).dot(v1) / v1.lengthSq()))).add(k.a); const d = v1.distanceToSquared(p); if (d < m) { m = d; o.copy(v1); } } return o; }
  nearWalls(p, m) { return this.walls.near(p, m) || this.crags.near(p, m); }
  /** First solid hit along a segment, as a fraction 0..1, or -1. The wreck's plates are exact, rock and ground are sampled every `step` metres. */
  ray(a, b, step = 0.35) { let w = this.walls.ray(a, b); if (w < 0) w = this.crags.ray(a, b); const g = this._ray(a, b, step); return w >= 0 && (g < 0 || w < g) ? w : g; }
  _ray(a, b, step) { const d = a.distanceTo(b), n = Math.max(1, Math.ceil(d / step)); for (let i = 1; i <= n; i++) { v0.lerpVectors(a, b, i / n); if (v0.y < this.height(v0.x, v0.z)) return i / n; const L = this.hash.get(Math.floor(v0.x / 8) * 4096 + Math.floor(v0.z / 8)); if (L) for (const c of L) { const dy = (v0.y - c.y) / c.f; if ((v0.x - c.x) ** 2 + dy * dy + (v0.z - c.z) ** 2 < c.r * c.r * 0.86) return i / n; } } return -1; }

  _terrain() {
    const T = this.T; const m = (this.groundMat = new THREE.MeshStandardMaterial({ roughness: 0.93 })); const tx = {}; for (const k of WORLD_TEX) { tx[`t_${k}`] = { value: T[`tex/${k}_c.webp`] }; tx[`n_${k}`] = { value: T[`tex/${k}_n.webp`] }; }
    m.customProgramCacheKey = () => 'ground';
    m.onBeforeCompile = (s) => {
      injectWater(s); Object.assign(s.uniforms, tx, F.floraTextures(this.game.assets), roofUniforms(PLACES.wreck)); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aReef; varying vec2 vReef; varying vec3 vGN;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vReef = aReef; vGN = normal;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
varying vec2 vReef; varying vec3 vGN; uniform sampler2D tRoof; uniform vec4 uRoof; uniform sampler2D t_sand,n_sand,t_reef,n_reef,t_wall,n_wall,t_rock,n_rock; vec3 gN; vec3 gNrm; ${F.CRUST_PARS}
float vh(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); } float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(vh(i),vh(i+vec2(1,0)),f.x),mix(vh(i+vec2(0,1)),vh(i+vec2(1,1)),f.x),f.y); }`)
        .replace('#include <map_fragment>', `
 vec3 gp = vWPos; vec3 N0 = normalize(vGN); float mac = vn(gp.xz * .13) * .6 + vn(gp.xz * .037 + 7.) * .6; float slope = 1. - N0.y;
 vec2 us = gp.xz * .21; float mx2 = smoothstep(.3,.7, vn(gp.xz*.31)); vec3 cs = mix(texture2D(t_sand, us).rgb, texture2D(t_sand, us.yx * .63 + .37).rgb, mx2); vec3 ns = mix(texture2D(n_sand, us).rgb, texture2D(n_sand, us * .63 + .37).rgb, mx2 * .6); cs = cs * vec3(1.62,1.5,1.3) * (.82 + .3 * mac); { float li = smoothstep(.22, .62, vReef.y + (vn(gp.xz * 1.9) - .5) * .5 + (vn(gp.xz * 7.3) - .5) * .22) * smoothstep(.02, .2, vReef.y); cs = mix(cs, cs * vec3(.40, .385, .33), li * .85); } // roots, litter and silt hold under a meadow
 vec2 ur = gp.xz * .27; vec3 cr = texture2D(t_reef, ur).rgb, nr = texture2D(n_reef, ur).rgb; cr = mix(cr, texture2D(t_rock, gp.xz * .37).rgb * 1.7, smoothstep(.35,.75, vn(gp.xz*.5+3.)) * .7);
 vec3 tint = mix(vec3(.95,.72,.78), vec3(.72,.86,.55), smoothstep(.3,.7, vn(gp.xz * .23 + 11.))); tint = mix(tint, vec3(1.15,.92,.6), smoothstep(.55,.8, vn(gp.xz * .47 + 31.))); cr *= mix(vec3(1.), tint, .75) * 1.12;
 vec3 aw = pow(abs(N0), vec3(4.)); aw /= aw.x + aw.y + aw.z; vec3 cw = texture2D(t_wall, gp.zy * .16).rgb * aw.x + texture2D(t_wall, gp.xz * .16).rgb * aw.y + texture2D(t_wall, gp.xy * .16).rgb * aw.z; vec3 nx = texture2D(n_wall, gp.zy * .16).rgb, ny = texture2D(n_wall, gp.xz * .16).rgb, nz = texture2D(n_wall, gp.xy * .16).rgb; cw *= mix(vec3(.85,.8,.78), tint, .5) * (.8 + .5 * vn(gp.yz * .3));
 float hR = nr.b, hS = ns.b; float mr = smoothstep(-.12, .12, vReef.x - .24 + (hR - .5) * .55 + (mac - .6) * .25); float mw = smoothstep(.17, .38, slope + (hR - .5) * .2);
 vec3 c = mix(cs, cr, mr); c = mix(c, cw, mw); diffuseColor.rgb = c * mix(1., mix(hS, hR, mr) * .55 + .62, .7);
 vec2 tn = mix(ns.xy * 2. - 1., (nr.xy * 2. - 1.) * 1.3, mr); vec3 bn = vec3(N0.x + tn.x, abs(N0.y) + 1e-3, N0.z - tn.y); vec3 wn = N0; wn.zy += (nx.xy * 2. - 1.) * vec2(1.,-1.) * aw.x; wn.xz += (ny.xy * 2. - 1.) * vec2(1.,-1.) * aw.y; wn.xy += (nz.xy * 2. - 1.) * vec2(1.,-1.) * aw.z; gNrm = normalize(mix(normalize(bn), normalize(wn), mw));
 { vec3 cb, cc = crustAt(gp, N0, .8, cb); float hard = max(mr, mw), k = smoothstep(.38, .62, cn(gp * .7) * .6 + cn(gp * 2.3) * .4 + (hard - .75) * .5 + (hR - .5) * .3) * hard * exp(gp.y * .012); diffuseColor.rgb = mix(diffuseColor.rgb, mix(cc, vec3(dot(cc, vec3(.33))) * vec3(1.08, 1., .84), .3) * (.8 + .5 * mac), k * .8); gNrm = normalize(gNrm + cb * k * .8); } // the same living crust that covers the boulders`)
        .replace('#include <normal_fragment_maps>', 'normal = normalize((viewMatrix * vec4(gNrm, 0.)).xyz);')
        .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
 { vec2 q = (vWPos.xz - uRoof.xy) * uRoof.z + .5; if (all(greaterThan(q, vec2(0.))) && all(lessThan(q, vec2(1.)))) reflectedLight.indirectDiffuse *= mix(.13, 1., texture2D(tRoof, q).r); } // under the wreck's decks the sand sees no sky`);
    };
    this.chunks = []; const C = 50, n = Math.ceil((R_WORLD * 2 + 40) / C), o = -n * C / 2; const mk = (cx, cz, seg) => { const p = [], N = [], R = [], I = []; const st = C / seg; for (let j = -1; j <= seg + 1; j++) for (let i = -1; i <= seg + 1; i++) { const sk = i < 0 || j < 0 || i > seg || j > seg, x = cx + Math.min(seg, Math.max(0, i)) * st, z = cz + Math.min(seg, Math.max(0, j)) * st; p.push(x, this.height(x, z) - (sk ? 2.5 : 0), z); const e = Math.max(0.7, st * 0.7), dx = this.height(x + e, z) - this.height(x - e, z), dz = this.height(x, z + e) - this.height(x, z - e), l = Math.hypot(dx, 2 * e, dz); N.push(-dx / l, 2 * e / l, -dz / l); R.push(reefMask(x, z), 0); } const w = seg + 3; for (let j = 0; j < seg + 2; j++) for (let i = 0; i < seg + 2; i++) { const a = j * w + i; I.push(a, a + w, a + 1, a + 1, a + w, a + w + 1); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('aReef', new THREE.Float32BufferAttribute(R, 2)); g.setIndex(I); g.computeBoundingSphere(); return g; };
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const x = o + i * C, z = o + j * C; const hi = new THREE.Mesh(mk(x, z, 40), m), lo = new THREE.Mesh(mk(x, z, 12), m); hi.receiveShadow = lo.receiveShadow = true; hi.castShadow = true; this.scene.add(hi, lo); this.chunks.push({ hi, lo, x: x + C / 2, z: z + C / 2 }); }
  }

  /** Old coral ground reaches under every thicket: without it colonies are dots on bare sand. Seabed vertices and the height grid coincide. */
  _overgrow() { for (const c of this.chunks) for (const m of [c.hi, c.lo]) { const P = m.geometry.attributes.position, R = m.geometry.attributes.aReef; for (let i = 0; i < P.count; i++) { const k = Math.round((P.getZ(i) - H0) / S) * HN + Math.round((P.getX(i) - H0) / S), g = this.grown[k]; if (g > R.getX(i)) R.setX(i, g); R.setY(i, this.litter[k]); } R.needsUpdate = true; } }
  _spread(x, z, R, map = this.grown, top = 0.6, w = 1.6) { const e = R + w, j1 = Math.floor((z + e - H0) / S), i1 = Math.floor((x + e - H0) / S); for (let j = Math.ceil((z - e - H0) / S); j <= j1; j++) for (let i = Math.ceil((x - e - H0) / S); i <= i1; i++) { const d = Math.hypot(H0 + i * S - x, H0 + j * S - z), v = top * Math.min(1, Math.max(0, (e - d) / (w + 0.3))), k = j * HN + i; if (v > map[k]) map[k] = v; } }

  /** Balls that fill a scanned rock right up to its surface: greedy cover of its sample points, none sticking out more than 0.1. */
  _fit(P) {
    const n = P.length / 6, open = new Uint8Array(n).fill(1), out = []; const cand = [];
    for (let i = 0; i < n; i++) for (const r of [1.7, 1.2, 0.8, 0.5]) { const x = P[i * 6] - P[i * 6 + 3] * r, y = P[i * 6 + 1] - P[i * 6 + 4] * r, z = P[i * 6 + 2] - P[i * 6 + 5] * r, on = []; let ok = true; for (let j = 0; j < n && ok; j++) { const d = Math.hypot(P[j * 6] - x, P[j * 6 + 1] - y, P[j * 6 + 2] - z) - r; if (d < -0.1) ok = false; else if (d < 0.12) on.push(j); } if (ok) { cand.push([x, y, z, r, on]); break; } }
    while (out.length < 16) { let b = null, m = 2; for (const c of cand) { let k = 0; for (const j of c[4]) k += open[j]; if (k > m) { m = k; b = c; } } if (!b) break; for (const j of b[4]) open[j] = 0; out.push(b); } return out;
  }

  /** Area-weighted points on a mesh, [x, y, z, nx, ny, nz] each: where things can settle on a boulder. */
  _samples(g, n, r) {
    const P = g.attributes.position, I = g.index.array, [at, len] = g.userData.shadow, A = new Float32Array(len / 3), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), out = new Float32Array(n * 6); let sum = 0;
    const tri = (t) => { a.fromBufferAttribute(P, I[at + t * 3]); b.fromBufferAttribute(P, I[at + t * 3 + 1]).sub(a); c.fromBufferAttribute(P, I[at + t * 3 + 2]).sub(a); };
    for (let t = 0; t < A.length; t++) { tri(t); sum += v0.crossVectors(b, c).length(); A[t] = sum; }
    for (let i = 0; i < n; i++) { const x = r() * sum; let lo = 0, hi = A.length - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (A[m] < x) lo = m + 1; else hi = m; } tri(lo); let u = r(), w = r(); if (u + w > 1) { u = 1 - u; w = 1 - w; } v0.crossVectors(b, c).normalize(); out.set([a.x + b.x * u + c.x * w, a.y + b.y * u + c.y * w, a.z + b.z * u + c.z * w, v0.x, v0.y, v0.z], i * 6); }
    return out;
  }

  async _place() {
    const r = rng(4242), g = rng(911), A = this.A, scene = this.scene, bins = new Map(), pick = (a, q = g) => a[(q() * a.length) | 0], flora = F.buildFlora(this.game.assets, this.game.quality); this.flora = flora; const E = new THREE.Euler();
    /** One colony at a point with a surface normal. align: 0 grows straight up, 1 along the normal. o.o: how overgrown a rock is. */
    const emit = (k, x, y, z, nx, ny, nz, s, o) => { Q.setFromUnitVectors(UP, v0.set(nx, ny, nz).lerp(UP, 1 - (o.align ?? 0.6)).normalize()); v1.copy(v0); Q2.setFromAxisAngle(UP, o.yaw ?? g() * 6.283); Q.multiply(Q2); if (o.tilt) Q.multiply(Q2.setFromEuler(E.set((g() - 0.5) * o.tilt, 0, (g() - 0.5) * o.tilt))); const sy = s * (o.sy ?? 0.88 + g() * 0.24), d = (o.sink ?? 0) * s; x -= v1.x * d; y -= v1.y * d; z -= v1.z * d; M4.compose(v0.set(x, y, z), Q, v1.set(s, sy, s)); const it = { x, y, z, s, m: Float32Array.from(M4.elements), c: o.c ?? [1, 1, 1], o: o.o ?? 0 }; (bins.get(k) ?? bins.set(k, []).get(k)).push(it); return it; };
    const add = (k, x, z, s, o = {}) => { normal(x, z, N3); return emit(k, x, this.height(x, z) + (o.up ?? 0), z, N3[0], N3[1], N3[2], s, o); };
    const boulders = ['boulder1', 'boulder2', 'boulder4', 'boulder5'], faces = ['rockface1', 'rockface2', 'cliff'], tint = () => { const k = 0.82 + g() * 0.25; return pick([[k * 1.05, k * 0.95, k * 0.9], [k * 0.95, k, k * 0.85], [k * 1.08, k, k * 0.86], [k, k, k]]); };
    const RAD = { boulder1: 2, boulder2: 2.5, boulder4: 2.2, boulder5: 2 }, lods = {}, pts = {}; for (const k of [...boulders, 'rocks', 'pavona', 'deepcoral', 'shell']) lods[k] = F.lodSet(A[k].lods); for (const k of boulders) pts[k] = this._samples(lods[k][0], 260, g); for (let i = 0; i < 3 * 260 * 3; i++) g(); // three scans that are gone drew these: without them every later colony would move
    const fits = {}; for (const k in pts) fits[k] = this._fit(pts[k]);
    const occ = new Map(), ck = (x, z) => Math.floor(x / 4) * 4096 + Math.floor(z / 4), inside = (x, y, z) => { const L = occ.get(ck(x, z)); if (L) for (const c of L) if ((c.x - x) ** 2 + (c.y - y) ** 2 + (c.z - z) ** 2 < c.r * c.r * 0.92) return true; return false; }; // ground coral must not grow out of the middle of a boulder
    const solid = (it, k) => { M4.fromArray(it.m); for (const [x, y, z, q] of fits[k]) { v0.set(x, y, z).applyMatrix4(M4); if (v0.y + q * it.s > this.height(v0.x, v0.z)) { const c = { x: v0.x, y: v0.y, z: v0.z, r: q * it.s, f: 1 }; this.colliders.push(c); for (let i = Math.floor((c.x - c.r) / 4); i <= (c.x + c.r) / 4; i++) for (let j = Math.floor((c.z - c.r) / 4); j <= (c.z + c.r) / 4; j++) { const h = i * 4096 + j; (occ.get(h) ?? occ.set(h, []).get(h)).push(c); } } } };
    const low = (x, z, R) => { let h = 0; for (let i = 0; i < 6; i++) h = Math.min(h, this.height(x + Math.cos(i * 1.047) * R, z + Math.sin(i * 1.047) * R)); return (h - this.height(x, z)) * 0.95; }; // rocks on a slope sit in it, not on it
    const rock = (k, x, z, s, o) => { const it = add(k, x, z, s, { align: 0.5, tilt: 0.5, c: tint(), sink: 0.38, yaw: r() * 6.283, o: 0.8, up: low(x, z, RAD[k] * s * 0.8), ...o }); this.colliders.push({ x, y: it.y + s * 0.55, z, r: RAD[k] * s * 0.62, f: 0.85 }); solid(it, k); return it; };

    // ---- ecology. Radius of a colony at s = 1; who lives where; a colony picks one colour and its neighbours keep to it.
    const SZ = { tableA: 0.95, tableB: 0.85, stagA: 0.6, stagB: 0.62, bushA: 0.4, bushB: 0.34, finger: 0.42, lettuce: 0.46, shelf: 0.56, tubes: 0.26, barrel: 0.42, fan: 0.36, whip: 0.36, softtree: 0.26, leather: 0.4, anemone: 0.2, dome: 0.46, lobes: 0.6, pavona: 0.5, deepcoral: 0.5 };
    const BASE = { tableA: [0.7, 1.35, 0.15], tableB: [0.7, 1.2, 0.15], stagA: [0.7, 1.3, 0.5], stagB: [0.7, 1.3, 0.5], bushA: [0.6, 1.25, 0.8], bushB: [0.6, 1.3, 0.8], finger: [0.6, 1.3, 0.55], dome: [0.55, 1.5, 0.55], lobes: [0.7, 1.9, 0.5], lettuce: [0.6, 1.2, 0.7], shelf: [0.55, 1.1, 0.45], tubes: [0.6, 1.2, 0.12], barrel: [0.8, 1.5, 0.12], fan: [0.7, 1.5, 0.45], whip: [0.7, 1.4, 0.45], softtree: [0.6, 1.3, 0.6], leather: [0.6, 1.1, 0.7], anemone: [0.5, 1.0, 0.9], algae: [0.7, 1.4, 0.7], rubble: [0.8, 1.6, 1], pavona: [0.5, 1, 0.8], deepcoral: [0.5, 1, 0.6] };
    // Foot of a colony [radius, how deep its skirt reaches] and the steepest ground (normal y) it accepts: upright forms sink until the downhill side touches rock.
    const FOOT = { tubes: [0.18, 0.34], barrel: [0.25, 0.34], finger: [0.32, 0.32], dome: [0.42, 0.15], lobes: [0.55, 0.16], tableA: [0.2, 0.06], tableB: [0.2, 0.06], stagA: [0.2, 0.04], stagB: [0.26, 0.04], lettuce: [0.12, 0.2], shelf: [0.14, 0.2] }, STEEP = { tubes: 0.4, barrel: 0.45, finger: 0.2, dome: 0.1, lobes: 0.25, tableA: 0.35, tableB: 0.35, stagA: 0.3, stagB: 0.3 };
    const SCAN_TINT = [[1.02, 0.9, 0.7], [0.88, 0.92, 0.66], [0.98, 0.82, 0.82], [0.86, 0.8, 0.86], [0.8, 0.7, 0.55]], hue = (k) => { const c = pick(F.FLORA[k]?.tint ?? SCAN_TINT), l = 0.86 + g() * 0.26; return [c[0] * l, c[1] * l, c[2] * l]; }, near = (c) => { const l = 0.93 + g() * 0.14, w = 0.97 + g() * 0.06; return [c[0] * l * w, c[1] * l, c[2] * l / w]; };
    const TOP = [['tableA', 'stagA', 'bushA', 'bushB', 'tableB', 'stagB', 'bushA', 'finger', 'pavona', 'lettuce', 'dome', 'lobes'], ['tableB', 'lettuce', 'bushB', 'pavona', 'dome', 'finger', 'leather', 'lobes', 'stagB'], ['softtree', 'fan', 'whip', 'leather', 'lobes', 'tubes', 'deepcoral']], SIDE = [['lettuce', 'bushB', 'dome', 'shelf', 'lobes', 'leather'], ['shelf', 'lettuce', 'fan', 'lobes', 'tubes', 'dome'], ['fan', 'whip', 'softtree', 'tubes', 'shelf']], SHADE = [['tubes', 'anemone', 'fan', 'softtree', 'shelf'], ['tubes', 'fan', 'whip', 'softtree', 'shelf'], ['whip', 'softtree', 'tubes', 'fan']];
    const MASS = { dome: 1, lobes: 1 }; // big old heads stand alone, others gather round them
    const zone = (d) => (d < 14 ? 0 : d < 24 ? 1 : 2), taken = [], size = (k, q = g()) => { const [a, b] = BASE[k]; return a + (b - a) * q * q; };
    // Fans and whips stand across the current (which runs along z), everything else turns as it likes.
    const grow = (k, x, y, z, nx, ny, nz, s, c) => { if (ny < (STEEP[k] ?? -1)) return null; let sink = k === 'lettuce' || k === 'shelf' ? -0.05 : F.FLORA[k] ? 0.03 : 0.1; const ft = FOOT[k]; if (ft) { const a = BASE[k][2], ax = nx * a, ay = ny * a + 1 - a, az = nz * a, co = (ax * nx + ay * ny + az * nz) / Math.hypot(ax, ay, az); sink += Math.min(0.3, Math.max(0, ft[0] * Math.sqrt(1 - co * co) / Math.max(co, 0.2) - ft[1])); } const it = emit(k, x, y, z, nx, ny, nz, s, { align: BASE[k][2], yaw: k === 'fan' || k === 'whip' ? (g() - 0.5) * 0.7 + (g() < 0.5 ? Math.PI : 0) : undefined, sink, c });
      if ((k === 'tableA' || k === 'tableB') && s > 0.85) this.colliders.push({ x, y: y + 0.42 * s, z, r: 0.78 * s, f: 0.14 }); if (k === 'pavona' && s > 0.6) this.colliders.push({ x, y: y + 0.1 * s, z, r: 0.4 * s, f: 0.8 }); if (k === 'dome' && s > 0.8) this.colliders.push({ x, y: y - 0.05 * s, z, r: 0.4 * s, f: 0.8 }); if (k === 'lobes' && s > 0.8) this.colliders.push({ x, y, z, r: 0.52 * s, f: 0.6 }); if (k === 'barrel') this.colliders.push({ x, y: y + 0.45 * s, z, r: 0.42 * s, f: 1.1 }); return it; };
    /** Dress a boulder: tables and staghorn on the lit top, plates down the sides, sponges and fans in its shade, weed in between. */
    const settle = (it, k, dens, d, set) => {
      const P = pts[k], Z = zone(d), top = set?.top ?? [pick(TOP[Z]), pick(TOP[Z]), pick(TOP[Z])], side = set?.side ?? [pick(SIDE[Z]), pick(SIDE[Z])], shade = set?.shade ?? [pick(SHADE[Z]), pick(SHADE[Z])], C = { ...set?.C }; for (const q of [...top, ...side, ...shade]) C[q] ??= hue(q); M4.fromArray(it.m); const m3 = new THREE.Matrix3().getNormalMatrix(M4), big = new THREE.Matrix4().copy(M4); taken.length = 0; const want = Math.round(dens), fill = Math.round(dens * 1.1); let n = 0, f = 0, heads = 0;
      for (let t = 0; t < 420 && (n < want || f < fill); t++) {
        const i = ((g() * 260) | 0) * 6; v0.set(P[i], P[i + 1], P[i + 2]).applyMatrix4(big); const x = v0.x, y = v0.y, z = v0.z, h = this.height(x, z); if (y < h + 0.05 || y > -2.6) continue; v0.set(P[i + 3], P[i + 4], P[i + 5]).applyMatrix3(m3).normalize(); const { x: nx, y: ny, z: nz } = v0; if (ny < -0.35) continue;
        const lit = nx * 0.45 + ny * 0.75 + nz * 0.35, sp0 = ny > 0.62 ? (g() < 0.55 ? top[0] : pick(top)) : lit > 0.15 ? pick(side) : pick(shade), sp = MASS[sp0] && heads > (it.s > 1 ? 1 : 0) ? 'bushB' : sp0; C[sp] ??= hue(sp);
        if (n < want && ny >= (STEEP[sp] ?? -1)) { const s = size(sp) * (0.62 + 0.38 * Math.min(1.3, it.s)), R = SZ[sp] * s * (MASS[sp] ? 1.25 : 1); let ok = true; for (const o of taken) if ((o[0] - x) ** 2 + (o[1] - y) ** 2 + (o[2] - z) ** 2 < ((o[3] + R) * 0.66) ** 2) { ok = false; break; } if (ok) { taken.push([x, y, z, R]); heads += MASS[sp] ?? 0; grow(sp, x, y, z, nx, ny, nz, s, near(C[sp])); n++; continue; } }
        if (f < fill) { f++; const u = g(); if (u < 0.65 && ny > 0.1) emit('algae', x, y, z, nx, ny, nz, 0.6 + g() * 0.8, { align: 0.7, c: hue('algae') }); }
      }
    };
    /** A patch of one species that spread from a founder: biggest in the middle, a few guests at the edge, old reef ground beneath. lo: least reefy ground it creeps onto. */
    const thicket = (cx, cz, k, R, d, lo = 0.16) => {
      const old = MASS[k] ? k : null; if (old) k = pick(['bushA', 'finger', 'bushB', 'stagA']); const c = hue(k), guest = pick(TOP[zone(d)]), gc = hue(guest), step = SZ[k] * (k[0] === 't' ? 0.95 : 0.82); taken.length = 0;
      for (let i = 0, n = Math.min(44, Math.ceil(R * R / (step * step) * 1.6)); i < n; i++) {
        const q = Math.sqrt((i + 0.4) / n) * R, a = i * 2.39996 + g() * 0.5, x = cx + Math.cos(a) * q, z = cz + Math.sin(a) * q, sp = old && i === 0 ? old : q > R * 0.7 && g() < 0.3 ? guest : k, s = size(sp, i ? g() : 0.6 + g() * 0.4) * (1.15 - 0.42 * q / R), w = SZ[sp] * s * (MASS[sp] ? 1.5 : 1); if (reefMask(x, z) < lo || this.height(x, z) > -3.4 || inside(x, this.height(x, z) + 0.12, z)) continue;
        if (taken.some((o) => (o[0] - x) ** 2 + (o[1] - z) ** 2 < ((o[2] + w) * (k[0] === 't' ? 0.82 : 0.52)) ** 2)) continue; normal(x, z, N3); if (grow(sp, x, this.height(x, z), z, N3[0], N3[1], N3[2], s, near(sp === k ? c : sp === guest ? gc : hue(sp)))) taken.push([x, z, w]);
      }
      if (taken.length > 2) this._spread(cx, cz, R);
    };
    /** Broken coral gathers: long drifts along the reef foot and in the lee of the ripples, nothing in between. `heap` is 1 in the middle of a drift. */
    const heap = (x, z) => Math.min(1, Math.max(0, (noise(x * 0.16 + 31, z * 0.42 - 9) + 0.35 * noise(x * 0.7, z * 0.9 + 5) - 0.16) * 3.2)), drift = (cx, cz, s, m) => { const h0 = heap(cx, cz); if (h0 <= 0.05 || m < 0.05) return; for (let i = 0, n = 1 + Math.round(h0 * 2.4); i < n; i++) { const x = cx + (g() - 0.5) * 1.5, z = cz + (g() - 0.5) * 0.9, h = heap(x, z); if (h < 0.05) continue; add('rubble', x, z, s * (0.55 + h * 0.75 + g() * 0.35), { align: 1, c: hue('rubble'), sink: 0.012 }); if (h > 0.4) this._spread(x, z, 0.2, this.litter, 0.42, 0.9); } };
    // coral mounds on the plateau
    const mounds = []; for (let i = 0, k = 0; i < 5200 && k < 430; i++) { const x = -105 + r() * 200, z = -70 + r() * 150, m = reefMask(x, z); if (m < 0.35 + r() * 0.45 || Math.hypot(x, z) < 9) continue; const h = this.height(x, z); if (h > -6.4) continue; k++; const s = 0.35 + r() ** 2.2 * 1.25, kind = boulders[(r() * 4) | 0], it = rock(kind, x, z, s), R = s * 2.2; settle(it, kind, 8 + s * 24, -h); mounds.push([x, z, R, -h]); if (s > 0.55) { this.homes.reef.push([x, h + R * 0.8, z]); const a = r() * 6.283; this.homes.ambush.push([x + Math.cos(a) * R * 0.98, h + 0.45, z + Math.sin(a) * R * 0.98, a]); if (r() < 0.3) this.homes.moray.push([x + Math.cos(a + 2) * R * 0.8, h + 0.35, z + Math.sin(a + 2) * R * 0.8, a + 2]); } }
    // thickets lean on the mounds and join them up; open sand stays open
    for (const [x, z, R, d] of mounds) for (let i = 0, n = R > 1.6 ? 2 : 1; i < n; i++) { if (g() < 0.25) continue; const a = g() * 6.283, q = R * (0.95 + g() * 0.5); thicket(x + Math.cos(a) * q, z + Math.sin(a) * q, pick(TOP[zone(d)]), 0.6 + g() * 1.1, d); }
    for (let i = 0; i < 3100; i++) { const x = -110 + g() * 205, z = -72 + g() * 155; if (reefMask(x, z) < 0.3 + g() * 0.3) continue; const d = -this.height(x, z); thicket(x, z, g() < 0.45 && d < 15 ? pick(['stagA', 'stagB', 'finger', 'bushA']) : pick(TOP[zone(d)]), 0.95 + g() ** 2 * 2.2, d); }
    // reef edge: thickets thin out downhill into finger and bush patches, then a rubble apron, then sand
    for (let i = 0; i < 11000; i++) { const x = -110 + g() * 205, z = -72 + g() * 155, m = reefMask(x, z); if (m < 0.06 || m > 0.5) continue; const u = g(), d = -this.height(x, z); if (d > 22) continue; if (u < m * 1.8 - 0.1) thicket(x, z, m > 0.24 ? pick(['stagA', 'finger', 'bushA', 'stagB', 'lobes', 'tableB', 'bushB']) : pick(['finger', 'bushB', 'bushA', 'lobes']), 0.6 + m * 2.6 * (0.6 + g() * 0.6), d, 0.09); else if (u < 0.75) drift(x, z, 1, m); }
    for (let i = 0; i < 16000; i++) { const x = -112 + g() * 208, z = -74 + g() * 158, m = reefMask(x, z), u = g(); if (m > 0.3 + g() * 0.3) { if (u < 0.5) add('algae', x, z, 0.7 + g() * 0.9, { c: hue('algae') }); else if (u < 0.8) add('anemone', x, z, size('anemone'), { c: hue('anemone') }); else if (u < 0.92) drift(x, z, 0.8, 1); } else if (m > 0.05 + g() * 0.12 && u < 0.3) drift(x, z, 0.9, m); }
    // wall: big rocks with their own gardens, and a hedge of gorgonians along the lip
    for (let z = -190; z < 190; z += 7.5) for (const dd of [2, 9, 17]) { let x = 60; while (x < 140 && this.height(x, z) > -(18 + dd * 1.8)) x += 1; x += r() * 2; const k = faces[(r() * 3) | 0], none = x < 62 && this.height(60, z) < -(18 + dd * 1.8) && [this.colliders.length, new Map([...bins].map(([q, l]) => [q, l.length]))]; const zz = z + r() * 4, s = k === 'cliff' ? 1.35 + r() * 0.75 : 1.15 + r() * 0.75, b = k === 'cliff' ? 'boulder4' : k === 'rockface1' ? 'boulder1' : 'boulder5', it = add(b, x, zz, s, { align: 0.45, tilt: 0.5, sink: 0.42, yaw: r() * 6.28, c: tint(), o: 0.75, up: low(x, zz, RAD[b] * s * 0.7) * 0.8 }); solid(it, b); settle(it, b, 15, 17 + dd); /* whole boulders: the scanned faces are open shells, and from the trench one looked into their torn backs */ if (none) { this.colliders.length = none[0]; for (const [q, l] of bins) l.length = none[1].get(q) ?? 0; } } // north of the reef there is no edge to clad: the slabs stood about on the sand and buried the helicopter. Drawn, then dropped, so nothing else moves
    for (let z = -170; z < 150; z += 1.15) { let x = 60; const lip = 13 + g() * 15; while (x < 140 && this.height(x, z) > -lip) x += 0.5; if (x > 138) continue; normal(x, z, N3); if (N3[1] > 0.93) continue; const k = lip < 16 ? pick(['fan', 'shelf', 'lettuce', 'whip', 'tableB']) : pick(['fan', 'whip', 'softtree', 'tubes', 'fan', 'barrel', 'shelf']), c = hue(k); for (let i = 0, n = k === 'barrel' ? 1 : 1 + ((g() * 3) | 0); i < n; i++) { const px = x + (g() - 0.5) * 1.6, pz = z + (g() - 0.5) * 1.6; normal(px, pz, N3); grow(k, px, this.height(px, pz), pz, N3[0], N3[1], N3[2], size(k) * 1.1, near(c)); } }
    for (let i = 0; i < 2600; i++) { const z = -185 + g() * 360, dep = 12 + g() * 34; let x = 62; while (x < 140 && this.height(x, z) > -dep) x += 2; if (x > 138) continue; const px = x + g() * 3; normal(px, z, N3); if (g() < 0.3) emit('algae', px, this.height(px, z), z, N3[0], N3[1], N3[2], 0.45 + g() * 0.7, { align: 0.7, c: hue('algae') }); }
    // deep slope and trench: scattered boulders, deep corals
    for (let i = 0; i < 420; i++) { const a = r() * 6.283, q = 95 + r() * 125, x = Math.cos(a) * q, z = Math.sin(a) * q; const h = this.height(x, z); if (h > -20) continue; const s = 0.4 + r() ** 2 * 1.6, k = boulders[(r() * 4) | 0], it = rock(k, ...this._aside(x, z, s * 2.4 + 0.6), s, { c: [0.8, 0.82, 0.85], o: h > -45 ? 0.6 : 0.25 }); if (r() < 0.65) settle(it, k, h > -50 ? 4 + s * 7 : 3, 40); if (r() < 0.2) add('deepcoral', x + s * 3, z, 0.5 + r() * 0.6, { c: [1, 0.85, 0.95] }); if (s > 0.8 && h > -45) this.homes.ambush.push([x + s * 2, h + 0.5, z, r() * 6]); }
    // around the wreck: its own seed, because this ring decides where the lobsters of day 3 sit. Changing it changes the mission: re-run sim 3
    const w = rng(111);
    const [wx, wz] = PLACES.wreck, bed = this.height(wx, wz); for (let i = 0; i < 46; i++) { const a = w() * 6.283, q0 = 8 + w() * 24, stone = w() < 0.45, s = stone ? 0.3 + w() * 0.6 : 1; let q = q0; while (this.walls.crowded(wx + Math.cos(a) * q, wz + Math.sin(a) * q, stone ? s * 2.4 + 0.9 : 1.6, bed + 3) || this._indoors(wx + Math.cos(a) * q, wz + Math.sin(a) * q)) q += 0.5; const x = wx + Math.cos(a) * q, z = wz + Math.sin(a) * q; if (stone) { const k = boulders[(w() * 4) | 0], it = rock(k, x, z, s); this.homes.crawl.push([x + s * 1.9, 0, z + 0.3, w() * 6]); settle(it, k, 5 + s * 9, 33); } else { const k = pick(['leather', 'fan', 'whip', 'tubes', 'anemone', 'rubble', 'algae']), c = hue(k); for (let j = 0; j < 3; j++) add(k, x + (g() - 0.5) * 1.6, z + (g() - 0.5) * 1.6, size(k), { align: 0.5, c: near(c) }); if (k !== 'rubble' && k !== 'algae') this._spread(x, z, 0.9); } }
    WRECK.crawl.forEach(([x, z], i) => this.homes.crawl.push([wx + x, 0, wz + z, i])); this.homes.moray.unshift(...WRECK.moray.map(([x, y, z, a]) => [wx + x, bed + y, wz + z, a])); // first in the list: Fish only fills the first fourteen
    // kelp forest on the north slope with brown algae at its feet, sea grass meadows on sand
    for (let i = 0; i < 3400; i++) { const x = -110 + r() * 200, z = -152 + r() * 100, h = this.height(x, z); if (h > -15 || h < -36 || Math.hypot(x - wx, z - wz) < 19 || fbm(x * 0.035 + 20, z * 0.035, 2) < 0.02 + r() * 0.2) continue; const s = 0.75 + r() * 0.65; add(r() < 0.5 ? 'kelpA' : 'kelpB', x, z, s, { align: 0, sy: Math.min(s * (0.8 + r() * 0.5), (-h - 1.5) / 11.5), c: hue('kelpA') }); add('algae', x + (g() - 0.5) * 2, z + (g() - 0.5) * 2, 1.2 + g() * 1.3, { c: hue('algae') }); if (r() < 0.18) rock(boulders[(r() * 4) | 0], x, z, 0.2 + r() * 0.3); }
    this._meadows(add, hue, near);
    for (let i = 0; i < 260; i++) { const a = r() * 6.283, q = Math.sqrt(r()) * 100, x = Math.cos(a) * q, z = Math.sin(a) * q; add('shell', x, z, 0.6 + r() * 0.8, { sink: -0.02, tilt: 1 }); if (i % 6 === 0) { const s = 0.3 + r() * 0.5; add('rocks', x + 4, z, s, { sink: 0.15, c: tint(), o: 0.5, up: low(x + 4, z, s * 1.6) * 1.2 }); } }

    // The first thing anyone sees: a bommie in full bloom between the boat and the day 1 reef. Comes last, so it moves nothing else.
    { const x = 11.4, z = 1.2, C = { tableA: [1.2, 1.02, 0.7], tableB: [1.0, 1.02, 0.66], stagA: [1.35, 1.2, 0.98], lobes: [1.15, 1.02, 0.78], fan: [1.3, 0.5, 0.36], softtree: [1.2, 0.62, 0.7], bushB: [1.2, 0.76, 0.8] }; settle(rock('boulder2', x, z, 1.9, { o: 1, tilt: 0.1, sink: 0.12 }), 'boulder2', 60, 10, { top: ['tableA', 'stagA', 'tableB', 'tableA', 'bushB'], side: ['lobes', 'bushB', 'fan'], shade: ['fan', 'softtree'], C });
      for (const [k, dx, dz, s] of [['lobes', -5.2, 0.6, 1.8], ['stagA', -4.2, 3.2, 1.3], ['stagA', -4.9, 3.9, 1.15], ['stagA', -3.5, 4.1, 1.2], ['stagA', -4.3, 4.6, 0.95], ['tableA', -4.6, -2.1, 1.3], ['fan', -4.4, -0.6, 1.6], ['fan', -4.2, 1.9, 1.25], ['bushB', -6.1, -0.6, 1.2], ['bushB', -5.7, 2.3, 1]]) { normal(x + dx, z + dz, N3); grow(k, x + dx, this.height(x + dx, z + dz), z + dz, N3[0], N3[1], N3[2], s, near(C[k])); } this._spread(x - 2, z + 1, 4.2); }

    this._garnish(emit, hue, near, size, pick);
    { // the helicopter lies in a clearing of the kelp, with thirty years of tenants round her
      const [hx, hz] = PLACES.heli, q = rng(58); for (const k of ['kelpA', 'kelpB']) if (bins.has(k)) bins.set(k, bins.get(k).filter((i) => Math.hypot(i.x - hx, i.z - hz) > 7.5));
      for (let i = 0; i < 26; i++) { const a = q() * 6.283, d = 2.2 + q() * 4.2, x = hx + Math.cos(a) * d, z = hz + Math.sin(a) * d, k = pick(['softtree', 'whip', 'leather', 'tubes', 'algae', 'rubble', 'anemone', 'algae'], q); add(k, x, z, size(k, q()) * 0.8, { align: 0.5, c: near(hue(k)) }); if (i % 4 === 0) this._spread(x, z, 0.8); } }
    for (const [k, items] of bins) {
      const f = flora.kinds[k]; if (f) { this.scatters.push(new Scatter(scene, f.lods, f.mat, items, { kind: k, far: f.far, lod: f.lod, cast: f.cast ?? 0, depth: f.depth })); continue; }
      const big = /boulder|rockface|cliff|rocks/.test(k); this.scatters.push(new Scatter(scene, lods[k], F.scanMaterial(A[k].material, big), items, { kind: k, far: big ? 78 : 46, lod: big ? [4.5, 13] : [2.8, 8.5], cast: k === 'shell' ? 0 : 2 }));
    }
    this.count = [...bins.values()].reduce((a, b) => a + b.length, 0); this.census = Object.fromEntries([...bins].map(([k, v]) => [k, v.length]));
  }

  /** Sea grass creeps: every meadow is one clone with one colour, tall in the middle, thin and short at a ragged rim, a few runners outside. Own seed. */
  _meadows(add, hue, near) {
    const g = rng(623), free = (x, z) => reefMask(x, z) < 0.2 && this.grown[Math.round((z - H0) / S) * HN + Math.round((x - H0) / S)] < 0.1 && Math.hypot(x, z) > 4, beds = [];
    for (let i = 0; i < 2600 && beds.length < 95; i++) {
      const cx = -120 + g() * 215, cz = -75 + g() * 160; if (!free(cx, cz) || noise(cx * 0.055 + 4, cz * 0.055) < 0.16 + g() * 0.14) continue; const R = 1.6 + g() ** 1.6 * 3.4; if (beds.some((b) => (b[0] - cx) ** 2 + (b[1] - cz) ** 2 < ((b[2] + R) * 0.8) ** 2)) continue; beds.push([cx, cz, R]);
      const c = hue('grass'), tall = 0.8 + g() * 0.45, st = 0.46, a = g() * 6.283, ca = Math.cos(a), sa = Math.sin(a), ph = g() * 90, n = Math.ceil(R * 1.5 / st);
      for (let j = -n; j <= n; j++) for (let k = -n; k <= n; k++) {
        const u = (k + (j & 1) * 0.5 + (g() - 0.5) * 0.8) * st, w = (j * 0.87 + (g() - 0.5) * 0.8) * st, x = cx + (u * ca - w * sa) * 1.25, z = cz + (u * sa + w * ca) * 0.85, e = 1 - Math.hypot(u, w) / R + 0.55 * noise(x * 0.45 + ph, z * 0.45) + 0.2 * noise(x * 1.4, z * 1.4 + ph); // > 0 inside
        if (e < 0 ? e < -0.28 || g() > 0.07 : g() > 0.55 + e * 3) continue; if (!free(x, z)) continue; const q = Math.min(1, Math.max(0, e * 2.2)); add('grass', x, z, (0.66 + 0.34 * q) * (0.85 + g() * 0.3), { align: 0.8, sy: tall * (0.5 + 0.5 * q) * (0.85 + g() * 0.3), c: near(c) }); if (e > 0) this._spread(x, z, 0.1 + q * 0.4, this.litter, 0.25 + 0.5 * q, 0.8);
      }
    }
  }

  _indoors(x, z, h = this.height(...PLACES.wreck) + 1.2, L = WRECK.rooms) {
    const wx = PLACES.wreck[0], wz = PLACES.wreck[1], wy = this.height(wx, wz); for (const { m, t, a, b } of L) { const p = x - wx - t[0], y = h - wy - t[1], q = z - wz - t[2], u = m[0] * p + m[1] * y + m[2] * q, w = m[3] * p + m[4] * y + m[5] * q, v = m[6] * p + m[7] * y + m[8] * q; if (u > a[0] && u < b[0] && v > a[2] && v < b[2] && w > a[1] && w < b[1]) return true; } return false;
  }
  /** Out of the wreck, straight away from its middle; off the helicopter too. */
  _aside(x, z, R) { const [wx, wz] = PLACES.wreck, d = Math.hypot(x - wx, z - wz) || 1, y = this.height(wx, wz) + 3; for (let i = 0; i < 60 && d < 30 && (this.walls.crowded(x, z, R, y) || this._indoors(x, z)); i++) { x += (x - wx) / d * 0.5; z += (z - wz) / d * 0.5; } const [hx, hz] = PLACES.heli, e = Math.hypot(x - hx, z - hz) || 1, far = 5.5 + R; return e < far ? [hx + (x - hx) / e * far, hz + (z - hz) / e * far] : [x, z]; }

  /** Thirty years of growth on the wreck: soft trees and whips where the current reaches, sponges under the overhangs, weed on the decks. Own seed; comes after everything else, so it moves nothing. */
  _garnish(emit, hue, near, size, pick) {
    const packs = this.game.assets.packs, G = packs?.wreck?.hull_lod0; if (!G) return; const r = rng(77), [wx, wz] = PLACES.wreck, by = this.height(wx, wz); G.userData.shadow = [0, G.index.count]; const P = this._samples(G, 2600, r), took = [], C = {}, up = new THREE.Vector3(), at = new THREE.Vector3(), t0 = new THREE.Vector3(), t1 = new THREE.Vector3(), f0 = new THREE.Vector3(), f1 = new THREE.Vector3(); let big = 0, weed = 0;
    /** Steel under the whole foot? Rails, wires and torn lips carry nothing. */
    const holds = (x, y, z, nx, ny, nz, R) => { t0.set(ny, -nx, 0); if (t0.lengthSq() < 0.05) t0.set(0, nz, -ny); t0.normalize(); t1.set(nx, ny, nz).cross(t0); for (let k = 0; k < 5; k++) { const c = k < 4 ? R * [1, -1, 0, 0][k] : 0, d = k < 4 ? R * [0, 0, 1, -1][k] : 0; f0.set(x, y, z).addScaledVector(t0, c).addScaledVector(t1, d); f1.copy(f0); f0.x += nx * 0.12; f0.y += ny * 0.12; f0.z += nz * 0.12; f1.x -= nx * 0.12; f1.y -= ny * 0.12; f1.z -= nz * 0.12; if (this.walls.ray(f0, f1) < 0) return false; } return true; };
    /** Share of the open sky over a spot on the hull, 0..1. */
    const sky = (x, y, z, nx, ny, nz) => { let n = 0, open = 0; f0.set(x + nx * 0.1, y + ny * 0.1 + 0.03, z + nz * 0.1); for (let i = 0; i < 12; i++) { const h = 0.25 + 0.75 * ((i + 0.5) / 12), c = Math.sqrt(1 - h * h), a = i * 2.39996, dx = Math.cos(a) * c, dz = Math.sin(a) * c; n += h; f1.set(f0.x + dx * 14, f0.y + h * 14, f0.z + dz * 14); if (dx * nx + h * ny + dz * nz > 0 && this.walls.ray(f0, f1) < 0) open += h; } return open / n; };
    /** Does it look into a room or the well of a hatch? Its near side may be lit through the opening, and still a coral there reads as a sticker on black steel. */
    const inside = (x, y, z, nx, ny, nz) => { for (let d = 0.05; d < 1.15; d += 0.15) if (this._indoors(x + nx * d, z + nz * d, y + ny * d) || this._indoors(x + nx * d, z + nz * d, y + ny * d, WRECK.wells)) return true; return false; };
    // o >= 1: a flat holdfast instead of a root (flora.js): plates are thin, and what grows outside must not come through into the room
    const put = (k, x, y, z, nx, ny, nz, s, o) => this.garnish.push(emit(k, x, y, z, nx, ny, nz, s, { align: 1, yaw: k === 'fan' || k === 'whip' ? (g77() - 0.5) * 0.7 : undefined, c: near((C[k] ??= hue(k))), o: 2 - Math.min(1, 0.12 + o) })), g77 = rng(78); this.garnish = [];
    for (let i = 0; i < P.length; i += 6) {
      const nx = P[i + 3], ny = P[i + 4], nz = P[i + 5], x = P[i] + wx, y = P[i + 1] + by, z = P[i + 2] + wz; if (P[i + 1] < 0.7 || y < this.height(x, z) + 0.3) continue; at.set(x + nx * 0.12, y + ny * 0.12, z + nz * 0.12); up.copy(at).add(v0.set(3, 12, 2)); if (this.walls.ray(at, up) >= 0 || inside(x, y, z, nx, ny, nz)) continue; // only where light falls
      const top = ny > 0.55, zone = noise(x * 0.24 + 5, z * 0.24 + y * 0.2); let k = null; if (top) k = zone > 0.12 ? pick(['softtree', 'leather', 'leather', 'anemone', 'tubes'], r) : zone < -0.12 ? pick(['whip', 'fan', 'anemone', 'tubes'], r) : 'anemone'; else if (ny > -0.2) k = zone > 0 ? pick(['softtree', 'anemone', 'shelf', 'leather'], r) : pick(['fan', 'whip', 'shelf', 'anemone'], r);
      if (k && !top && P[i + 1] > 3.6) { const { m, t } = WRECK.rooms[0], u = m[0] * (P[i] - t[0]) + m[1] * (P[i + 1] - t[1]) + m[2] * (P[i + 2] - t[2]); if (u > 7.4 && u < 11.6) k = null; } // nothing grows over her name
      const want = k && big < 120 && r() < (top ? 0.42 : 0.16), small = weed < 420 && ny > 0.2; if (!want && !small) continue; const o = sky(x, y, z, nx, ny, nz); if (o < 0.28) continue;
      if (want) { const s = size(k, r()) * (0.55 + r() * 0.4), R = s * 0.34; if (!took.some((q) => (q[0] - x) ** 2 + (q[1] - y) ** 2 + (q[2] - z) ** 2 < (q[3] + R) ** 2) && holds(x, y, z, nx, ny, nz, s * 0.3)) { put(k, x, y, z, nx, ny, nz, s, o); took.push([x, y, z, R]); big++; continue; } }
      if (small && holds(x, y, z, nx, ny, nz, 0.07)) { put('algae', x, y, z, nx, ny, nz, 0.35 + r() * 0.6, o); weed++; }
    }
    { // and on the heads of the basalt that stands up into the light
      const q = rng(79), [bx, bz] = DEEP.at, y0 = this.height(bx, bz); for (const [px, py, pz] of DEEP.perch ?? []) for (let i = 0; i < 2; i++) { const k = pick(['fan', 'whip', 'softtree', 'tubes', 'fan', 'algae', 'anemone', 'lobes'], q); emit(k, bx + px + (q() - 0.5) * 0.9, y0 + py - 0.03, bz + pz + (q() - 0.5) * 0.9, 0, 1, 0, size(k, q()), { align: 1, tilt: 0.3, yaw: k === 'fan' ? (q() - 0.5) * 0.8 + 1.57 : undefined, c: near(hue(k)), o: 1 }); } }
  }

  _wreck() {
    const A = this.A, put = (k, x, y, z, ry, rx = 0, rz = 0, s = 1) => { const m = new THREE.LOD(); A[k].lods.forEach((g, i) => { const q = new THREE.Mesh(g, A[k].material); q.castShadow = q.receiveShadow = true; m.addLevel(q, [0, 22, 48][i]); }); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.scale.setScalar(s); this.scene.add(m); m.updateMatrixWorld(true); return m; };
    { const [x, z] = PLACES.wreck; buildWreck(this, x, this.height(x, z), z); const [a, b] = DEEP.at; buildDeep(this, a, this.height(a, b), b); }
    A.helicopter.material.side = THREE.DoubleSide; const [hx, hz] = PLACES.heli; const heli = put('helicopter', hx, this.height(hx, hz) - 1.05, hz, 1.1, 0.07, 0.17); { const m = A.helicopter.material, was = m.onBeforeCompile; if (!m.userData.dry) { m.userData.dry = true; m.customProgramCacheKey = () => 'heli'; m.onBeforeCompile = (s, q) => { was?.call(m, s, q); s.fragmentShader = s.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n { float l = dot(diffuseColor.rgb, vec3(.4, .3, .3)); diffuseColor.rgb = mix(vec3(1.02, .97, .84) * l * 1.35, diffuseColor.rgb, .16); }'); }; } } // the scan was lit by blue-green water: take that out, ours comes on top
    this._voxel(heli, A.helicopter.lods[2], 0.8);
  }
  /** Sphere colliders on the occupied voxels of a mesh's surface. */
  _voxel(o, g, s) { const P = g.attributes.position, I = g.index.array, seen = new Set(), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(); for (let t = 0; t < I.length; t += 3) { a.fromBufferAttribute(P, I[t]).applyMatrix4(o.matrixWorld); b.fromBufferAttribute(P, I[t + 1]).applyMatrix4(o.matrixWorld); c.fromBufferAttribute(P, I[t + 2]).applyMatrix4(o.matrixWorld); const n = Math.max(1, Math.ceil(Math.max(a.distanceTo(b), a.distanceTo(c), b.distanceTo(c)) / s)); for (let i = 0; i <= n; i++) for (let j = 0; j <= n - i; j++) { const u = i / n, w = j / n; const x = Math.round((a.x + (b.x - a.x) * u + (c.x - a.x) * w) / s), y = Math.round((a.y + (b.y - a.y) * u + (c.y - a.y) * w) / s), z = Math.round((a.z + (b.z - a.z) * u + (c.z - a.z) * w) / s); const k = `${x},${y},${z}`; if (seen.has(k)) continue; seen.add(k); if (y * s < this.height(x * s, z * s) - 0.5) continue; this.colliders.push({ x: x * s, y: y * s, z: z * s, r: s * 0.62, f: 1 }); } } }

  update(cam, force) {
    // Cull with the widest view the diver can have, not the present one: aiming zooms in, and letting go must not leave bare rock at the sides.
    // The slack allowed here (0.77 m, 0.04 rad) is what Scatter.update pads every colony with.
    const fov = Math.max(cam.fov, (this.game.settings?.fov ?? 0) + 7); if (!force && this.last.distanceToSquared(cam.position) < 0.6 && this.lastQ.angleTo(cam.quaternion) < 0.04 && Math.abs(fov - this.lastFov) < 0.1 && this.lastAsp === cam.aspect) return; this.last.copy(cam.position); this.lastQ.copy(cam.quaternion); this.lastFov = fov; this.lastAsp = cam.aspect;
    const t = cam.near * Math.tan(fov * Math.PI / 360), w = t * cam.aspect; M4.makePerspective(-w, w, t, -t, cam.near, cam.far, cam.coordinateSystem, cam.reversedDepth).multiply(cam.matrixWorldInverse); this.frustum.setFromProjectionMatrix(M4); const q = { low: 0.6, medium: 0.9, high: 1.25 }[this.game.quality]; const under = cam.position.y < 0.3; this.flora.msaa.value = this.game.quality === 'low' ? 0 : 1;
    for (const s of this.scatters) s.update(cam, this.frustum, q);
    if (this.deep) this.deep.visible = Math.hypot(cam.position.x - DEEP.at[0], cam.position.z - DEEP.at[1]) < 130;
    for (const c of this.chunks) { const d = Math.hypot(c.x - cam.position.x, c.z - cam.position.z); c.hi.visible = d < 62; c.lo.visible = !c.hi.visible && d < (under ? 170 : 90); }
  }
}
