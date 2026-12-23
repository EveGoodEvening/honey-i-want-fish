// Sea surface + sky dome. Seen from below it is Snell's window; from above a reflective swell.
import * as THREE from 'three';
import { WATER, WATER_PARS } from './water.js';

// direction x,z · wavelength · amplitude share · steep
const SWELL = [[0.8, 0.6, 31, 0.34], [0.35, 0.94, 19, 0.2], [-0.6, 0.8, 12.5, 0.12], [0.96, -0.28, 8.1, 0.07], [0.1, -1, 5.3, 0.042], [-0.9, -0.44, 3.7, 0.026]];
const W = SWELL.map(([x, z, l, a]) => { const n = Math.hypot(x, z), k = 2 * Math.PI / l; return [x / n * k, z / n * k, Math.sqrt(9.81 * k), a]; });
/** Half size of the patch round the boat that uHull covers, metres. */
export const HULL = [16, 12];
export function seaHeight(x, z, t, amp) { let h = 0; for (const [kx, kz, w, a] of W) h += Math.sin(kx * x + kz * z - w * t) * a; return h * amp; }
const f = (v) => v.toFixed(5);
const waveGLSL = `vec3 swell(vec2 p, float t, float amp, float dist){ float h = 0.; vec2 g = vec2(0.); float ph; ${W.map(([kx, kz, w, a], i) => `ph = ${f(kx)}*p.x + ${f(kz)}*p.y - ${f(w)}*t; { float fade = ${i < 2 ? '1.' : `smoothstep(${f(520 / (i + 0.5))}, ${f(120 / (i + 0.5))}, dist)`}; h += sin(ph)*${f(a)}*fade; g += vec2(${f(kx)},${f(kz)})*cos(ph)*${f(a)}*fade; }`).join('\n')} return vec3(h, g) * amp; }`;
const ripple = `vec2 rip(vec2 p, float t){ vec2 g = vec2(0.); float a = 1., k = 1.7; mat2 r = mat2(.8,.6,-.6,.8); vec2 d = vec2(1.,.2); for(int i=0;i<7;i++){ float w = sqrt(9.81*k); float ph = dot(d,p)*k - w*t + float(i)*1.3; g += d*cos(ph + 0.6*sin(dot(d.yx,p)*k*.53))*a; d = r*d; k *= 1.52; a *= .82; } return g*.034; }`;
export const SKY_GLSL = `uniform sampler2D uSky; uniform float uSkyGain, uSkyRot, uNightStars; vec3 skyAt(vec3 d, float lod){ d.y = max(d.y, .004); vec2 uv = vec2(fract((atan(d.z, d.x) + uSkyRot) / 6.2831853 + .5), acos(clamp(d.y,-1.,1.)) / 3.14159265); vec3 c = textureLod(uSky, vec2(uv.x, 1. - uv.y), lod).rgb; return pow(c, vec3(2.4)) * 8. * uSkyGain; }`;

