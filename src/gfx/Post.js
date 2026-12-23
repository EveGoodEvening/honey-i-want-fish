// HDR scene -> SSAO + god rays (half res) -> bloom -> grade. Hand-rolled so each pass is one draw.
import * as THREE from 'three';
import { WATER, WATER_PARS, HELD } from './water.js';

const VS = 'varying vec2 vUv; void main(){ vUv = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }';
const tri = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
const pass = (fragmentShader, uniforms, extra = {}) => { const m = new THREE.Mesh(tri, new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader, uniforms, depthTest: false, depthWrite: false, ...extra })); m.frustumCulled = false; const s = new THREE.Scene(); s.add(m); return { s, u: uniforms, m: m.material }; };
const rt = (w, h, o = {}) => new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, ...o });
const T = () => ({ value: null });

const DEPTH = `uniform sampler2D tDepth; uniform mat4 uInvProj; uniform vec2 uRes; varying vec2 vUv;
vec3 viewPos(vec2 uv){ float z = texture2D(tDepth, uv).r; if (z < ${HELD}) z /= ${HELD}; /* held things: see HELD */ vec4 p = uInvProj * vec4(vec3(uv, z) * 2. - 1., 1.); return p.xyz / p.w; }
float ign(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }`;

export class Post {
  constructor(renderer, quality) {
    this.r = renderer; this.q = quality; const q = quality;
    this.params = { exposure: 1, sat: 1, contrast: 1, tint: new THREE.Vector3(1, 1, 1), vignette: 0.3, hurt: 0, low: 0, wobble: 0, drops: 0, fade: 1, dof: 0, grain: 1, tunnel: 0, focus: 0, aperture: 1, mask: 0, sheet: 0, foam: 0, foamL: 1 }; // mask: rim of the diving mask · sheet: water running off the glass · foam: white water, foamL its brightness
    this.inv = new THREE.Matrix4(); this.camWorld = new THREE.Matrix4(); this.res = new THREE.Vector2(1, 1);
    const shared = { tDepth: T(), uInvProj: { value: this.inv }, uRes: { value: this.res } };
    // xyz: god-ray radiance, w: ambient occlusion
    const steps = { low: 8, medium: 14, high: 22 }[q], ao = { low: 0, medium: 6, high: 10 }[q];
    this.vol = pass(`precision highp float; ${DEPTH} ${WATER_PARS} uniform mat4 uCam; uniform float uFrame, uRays; uniform float uTorchCone;
void main(){
  vec3 vp = viewPos(vUv); float dist = length(vp); vec3 dir = normalize((uCam * vec4(vp, 0.)).xyz); vec3 o = uCam[3].xyz; float j = fract(ign(gl_FragCoord.xy) + uFrame * .61803);
  vec3 L = vec3(0.);
  if (uUnder > .5) {
    float end = min(dist, 46.); if (dir.y > .001) end = min(end, max(-o.y, .15) / dir.y); /* under a crest the eye may be above y = 0: never march backwards */ float ph = .35 + pow(max(dot(dir, uSunDir), 0.), 4.) * 1.15;
    for (int i = 0; i < ${steps}; i++) { float a = (float(i) + j) / ${steps}.; float s = end * a * a; float ds = end * 2. * a / ${steps}.; vec3 p = o + dir * s; float d = max(-p.y, 0.); vec2 c = (p.xz + uSunDir.xz / max(uSunDir.y,.25) * d) / 19.; 
      float k = textureLod(uCaustic, c * .5, 1.6).r * .55 + textureLod(uCaustic, c * .21 + .3, 2.2).r * .45; k = max(k - .78, 0.) * 2.4; L += waterDown(d / max(uSunDir.y,.35)) * exp(-uC * s) * k * ds; }
    L *= uSunCol * uSunScat * ph * uRays * smoothstep(.05, 1.3, -o.y); /* shafts form with depth: a hand below the surface they would fill the picture, and jump as the eye goes under */
    if (uTorch > 0.) { vec3 B = vec3(0.); float te = min(dist, 24.); for (int i = 0; i < 12; i++) { float s = te * (float(i) + j) / 12.; vec3 p = o + dir * s; vec3 q = p - uTorchPos; float l = length(q); float cs = dot(q / max(l,.01), uTorchDir); B += smoothstep(uTorchCone - .03, 1., cs) * exp(-uC * (l + s)) / (l * l + 1.2); } L += B * te / 12. * uTorch * .00042 * vec3(.75, .95, 1.); }
  }
  float occ = 1.;
  ${ao ? `if (dist < 60.) { vec3 N = normalize(cross(dFdx(vp), dFdy(vp))); float sum = 0.; float R = clamp(dist * .11, .16, 1.5); float pr = R / dist * uRes.y * .75; float an = j * 6.283;
    for (int i = 0; i < ${ao}; i++) { float a = an + float(i) * 2.39996; float rr = sqrt((float(i) + .6) / ${ao}.) * pr; vec2 uv = vUv + vec2(cos(a), sin(a)) * rr / uRes; vec3 q = viewPos(uv) - vp; float l2 = dot(q, q); sum += max(dot(q, N) - .012 * dist * .3, 0.) / (l2 + .03 * R) * smoothstep(R * R * 2., 0., l2) * R; }
    occ = clamp(1. - sum * ${(2.1 / ao).toFixed(3)}, 0., 1.); occ = mix(1., occ, exp(-dist * .045)); }` : ''}
  gl_FragColor = vec4(L, occ);
}`, { ...WATER, ...shared, uCam: { value: this.camWorld }, uFrame: { value: 0 }, uRays: { value: 1 }, uTorchCone: { value: 0.86 } });
    this.blur = pass(`${DEPTH} uniform sampler2D tMap; uniform vec2 uDir; void main(){ float z0 = -viewPos(vUv).z; vec4 s = vec4(0.); float w = 0.; for(int i=-3;i<=3;i++){ vec2 uv = vUv + uDir * float(i); float z = -viewPos(uv).z; float k = exp(-float(i*i)*.12) * exp(-abs(z - z0) * 3. / (z0 * .12 + .05)); s += texture2D(tMap, uv) * k; w += k; } gl_FragColor = s / w; }`, { ...shared, tMap: T(), uDir: { value: new THREE.Vector2() } });
    // uLid: the sea at the glass as a plane (slope x, z · eye above it, metres · on). While the near plane cuts the surface, the frame is drawn as seen from
    // air and every pixel whose own point of the glass is wet gets its water here: absorption, veil, and the dark lip of the meniscus.
    this.lid = new THREE.Vector4(); this.compose = pass(`precision highp float; uniform sampler2D tMap, tVol; uniform vec4 uLid; uniform mat4 uCam; ${DEPTH} ${WATER_PARS}
void main(){ vec4 c = texture2D(tMap, vUv), v = texture2D(tVol, vUv); vec3 o = c.rgb * v.a + v.rgb;
  if (uLid.w > .5) { vec4 n = uInvProj * vec4(vUv * 2. - 1., -1., 1.); mat3 R = mat3(uCam); vec3 g = R * (n.xyz / n.w); float k = uLid.z + g.y - dot(uLid.xy, g.xz), lip = smoothstep(.0019, .0002, abs(k + .0004));
    if (k < 0.) { vec3 vp = viewPos(vUv), w = R * vp, T; float s = length(vp); vec3 L = waterScatter(w / s, max(-uLid.z, 0.), s, T); o = o * waterDown(max(-uLid.z - w.y, 0.)) * T + L; }
    o = o * (1. - lip * .62) + uSkyAmb * .20 * smoothstep(.0012, .0, abs(k - .0021)); }
  gl_FragColor = vec4(min(max(o, 0.), vec3(60.)), 1.); }`, { ...WATER, ...shared, tMap: T(), tVol: T(), uLid: { value: this.lid }, uCam: { value: this.camWorld } });
    this.down = pass('uniform sampler2D tMap; uniform vec2 uPx; uniform float uFirst; varying vec2 vUv; vec3 g(float x, float y){ vec3 c = texture2D(tMap, vUv + uPx*vec2(x,y)).rgb; return uFirst > .5 ? c / (1. + max(c.r, max(c.g, c.b)) * .25) : c; } void main(){ vec3 c = g(0.,0.)*.25 + (g(-1.,-1.)+g(1.,-1.)+g(-1.,1.)+g(1.,1.))*.125 + (g(-2.,0.)+g(2.,0.)+g(0.,2.)+g(0.,-2.))*.0625; gl_FragColor = vec4(c,1.); }', { tMap: T(), uPx: { value: new THREE.Vector2() }, uFirst: { value: 0 } });
    this.up = pass('uniform sampler2D tMap; uniform vec2 uPx; varying vec2 vUv; void main(){ vec3 c = vec3(0.); for(int x=-1;x<=1;x++) for(int y=-1;y<=1;y++) c += texture2D(tMap, vUv + uPx*vec2(x,y)).rgb * (x==0?2.:1.) * (y==0?2.:1.); gl_FragColor = vec4(c/16., 1.); }', { tMap: T(), uPx: { value: new THREE.Vector2() } }, { blending: THREE.AdditiveBlending, transparent: true });
    // Lens blur for the galley (params.focus = metres, 0 = off): one half-resolution gather, nearer things never smear over farther sharp ones.
    this.lens = pass(`${DEPTH} uniform sampler2D tMap; uniform float focus, aperture; float coc(float z){ return clamp(abs(1. / focus - 1. / z) * aperture * .020, 0., .0135); }
void main(){ float z0 = -viewPos(vUv).z, c0 = coc(z0), tot = 1.; vec3 col = min(texture2D(tMap, vUv).rgb, vec3(16.)); float big = c0; vec2 asp = vec2(uRes.y / uRes.x, 1.); float a = ign(gl_FragCoord.xy) * 6.283;
  for (int i = 0; i < 40; i++) { a += 2.39996; float r = sqrt((float(i) + .5) / 40.) * .0135; vec2 uv = vUv + vec2(cos(a), sin(a)) * asp * r; float z = -viewPos(uv).z, c = coc(z); if (z > z0) c = min(c, c0 * 2.); float m = smoothstep(r - .0016, r + .0008, c); vec3 s = min(texture2D(tMap, uv).rgb, vec3(16.)); col += mix(col / tot, s, m); tot += 1.; big = max(big, z < z0 ? c * m : 0.); }
  gl_FragColor = vec4(col / tot, smoothstep(.0012, .0035, big)); }`, { ...shared, tMap: T(), focus: { value: 1 }, aperture: { value: 1 } });
    const p = this.params; const U = (k) => ({ get value() { return p[k]; } });
    this.final = pass(`precision highp float; uniform sampler2D tMap, tBloom, tDepth, tLens; uniform float focus, uTime, exposure, sat, contrast, vignette, hurt, low, wobble, drops, fade, grain, dof, tunnel, mask, sheet, foam, foamL; uniform vec3 tint; uniform vec2 uRes; varying vec2 vUv;
float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))) * 43758.5453); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
vec3 aces(vec3 x){ const mat3 a = mat3(.59719,.076,.0284,.35458,.90834,.13383,.04823,.01566,.83777), b = mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602); x = a * x; x = (x*(x+.0245786)-.000090537)/(x*(.983729*x+.432951)+.238081); return clamp(b * x, 0., 1.); }
void main(){
  vec2 uv = vUv, q = uv - .5; float asp = uRes.x / uRes.y; float r2 = dot(q * vec2(asp, 1.) / 1.3, q * vec2(asp, 1.) / 1.3);
  uv += vec2(sin(uv.y * 9. + uTime * 1.1), cos(uv.x * 8. - uTime * .9)) * .0011 * wobble * (.3 + r2 * 4.);
  if (drops > .001) { vec2 g = uv * vec2(asp, 1.) * 9.; g.y += uTime * .12; vec2 id = floor(g), f = fract(g) - .5; float n = h(id); vec2 c = (vec2(h(id + 3.), h(id + 7.)) - .5) * .5; float d = length((f - c) * vec2(1., .75)); float R = .3 * n * min(drops, 1.), m = (1. - smoothstep(R * .2, R + 1e-4, d)) * step(.45, n) * smoothstep(0., .15, drops); /* the edges must keep their order, or whole cells jump */ uv -= (f - c) * m * .22; uv.y += sin(uv.x * 30. + uTime * 2.) * .012 * drops * drops; }
  if (sheet > .001) { float a = vn(vec2(uv.x * asp * 11., uv.y * 1.5 + uTime * 1.7)), b = vn(vec2(uv.x * asp * 26. + 9., uv.y * 2.6 + uTime * 2.6)), s = smoothstep(1.02 - sheet * .8, 1.3 - sheet * .8, a * .7 + b * .5); uv += vec2((a - .5) * .05 + (b - .5) * .03, s * .03) * s * .6; }
  float rim = 0., lip = 0.; if (mask > .001) { vec2 m = q * 2. * (1. - (1. - mask) * .22); float nose = exp(-m.x * m.x * asp * asp * 6.) * .20 * smoothstep(0., -.6, m.y); float d = pow(pow(abs(m.x) * .945, 4.6) + pow(abs(m.y) * .93 + nose, 4.6), 1. / 4.6); rim = smoothstep(.962, .985, d); lip = smoothstep(.93, .962, d) * (1. - rim); uv -= q * lip * .02; }
  vec2 ca = q * r2 * .0045 * (1. + hurt * 5.);
  vec3 c = vec3(texture2D(tMap, uv + ca).r, texture2D(tMap, uv).g, texture2D(tMap, uv - ca).b);
  if (focus > 0.) { vec2 l = 1.6 / uRes; vec4 e = (texture2D(tLens, uv + l * vec2(1.2, .5)) + texture2D(tLens, uv + l * vec2(-.5, 1.2)) + texture2D(tLens, uv - l * vec2(1.2, .5)) + texture2D(tLens, uv - l * vec2(-.5, 1.2))) * .25; c = mix(c, e.rgb, e.a); } // four taps average the grain of the rotated kernel
  vec3 b = texture2D(tBloom, uv).rgb;
  float soft = clamp(r2 * 1.1 - .12 + dof, 0., .55); c = mix(c, b * .23, soft * .3); float v = smoothstep(.12, 1.1, r2 * 1.5); c *= 1. - v * vignette;
  c = c + b * .035; c *= exposure * tint;
  float l = dot(c, vec3(.2126,.7152,.0722)); c = max(mix(vec3(l), c, sat), 0.);
  c = aces(c * 1.05); c = pow(c, vec3(1. / 2.2)); c = mix(c, c * c * (3. - 2. * c), contrast - 1. + .2);
  
  c = mix(c, c * vec3(.9, .12, .08) + vec3(.16,.0,.0) * v, hurt * smoothstep(.02, .55, r2)); c *= 1. - low * smoothstep(.0, .42, r2 + low * .12);
  if (foam > .001) { vec2 g = q * vec2(asp, 1.), s = g * 2.6 + vec2(0., -uTime * 1.9); float n = 0., a = .5; for (int i = 0; i < 4; i++) { n += vn(s) * a; s = s * 2.07 + vec2(3.1, -uTime * .8); a *= .5; } float br = 0., sh = 0.; for (int i = 0; i < 4; i++) { float z = i == 0 ? 7. : i == 1 ? 15. : i == 2 ? 31. : 58., fi = float(i); vec2 p = g * z + vec2(vn(g * 2.6 + fi * 7.) * (.3 + z * .03), -uTime * z * .62 + vn(g * 3. + fi) * (.2 + z * .03)); p.x += h(vec2(floor(p.y), fi)) * .5; vec2 id = floor(p), f = fract(p) - .5; float r = (.12 + .34 * h(id + 2. + fi)), k = step(i == 0 ? .72 : .38, h(id + fi)); vec2 e = (f - (vec2(h(id + 5.), h(id + 9.)) - .5) * (1. - 2. * r) * .9) / r; float l = length(e), in_ = smoothstep(1., .82, l) * k; br += in_ * (.10 + .55 * smoothstep(.55, 1., l) * smoothstep(-.9, .9, e.y) + .9 * smoothstep(.34, .0, length(e - vec2(-.35, .42)))) * (.45 + .16 * fi); sh += in_ * smoothstep(.1, -1., e.y) * .16; }
    float k = smoothstep(1.02 - foam * 1.15, 1.20 - foam * 1.15, n + br * .20); c = mix(c, vec3(.84, .95, .98) * (.74 + .42 * n + br * .30 - sh) * foamL, k * .97); }
  if (mask > .001) { vec3 g = texture2D(tBloom, .5 + q * .78).rgb * exposure; g = g / (1. + g); c = mix(c, vec3(.010, .012, .014) + g * .05, rim); c *= 1. - lip * .35; c += g * .22 * smoothstep(.008, .0, abs(rim - .5) * .02) * step(.02, rim) * step(rim, .98) * smoothstep(.9, -.6, q.y * 2.); }
  c *= 1. - smoothstep(1. - tunnel * 1.2, 1.25 - tunnel * 1.2, sqrt(r2) * 1.2) * step(.001, tunnel);
  float n = h(vUv * uRes + fract(uTime) * 61.) - .5; c += n * .022 * grain * (1. - min(l, 1.) * .6);
  gl_FragColor = vec4(c * fade, 1.);
}`, { tMap: T(), tBloom: T(), tLens: T(), tDepth: shared.tDepth, uTime: WATER.uTime, uRes: shared.uRes, ...Object.fromEntries(Object.keys(p).map((k) => [k, U(k)])) });
    this.shared = shared; this.frame = 0;
  }

