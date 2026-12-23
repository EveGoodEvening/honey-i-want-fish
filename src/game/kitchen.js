// Effects of the galley: gas flames, wok fire, steam, spitting oil, poured liquid, and the sea in the porthole. CookScene moves them.
import * as THREE from 'three';
import { SKY_GLSL } from '../gfx/Surface.js';

const TAU = Math.PI * 2;
const NOISE = 'float hs(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); } float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f *= f * (3. - 2. * f); return mix(mix(hs(i), hs(i + vec2(1., 0.)), f.x), mix(hs(i + vec2(0., 1.)), hs(i + 1.), f.x), f.y); } float fb(vec2 p){ return vn(p) * .55 + vn(p * 2.1 + 7.) * .3 + vn(p * 4.3 + 3.) * .15; }';
const glow = (o) => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, ...o });

/** Ring of gas jets: two crossed cards each, leaning outwards under the pan. */
export function gasRing(n, r) {
  const P = [], U = [], S = [], I = []; for (let j = 0; j < n; j++) for (let c = 0; c < 2; c++) { const a = j / n * TAU, k = P.length / 3; for (let q = 0; q < 4; q++) { const s = q & 1 ? 1 : -1, y = q >> 1; P.push(Math.cos(a), y, Math.sin(a)); U.push(s, y); S.push(c, j * 1.7); } I.push(k, k + 1, k + 2, k + 2, k + 1, k + 3); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setAttribute('s', new THREE.Float32BufferAttribute(S, 2)); g.setIndex(I);
  const u = { t: { value: 0 }, h: { value: 0.5 }, r: { value: r } };
  const m = new THREE.Mesh(g, glow({ uniforms: u, vertexShader: 'attribute vec2 s; uniform float t, h, r; varying vec2 q; varying float f; void main(){ q = uv; f = .86 + .14 * sin(t * 17. + s.y * 9.) * sin(t * 11.3 + s.y * 5.); float H = (.014 + .034 * h) * f; vec2 d = position.xz; vec2 w = s.x < .5 ? vec2(-d.y, d.x) : d * .8; float y = position.y; vec3 p = vec3(d.x * (r + y * H * 1.05), y * H, d.y * (r + y * H * 1.05)); p.xz += w * uv.x * (.0046 + .0016 * h); gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.); }', fragmentShader: 'varying vec2 q; varying float f; uniform float h; void main(){ float w = abs(q.x), y = q.y; float body = smoothstep(1., .1, w / (1.02 - y * y * .95)) * smoothstep(1., .55, y); float core = smoothstep(.55, 0., w / (1. - y * 1.2)) * smoothstep(.62, .1, y); vec3 c = mix(vec3(.05, .16, 1.), vec3(.16, .42, 1.), y) * body * (.55 + .5 * smoothstep(.0, .3, y)) + vec3(.35, .85, 1.) * core * .9 + vec3(1., .45, .12) * body * smoothstep(.55, .95, y) * h * .55; gl_FragColor = vec4(c * 1.7, 1.); }' }));
  m.frustumCulled = false; m.renderOrder = 3; m.u = u; return m;
}

/** Burning oil: tongues that always face the viewer, each born somewhere on an ellipse (w = half axes), climbing, narrowing and dying on its own clock.
 *  k: 0 = out; h: height of the tallest; edge 1: they stand only along the rim (round a slab), 0: all over the pan. */
export function wokFire(n = 34) {
  const P = [], U = [], S = [], I = []; for (let j = 0; j < n; j++) { const k = P.length / 3, a = j * 2.39996, r = Math.sqrt((j + 0.5) / n), z = (j * 0.7549) % 1; for (let q = 0; q < 4; q++) { P.push(Math.cos(a) * r, 0, Math.sin(a) * r); U.push(q & 1 ? 1 : -1, q >> 1); S.push(z, r); } I.push(k, k + 1, k + 2, k + 2, k + 1, k + 3); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setAttribute('s', new THREE.Float32BufferAttribute(S, 2)); g.setIndex(I); const u = { t: { value: 0 }, k: { value: 0 }, h: { value: 0.2 }, edge: { value: 0 }, w: { value: new THREE.Vector2(0.1, 0.1) } };
  const m = new THREE.Mesh(g, glow({ uniforms: u, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, vertexShader: `attribute vec2 s; uniform float t, k, h, edge; uniform vec2 w; varying vec2 q; varying vec3 f;
void main(){ q = uv; float z = s.x, l = fract(t * (1.15 + z * .9) + z * 9.7); float in_ = 1. - s.y * s.y * .55 * (1. - edge); // tallest in the middle of the pan
  float H = h * (.40 + .60 * fract(z * 5.71)) * in_ * (.62 + .38 * k) * smoothstep(-.1, .30, l) * (1. - .25 * l), W = H * (.40 + .24 * fract(z * 11.3)) * (1. - .25 * l) + .004;
  vec2 d = mix(position.xz, position.xz / s.y, edge) * w * (1. - .30 * l * (1. - edge)); vec4 v = modelViewMatrix * vec4(d.x, l * l * h * .55 * in_, d.y, 1.); vec3 up = mat3(viewMatrix) * vec3(0., 1., 0.), sd = normalize(cross(up, -v.xyz)); float y = uv.y;
  v.xyz += sd * (uv.x * W + sin(t * (5. + z * 4.) + z * 40. + y * 2.6) * H * .10 * y) + up * y * H; f = vec3(z, smoothstep(0., .16, l) * (1. - smoothstep(.50, 1., l)), l); gl_Position = projectionMatrix * v; }`, fragmentShader: NOISE + `uniform float t, k; varying vec2 q; varying vec3 f;
void main(){ float y = q.y, n = fb(vec2(q.x * 1.25 + f.x * 37., y * 1.7 - t * 2.4 - f.x * 9.)), m = fb(vec2(q.x * 2.9 - f.x * 21., y * 3.2 - t * 3.7)); float x = q.x + (n - .5) * 2.3 * y; float w = (.16 + .74 * smoothstep(-.12, .26, y)) * pow(1. - y, .75) + .001; float b = 1. - abs(x) / w; // drop shape, licked thin at the tip
  float d = smoothstep(.0, .62, b + (m - .5) * (.6 + 1.5 * y)) * smoothstep(0., .14, y) * smoothstep(1., .80, y); float core = smoothstep(.35, 1., b) * (1. - smoothstep(.12, .75, y)); vec3 c = mix(vec3(1., .20, .025), vec3(1., .50, .10), d); c = mix(c, vec3(1., .80, .40), core * .8); float a = d * f.y * min(k * 1.25, 1.); gl_FragColor = vec4(c * a * (.50 + .45 * core), a * .28); }` }));
  m.frustumCulled = false; m.renderOrder = 5; m.u = u; return m;
}

/** Soft steam: `at` is the source, `wide` its half size, k the density, up the height it reaches. */
export function steam(n = 64) {
  const P = new Float32Array(n * 3); for (let i = 0; i < n; i++) { const a = i * 2.39996, r = Math.sqrt((i + 0.5) / n); P[i * 3] = Math.cos(a) * r; P[i * 3 + 1] = (i * 0.618) % 1; P[i * 3 + 2] = Math.sin(a) * r; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); const u = { t: { value: 0 }, k: { value: 0 }, px: { value: 600 }, at: { value: new THREE.Vector3() }, wide: { value: new THREE.Vector2(0.1, 0.06) }, up: { value: 0.4 }, tint: { value: new THREE.Vector3(1, 0.9, 0.78) } };
  const m = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: u, transparent: true, depthWrite: false, vertexShader: 'uniform float t, px, up; uniform vec3 at; uniform vec2 wide; varying float a, z; varying vec2 d; void main(){ float s = fract(position.x * 7.31 + position.z * 3.7); float l = fract(position.y + t * (.13 + s * .10)); a = smoothstep(0., .18, l) * pow(1. - l, 1.6); z = s; d = vec2(sin(s * 40.), cos(s * 40.)); vec3 p = at + vec3(position.x * wide.x * (1. + l * .5), l * up, position.z * wide.y * (1. + l * .5)); p.x += sin(t * .6 + s * 18. + l * 5.) * .05 * l; p.z += cos(t * .5 + s * 11. + l * 4.) * .03 * l; vec4 m = viewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * m; gl_PointSize = (.05 + l * .20) * (.6 + up) * px / -m.z; }', fragmentShader: NOISE + 'uniform float k, t; uniform vec3 tint; varying float a, z; varying vec2 d; void main(){ vec2 q = gl_PointCoord * 2. - 1.; q = mat2(d.y, d.x, -d.x, d.y) * q; float n = fb(q * 1.7 + z * 40. + vec2(0., t * .25)); float r = length(q) + (n - .5) * .9; gl_FragColor = vec4(tint * .62, smoothstep(.95, .05, r) * a * k * .13); }' }));
  m.frustumCulled = false; m.renderOrder = 6; m.u = u; return m;
}