export class Surface {
  constructor() {
    const g = new THREE.CircleGeometry(1, 128, 0, Math.PI * 2);
    // polar grid: dense near the camera, stretching to the horizon
    const rings = 150, seg = 128, pos = [], idx = []; for (let i = 0; i <= rings; i++) { const r = (i / rings) ** 3.2 * 1400 + i * 0.12; /* from 0: a hole in the middle is a porthole to the seabed for an eye at the water line */ for (let j = 0; j <= seg; j++) { const a = j / seg * Math.PI * 2; pos.push(Math.cos(a) * r, 0, Math.sin(a) * r); } } for (let i = 0; i < rings; i++) for (let j = 0; j < seg; j++) { const a = i * (seg + 1) + j, b = a + seg + 1; idx.push(a, a + 1, b, b, a + 1, b + 1); }
    g.dispose(); const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(idx);
    this.sky = { uSky: { value: null }, uSkyGain: { value: 1 }, uSkyRot: { value: 0 }, uNightStars: { value: 0 } };
    this.u = { uAmp: { value: 0.5 }, uChop: { value: 1 }, uCenter: { value: new THREE.Vector2() }, uWake: { value: new THREE.Vector4(0, 0, 1, 0) }, uWakeK: { value: 0 }, uHull: { value: null } }; // uWake: boat x, z and heading; uWakeK: 0 at anchor; uHull: distance to the boat (r) and to what is tied alongside (g) at the water line, in boat space (BoatScene.outline)
    const uniforms = { ...WATER, ...this.sky, ...this.u };
    this.mat = new THREE.ShaderMaterial({
      uniforms, side: THREE.DoubleSide, defines: { HX: `vec2(${HULL[0]}., ${HULL[1]}.)` },
      vertexShader: `uniform float uTime, uAmp; uniform vec2 uCenter; varying vec3 vP; varying float vFar; ${waveGLSL} void main(){ vec3 p = position; p.xz += uCenter; vFar = length(position.xz); p.y = swell(p.xz, uTime, uAmp, vFar).x; vP = p; gl_Position = projectionMatrix * viewMatrix * vec4(p,1.); }`,
      fragmentShader: `precision highp float; varying vec3 vP; varying float vFar; uniform float uAmp, uChop, uWakeK; uniform vec4 uWake; uniform sampler2D uHull; ${WATER_PARS} ${SKY_GLSL} ${waveGLSL} ${ripple}
float fres(float c, float n){ float g = n*n - 1. + c*c; if (g < 0.) return 1.; g = sqrt(g); float A = (g-c)/(g+c), B = (c*(g+c)-1.)/(c*(g-c)+1.); return .5*A*A*(1.+B*B); }
float wh(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); } float wn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(wh(i), wh(i+vec2(1,0)), f.x), mix(wh(i+vec2(0,1)), wh(i+vec2(1,1)), f.x), f.y); }
// Slope of the finest ripples, from noise: sums of plane waves this small show up as woven cloth.
vec2 wg(vec2 p){ vec2 i = floor(p), f = fract(p), u = f*f*(3.-2.*f), d = 6.*f*(1.-f); float a = wh(i), b = wh(i+vec2(1,0)), c = wh(i+vec2(0,1)), e = wh(i+vec2(1,1)); return d * (vec2(b - a, c - a) + (a - b - c + e) * u.yx); }
vec2 cap(vec2 p, float t){ mat2 r = mat2(.8,.6,-.6,.8); vec2 g = wg(p * 3.4 + vec2(t * .9, t * .5)); g += wg(p * 3.1 - vec2(t * .6, -t * .8) + 9.); p = r * p; g += r * wg(p * 7.3 + vec2(-t * 1.5, t * 1.1)) * .8; p = r * p; g += wg(p * 15.7 + vec2(t * 2.1, t * 1.9)) * .5; return g * .085; }
// Foam of a boat under way: churned water astern, two arms spreading from the bow, a white line along the hull.
float wake(vec2 w){ vec2 d = w - uWake.xy; float a = dot(d, uWake.zw), b = dot(d, vec2(-uWake.w, uWake.z)), s = -5.6 - a, l = abs(b); vec2 q = w * 1.7; float n = wn(q + uTime * .25) * .5 + wn(q * 2.3 - uTime * .3) * .3 + wn(q * 5.1) * .2;
  float mid = s > -1. ? smoothstep(1.7 + s * .035, .3, l + n * .9) * exp(-s * .035) * smoothstep(-1., .5, s) : 0.; float e = 6.4 - a, arm = e > 0. ? exp(-abs(l - 1.1 - e * .33) * (1.6 - min(e, 40.) * .025)) * exp(-e * .05) * smoothstep(0., 3., e) : 0.; float hull = smoothstep(.55, .0, abs(length(vec2(a / 6.5, b / 2.05)) - 1.) * 2.4);
  return clamp(smoothstep(.40, .74, n + max(mid * .62, max(arm * .42, hull * .40)) - .12) * (mid + arm * .8 + hull), 0., 1.); }
vec2 hull(vec2 q){ vec2 c = clamp(q, -HX, HX); return max(textureLod(uHull, c / (HX * 2.) + .5, 0.).rg, vec2(length(q - c))); }
// What the water mirrors of boat and catch. No march: a ray meets an ellipse in closed form, so the edge is as soft as the sea is rough and never steps.
// x: cover, y: distance to the wall along d (unit, boat space).
vec2 wall(vec2 b, vec2 d, vec2 c, vec2 r){ vec2 q = (b - c) / r, e = d / r; float A = dot(e, e), B = dot(q, e) / A, m = max(dot(q, q) - B * B * A, 0.), h = sqrt(max(1. - m, 0.) / A), t = max(-B - h, 0.), w = .10 + .022 * t; return vec2(smoothstep(1. + w, 1. - w, sqrt(m)) * smoothstep(0., .8, h - B), t); }
vec4 mirror(vec2 b, vec3 R){ vec2 d = vec2(dot(R.xz, uWake.zw), dot(R.xz, vec2(-uWake.w, uWake.z))); float l = max(length(d), .05); d /= l; vec2 a = wall(b, d, vec2(-1., 0.), vec2(7.6, 2.1)); float x = b.x + d.x * a.y; if (x < -6.3) { float c = smoothstep(-7., -6.3, x); if (d.x > .02) { a.y = min((-6.3 - b.x) / d.x, a.y + 1.5); c = max(c, smoothstep(2.1 + .03 * a.y, 1.52, abs(b.y + d.y * a.y))); x = -6.3; } a.x *= c; } /* the square stern */ float y = vP.y + R.y / l * a.y, s = .10 + .05 * a.y;
  float top = 1. + 1.15 * smoothstep(.5, 6.2, x), k = max(smoothstep(top + s, top - s, y), smoothstep(-2.2 - s * 4., -.8, x) * smoothstep(4.6 + s * 4., 3.2, x) * smoothstep(3.5 + s, 3.5 - s, y)) * a.x; vec3 c = mix(mix(vec3(.022, .026, .025), vec3(.088, .036, .031), smoothstep(.12 - s, .42 + s, y)), vec3(.17, .16, .15), smoothstep(top - .42 - s, top - .12 + s, y));
  if (hull(vec2(.6, -4.6)).y < 1.) { a = wall(b, d, vec2(-.6, -4.6), vec2(7.4, 1.7)); x = (b.x + d.x * a.y + 1.4) / 6.6; y = vP.y + R.y / l * a.y; s = .10 + .05 * a.y; float m = a.x * smoothstep(s, -s, y - 1.5 * sqrt(max(1. - x * x, 0.))); c = mix(c, vec3(.030, .031, .033), m); k = max(k, m); } return vec4(c, k * (1. - smoothstep(16., 30., length(b)))); }
void main(){
  vec3 V = vP - cameraPosition; float s = length(V); V /= s; vec3 sw = swell(vP.xz, uTime, uAmp, vFar); vec2 rp = rip(vP.xz, uTime) * uChop / (1. + s * .02), rm = rp; float px = s * .0016 / max(-V.y, .08); { float k = uUnder > .5 ? 0. : smoothstep(.045, .008, px); if (k > 0.) rp += cap(vP.xz + rp * .6, uTime) * k * (.5 + .4 * uChop) * (.35 + .9 * wn(vP.xz * .55 - uTime * .22)); } /* capillary ripples at arm's length, or the sun lies on the water as one white patch */ vec3 N = normalize(vec3(-sw.y - rp.x, 1., -sw.z - rp.y)); vec3 col;
  if (uUnder > .5 || !gl_FrontFacing) { // the underside also when the water line runs across the glass (Post uLid)
    N = -N; float c = max(dot(-V, N), 0.); vec3 R = refract(V, N, 1.333); float F = fres(c, 1. / 1.333); vec3 rfl = reflect(V, N); rfl.y = -abs(rfl.y);
    vec3 T0; vec3 deep = waterScatter(rfl, 0.2, 70., T0);
    vec3 up = vec3(0.); if (dot(R,R) > .1) { R.y = abs(R.y); up = skyAt(R, 1.5) * vec3(.88,.97,1.); up += uSunCol * (smoothstep(.9965, .9995, dot(R, uSunDirAir)) * 26. + pow(max(dot(R, uSunDirAir), 0.), 90.) * 1.3); }
    col = mix(up, deep, F); vec3 T; vec3 L = waterScatter(V, -cameraPosition.y, s, T); col = col * T + L;
  } else {
    N = normalize(mix(N, vec3(0.,1.,0.), clamp(s / 900., 0., .75))); float c = max(dot(-V, N), .02); vec3 R = reflect(V, N); R.y = abs(R.y); float F = fres(c, 1.333); float rough = clamp(s / 260., 0., 1.);
    vec3 sky = skyAt(normalize(R + vec3(0., rough * .12, 0.)), 1. + rough * 3.); vec3 H = normalize(uSunDirAir - V); float sp = pow(max(dot(N, H), 0.), mix(1500., 90., rough)) * mix(75., 7., rough); vec2 bd = vP.xz - uWake.xy, bp = vec2(dot(bd, uWake.zw), dot(bd, vec2(-uWake.w, uWake.z))); float near = length(bp) < 32. ? 1. : 0., lap = 0.;
    if (near > 0.) { vec3 Rm = reflect(V, normalize(vec3(-sw.y - rm.x * .55, 1., -sw.z - rm.y * .55))); Rm.y = abs(Rm.y); vec4 m = mirror(bp, Rm); m.a *= mix(1., .9, smoothstep(.06, .5, px)); vec3 lit = uSkyAmb * 1.9 + uSunCol * .22, c2 = m.rgb * lit; float ls = dot(sky, vec3(.3, .6, .1)), lc = dot(c2, vec3(.3, .6, .1)); c2 = mix(vec3(lc), c2, .7) * min(1., ls * .6 / max(lc, 1e-4)); /* never brighter than the sky it hides */ sky = mix(mix(sky, mix(vec3(ls), sky, .35) * min(1., .55 / max(ls, 1e-4)), smoothstep(0., .5, m.a)), c2, m.a * .9); /* what shines through is first brought into range: a dimmed HDR sunset is acid yellow, not dark */ sp *= 1. - m.a * .9; } 
    vec3 body = uScat / uC * (.33 + .1 * uSunDirAir.y) ; float crest = clamp(sw.x / max(uAmp, .01) * 1.4 + .35, 0., 1.); body += uScat / uC * pow(max(dot(V, -vec3(-uSunDirAir.x, .2, -uSunDirAir.z)), 0.), 3.) * crest * .55 * uSunCol * .35; 
    col = mix(body * uSkyAmb, sky, F) + uSunCol * sp * F * 2.2; if (near > 0.) { // where hull and carcass meet the sea: shade under the flare, then water that slops against them and breaks white
      vec2 h2 = hull(bp); float hd = min(h2.x, h2.y); if (hd < 3.) { col *= mix(.42, 1., smoothstep(-.05, .75, hd)); vec2 q = vP.xz * 3.1; float n = wn(q + uTime * .35) * .5 + wn(q * 2.7 - uTime * .5) * .3 + wn(q * 6.3) * .2, bow = uWakeK * smoothstep(-3., 5.5, bp.x), wd = mix(.17, .42, uWakeK) + bow * .55 + .10 * sin(uTime * 1.3 + bp.x * .8);
        lap = smoothstep(wd + .30 * n, wd * .25, hd) * smoothstep(.36, .62, n + .16 * uWakeK + .22 * smoothstep(.16, .0, hd)) * mix(.62, .95, uWakeK); lap = max(lap, uWakeK * smoothstep(.50, .72, n) * smoothstep(2.6, .3, hd) * .7); } }
    float w = max(lap, uWakeK > 0. ? wake(vP.xz) * uWakeK : 0.); col = mix(col, uSkyAmb * .9 + uSunCol * max(dot(N, uSunDirAir), .12) * .34, w * .88); float h = 1. - exp(-uHaze.w * s * 1.0); col = mix(col, uHaze.rgb, h * .85);
  }
  gl_FragColor = vec4(col, 1.);
}`,
    });
    this.mesh = new THREE.Mesh(geo, this.mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = 5;
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), new THREE.ShaderMaterial({ uniforms: { ...WATER, ...this.sky }, side: THREE.BackSide, depthWrite: false, depthTest: false,
      vertexShader: 'varying vec3 d; void main(){ d = position; vec4 p = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position * 10., 1.); gl_Position = p.xyww; }',
      fragmentShader: `varying vec3 d; ${WATER_PARS} ${SKY_GLSL} float hsh(vec3 p){ return fract(sin(dot(p, vec3(12.9,78.2,37.7)))*43758.5); }
void main(){ vec3 v = normalize(d); if (uUnder > .5) { vec3 T; gl_FragColor = vec4(waterScatter(v, -cameraPosition.y, 160., T), 1.); return; }
vec3 c = skyAt(v, 0.); c += uSunCol * (smoothstep(.99955, .9998, dot(v, uSunDirAir)) * 18. + pow(max(dot(v, uSunDirAir), 0.), 420.) * .9); float hz = smoothstep(.09, -.01, v.y); c = mix(c, uHaze.rgb, hz * .55); vec3 g = floor(v * 190.); c += step(.9975, hsh(g)) * uNightStars * smoothstep(.02,.3,v.y) * hsh(g + 3.); gl_FragColor = vec4(c, 1.); }` }));
    this.dome.frustumCulled = false; this.dome.renderOrder = -100;
  }

  addTo(scene) { scene.add(this.dome, this.mesh); }
  update(cam) { this.u.uCenter.value.set(Math.round(cam.x), Math.round(cam.z)); }
  height(x, z) { return seaHeight(x, z, WATER.uTime.value, this.u.uAmp.value); }
}