  setSize(w, h) {
    this.dispose(); const s = this.q === 'low' ? 0 : 4;
    this.main = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: s, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    this.main.depthTexture = new THREE.DepthTexture(w, h, THREE.UnsignedIntType); this.res.set(w, h);
    const hw = Math.ceil(w / 2), hh = Math.ceil(h / 2); this.v1 = rt(hw, hh); this.v2 = rt(hw, hh); this.comp = rt(w, h); this.mips = []; let mw = hw, mh = hh; for (let i = 0; i < 6 && mh > 8; i++) { this.mips.push(rt(mw, mh)); mw = Math.ceil(mw / 2); mh = Math.ceil(mh / 2); }
  }

  dispose() { for (const t of [this.main, this.v1, this.v2, this.comp, ...(this.mips ?? [])]) { t?.depthTexture?.dispose(); t?.dispose(); } }
  draw(p, target) { this.r.setRenderTarget(target); this.r.render(p.s, cam); }

  render(scene, camera) {
    const r = this.r; r.setRenderTarget(this.main); r.render(scene, camera); const ac = r.autoClear; r.autoClear = false;
    this.inv.copy(camera.projectionMatrixInverse); this.camWorld.copy(camera.matrixWorld); this.shared.tDepth.value = this.main.depthTexture; this.vol.u.uFrame.value = this.frame++ % 64;
    this.draw(this.vol, this.v1); const b = this.blur.u; b.tMap.value = this.v1.texture; b.uDir.value.set(1.5 / this.v1.width, 0); this.draw(this.blur, this.v2); b.tMap.value = this.v2.texture; b.uDir.value.set(0, 1.5 / this.v1.height); this.draw(this.blur, this.v1);
    this.compose.u.tMap.value = this.main.texture; this.compose.u.tVol.value = this.v1.texture; this.draw(this.compose, this.comp);
    let src = this.comp; const d = this.down.u; this.mips.forEach((m, i) => { d.tMap.value = src.texture; d.uPx.value.set(1 / src.width, 1 / src.height); d.uFirst.value = i ? 0 : 1; this.draw(this.down, m); src = m; });
    for (let i = this.mips.length - 1; i > 0; i--) { const m = this.mips[i]; this.up.u.tMap.value = m.texture; this.up.u.uPx.value.set(1 / m.width, 1 / m.height); this.draw(this.up, this.mips[i - 1]); }
    if (this.params.focus > 0 && this.q !== 'low') { const l = this.lens.u; l.tMap.value = this.comp.texture; l.focus.value = this.params.focus; l.aperture.value = this.params.aperture; this.draw(this.lens, this.v2); this.final.u.tLens.value = this.v2.texture; }
    this.final.u.tMap.value = this.comp.texture; this.final.u.tBloom.value = this.mips[0].texture; this.draw(this.final, null); r.autoClear = ac;
  }
}