/** Small ballistic drops: oil spitting, splashes, crumbs. */
export class Drops {
  constructor(n = 110) {
    this.n = n; this.i = 0; this.p = new Float32Array(n * 3); this.v = new Float32Array(n * 3); this.l = new Float32Array(n); this.floor = new Float32Array(n); this.c = new Float32Array(n * 4); const g = this.g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(this.p, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('c', new THREE.BufferAttribute(this.c, 4).setUsage(THREE.DynamicDrawUsage)); this.u = { px: { value: 600 } };
    this.m = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: this.u, transparent: true, depthWrite: false, vertexShader: 'attribute vec4 c; uniform float px; varying vec3 k; void main(){ k = c.rgb; vec4 m = viewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * m; gl_PointSize = c.a * px / -m.z; }', fragmentShader: 'varying vec3 k; void main(){ vec2 q = gl_PointCoord * 2. - 1.; float r = dot(q, q); if (r > 1.) discard; float h = smoothstep(.35, 0., length(q - vec2(-.3, -.35))); gl_FragColor = vec4(k * (.75 + .4 * (1. - q.y) * .5) + h * .7, smoothstep(1., .7, r)); }' })); this.m.frustumCulled = false; this.m.renderOrder = 4;
  }
  /** n drops from a point; speed m/s upwards, wide sideways; size metres; floor = height where they die. */
  burst(x, y, z, n, up, wide, size, r, g, b, floor = -9) { for (let q = 0; q < n; q++) { const i = this.i = (this.i + 1) % this.n, a = Math.random() * TAU, w = wide * Math.sqrt(Math.random()); this.p[i * 3] = x; this.p[i * 3 + 1] = y; this.p[i * 3 + 2] = z; this.v[i * 3] = Math.cos(a) * w; this.v[i * 3 + 1] = up * (0.5 + Math.random() * 0.7); this.v[i * 3 + 2] = Math.sin(a) * w; this.l[i] = 1.2; this.floor[i] = floor; this.c[i * 4] = r; this.c[i * 4 + 1] = g; this.c[i * 4 + 2] = b; this.c[i * 4 + 3] = size * (0.6 + Math.random() * 0.8); } }
  update(dt) { const { p, v, l, c } = this; for (let i = 0; i < this.n; i++) { if (l[i] <= 0) { c[i * 4 + 3] = 0; continue; } l[i] -= dt; v[i * 3 + 1] -= 9.8 * dt; for (let k = 0; k < 3; k++) p[i * 3 + k] += v[i * 3 + k] * dt; if (p[i * 3 + 1] < this.floor[i]) l[i] = 0; } this.g.attributes.position.needsUpdate = this.g.attributes.c.needsUpdate = true; }
}

/** Glass mixing bowl: outer and inner wall. r(y) of the inside is shared with the liquid. */
export const BOWL = { h: 0.062, r: (y) => 0.028 + 0.046 * Math.pow(Math.max(0, y) / 0.062, 0.62), y0: 0.006 };
export function glassBowl() {
  const p = [[0, 0], [0.026, 0], [0.028, 0.0015]]; for (let i = 0; i <= 10; i++) { const y = BOWL.h * i / 10; p.push([BOWL.r(y) + 0.0028, BOWL.y0 + y - 0.003 * (1 - i / 10)]); } p.push([BOWL.r(BOWL.h) + 0.0034, BOWL.y0 + BOWL.h + 0.0016], [BOWL.r(BOWL.h) + 0.0012, BOWL.y0 + BOWL.h + 0.0026], [BOWL.r(BOWL.h), BOWL.y0 + BOWL.h]); for (let i = 9; i >= 0; i--) { const y = BOWL.h * i / 10; p.push([BOWL.r(y), BOWL.y0 + y]); } p.push([0, BOWL.y0]);
  return new THREE.LatheGeometry(p.map(([x, y]) => new THREE.Vector2(x, y)), 56);
}
/** Liquid standing in that bowl up to level 0..1; ripples while something falls in. */
export class Pool {
  constructor(mat) { const N = this.N = 36, K = this.K = 15; this.g = new THREE.BufferGeometry(); this.p = new Float32Array(N * K * 3); const I = []; for (let k = 0; k < K - 1; k++) for (let j = 0; j < N; j++) { const a = k * N + j, b = k * N + (j + 1) % N; I.push(a, a + N, b, b, a + N, b + N); } this.g.setIndex(I); this.g.setAttribute('position', new THREE.BufferAttribute(this.p, 3).setUsage(THREE.DynamicDrawUsage)); this.g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(N * K * 3), 3).setUsage(THREE.DynamicDrawUsage)); this.m = new THREE.Mesh(this.g, mat); this.m.frustumCulled = false; this.was = -1; this.amp = 0; }
  /** Heights of the surface above the bowl's foot. */
  top(l) { return BOWL.y0 + Math.max(0.0015, l * BOWL.h); }
  set(l, t, amp = 0, x0 = 0, z0 = 0) {
    this.m.visible = l > 0.004; if (!this.m.visible || (this.was === l && amp < 0.01 && this.amp < 0.01)) return; this.was = l; this.amp = amp; const { N, K, p } = this, q = this.g.attributes.normal.array, H = l * BOWL.h, W = 6, R = BOWL.r(H) - 0.0004;
    for (let k = 0; k < K; k++) for (let j = 0; j < N; j++) { const a = j / N * TAU, c = Math.cos(a), s = Math.sin(a), i = (k * N + j) * 3; let r, y, nx, ny = 1, nz; if (k < W) { const f = k / (W - 1); r = BOWL.r(H * f) - 0.0004; y = H * f; nx = c * 0.9; nz = s * 0.9; ny = -0.4; } else { const f = 1 - (k - W) / (K - 1 - W); r = R * f; const x = c * r - x0, z = s * r - z0, d = Math.hypot(x, z) + 1e-4, e = amp * Math.exp(-d * 34), w = Math.sin(d * 420 - t * 34); y = H + e * w * 0.0007 + (f > 0.98 ? 0.0006 : 0); const sl = -e * Math.cos(d * 420 - t * 34) * 0.26; nx = x / d * sl; nz = z / d * sl; } p[i] = c * r; p[i + 1] = BOWL.y0 + y; p[i + 2] = s * r; const L = Math.hypot(nx, ny, nz); q[i] = nx / L; q[i + 1] = ny / L; q[i + 2] = nz / L; }
    this.g.attributes.position.needsUpdate = this.g.attributes.normal.needsUpdate = true;
  }
}
/** Clear liquid (wine, oil): what lies behind shows through, dyed by the length of the way through it. mode 0: standing in the bowl, 1: a thread of radius r, 2: a film.
 *  Multiplies the picture, so its shine is a second mesh on the same geometry (CookScene.shine). k: absorption per metre of red, green, blue. */
export function clearLiquid(k, mode, r = 0.004) {
  return new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: mode === 0 ? THREE.FrontSide : THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor, uniforms: { k, r: { value: r }, mode: { value: mode } }, vertexShader: 'varying vec3 p, n, v; varying float o; void main(){ p = position; o = normal.y; vec4 m = modelViewMatrix * vec4(position, 1.); v = -m.xyz; n = normalMatrix * normal; gl_Position = projectionMatrix * m; }',
    fragmentShader: `uniform vec3 k; uniform float r, mode; varying vec3 p, n, v; varying float o; void main(){ float c = abs(dot(normalize(n), normalize(v))), d; if (mode < .5) { float w = pow(max(length(p.xz) - .028, 0.) / .046, 1.613) * .062; d = o < 0. ? length(p.xz) * 2. * c : max(p.y - .006 - w, 0.) / max(c, .45) + .0012; /* through the wall: across the bowl */ } else if (mode < 1.5) d = r * 2. * (.35 + c) * 2.4; else d = .010 * smoothstep(1.1, .75, length(p.xy)); gl_FragColor = vec4(exp(-k * d), 1.); }` });
}
/** A falling thread of liquid from `a`, leaving with velocity vx / vz, down to height y1. */
export class Stream {
  constructor(mat) { const N = this.N = 26, K = this.K = 8, I = []; for (let i = 0; i < N - 1; i++) for (let k = 0; k < K; k++) { const a = i * K + k, b = i * K + (k + 1) % K; I.push(a, b, a + K, b, b + K, a + K); } this.g = new THREE.BufferGeometry(); this.p = new Float32Array(N * K * 3); this.g.setAttribute('position', new THREE.BufferAttribute(this.p, 3).setUsage(THREE.DynamicDrawUsage)); this.g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(N * K * 3), 3).setUsage(THREE.DynamicDrawUsage)); this.g.setIndex(I); this.m = new THREE.Mesh(this.g, mat); this.m.frustumCulled = false; this.m.visible = false; this.head = this.tail = 0; this.x = this.z = 0; }
  update(dt, on, a, vx, vz, y1, r0, t) {
    const T = Math.sqrt(Math.max(0.01, 2 * (a.y - y1) / 9.8)); if (on) { if (this.tail > 0) this.head = this.tail = 0; this.head = Math.min(1, this.head + dt / T); } else if (this.head > 0) { this.head = Math.min(1, this.head + dt / T); this.tail += dt / T; if (this.tail >= 1) this.head = this.tail = 0; }
    this.x = a.x + vx * T; this.z = a.z + vz * T; this.hit = this.head >= 1; if (!(this.m.visible = this.head > this.tail)) return; const { N, K, p } = this, q = this.g.attributes.normal.array;
    for (let i = 0; i < N; i++) { const s = this.tail + (this.head - this.tail) * i / (N - 1), w = s * T, x = a.x + vx * w, z = a.z + vz * w, y = a.y - 4.9 * w * w, r = r0 / Math.sqrt(1 + w * 5) * (1 + 0.16 * Math.sin(s * 34 - t * 46) * s + 0.1 * Math.sin(s * 71 - t * 83)) * (i === N - 1 && this.head < 1 ? 0.3 : 1) * (this.tail > 0 ? Math.min(1, 0.12 + i / (N - 1) * 1.7) * (1 + 0.55 * this.tail * Math.sin(s * 58 - t * 20)) : 1); /* the end thins out and gathers into drops */ for (let k = 0; k < K; k++) { const b = k / K * TAU, j = (i * K + k) * 3, c = Math.cos(b), d = Math.sin(b); p[j] = x + c * r; p[j + 1] = y; p[j + 2] = z + d * r; q[j] = c; q[j + 1] = 0; q[j + 2] = d; } }
    this.g.attributes.position.needsUpdate = this.g.attributes.normal.needsUpdate = true;
  }
}

/** What the porthole shows: the sky of the day over a rolling sea, rain on the glass in the storm. */
export function porthole(r) {
  const u = { uSky: { value: null }, uSkyGain: { value: 1 }, uSkyRot: { value: 0 }, uNightStars: { value: 0 }, t: { value: 0 }, roll: { value: 0 }, amp: { value: 0.5 }, rain: { value: 0 }, sea: { value: new THREE.Vector3(0.02, 0.09, 0.12) }, sun: { value: new THREE.Vector3(0, 0.3, -1) }, suncol: { value: new THREE.Vector3(1, 0.9, 0.7) } };
  const m = new THREE.Mesh(new THREE.CircleGeometry(r, 48), new THREE.ShaderMaterial({ uniforms: u, vertexShader: 'varying vec3 w; varying vec2 q; void main(){ q = uv; vec4 p = modelMatrix * vec4(position, 1.); w = p.xyz; gl_Position = projectionMatrix * viewMatrix * p; }', fragmentShader: `${SKY_GLSL} ${NOISE} uniform float t, roll, amp, rain; uniform vec3 sea, sun, suncol; varying vec3 w; varying vec2 q;
void main(){
  vec2 g = q; float wet = 0.; if (rain > .01) { vec2 c = q * vec2(15., 9.); float k = hs(vec2(floor(c.x), 3.)); c.y += t * .9 * (k > .6 ? k : .06) + k * 7.; vec2 id = floor(c), f = fract(c) - .5; float d = length((f - vec2(hs(id) - .5, 0.) * .6) * vec2(1., .55)); wet = smoothstep(.24, .10, d) * step(.55, hs(id + 9.)) * rain; g = (f * .25) * wet; } else g = vec2(0.);
  vec3 d = normalize(w - cameraPosition); d.xy += g * .9; float c = cos(roll), s = sin(roll); d.xy = mat2(c, s, -s, c) * d.xy; d.y = d.y * .5 + .035 * amp * sin(t * .55) + .045; // half the slope keeps the horizon in the window from every camera
  d = normalize(d); vec3 col;
  float hz = d.y; vec3 far = skyAt(normalize(vec3(d.x, .03, d.z)), 2.);
  if (hz > 0.) col = skyAt(d, 0.); else { vec2 p = d.xz * (1.7 / max(-hz, .004)); float l = min(length(p), 400.); vec2 a = p * vec2(.55, .9); float k = 1. / (1. + l * .03); vec2 e = vec2(.03, 0.); float n0 = fb(a + t * .35) + .5 * fb(a * 3.1 - t * .6); float nx = fb(a + e.xy * 8. + t * .35) + .5 * fb((a + e.xy * 8.) * 3.1 - t * .6), nz = fb(a + e.yx * 8. + t * .35) + .5 * fb((a + e.yx * 8.) * 3.1 - t * .6); vec3 N = normalize(vec3((n0 - nx) * 1.6 * amp * k, 1., (n0 - nz) * 1.6 * amp * k)); float F = .03 + .97 * pow(1. - max(dot(-d, N), 0.), 5.); vec3 R = reflect(d, N); col = mix(sea, skyAt(normalize(vec3(R.x, abs(R.y) + .03, R.z)), 1.5), min(F, .75)); col += suncol * pow(max(dot(R, normalize(sun)), 0.), 220.) * 6.; col = mix(col, vec3(.6) * dot(far, vec3(.33)), smoothstep(.95, 1.25, n0) * k * step(1., amp) * .8); col = mix(col, far, smoothstep(60., 380., l)); }
  col *= 1. + wet * .35; gl_FragColor = vec4(min(col, vec3(14.)), 1.); }` }));
  m.u = u; return m;
}
