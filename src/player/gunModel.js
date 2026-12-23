// The speargun on screen: baked parts from scripts/blender/speargun.py plus the rubbers, which are tubes redrawn while they stretch.
// Gun space: x right, y up, muzzle towards -z, metres; the shaft lies on the z axis, the grip hangs below the origin.
import * as THREE from 'three';
import { injectWater, heldDepth } from '../gfx/water.js';

export const TIP = -1.197, TAIL = -0.045, NOTCH = [-0.118, -0.15, -0.182, -0.214], REEL = new THREE.Vector3(0, -0.079, -0.278), MUZZLE = new THREE.Vector3(0, 0.004, -0.915);
const HOLES = [-0.843, -0.813, -0.783, -0.753], HOLE_Y = -0.0135, SLACK = 0.205, RINGS = 26, SIDES = 9, MAX = 4;
/** What each upgrade level looks like: rubbers, their colour, wood tint, carbon stock, big reel. */
const LOOK = [
  { bands: 2, rubber: 0xa8641c, wood: 0xffffff }, { bands: 2, rubber: 0x1d1e20, wood: 0xa57358, big: true },
  { bands: 3, rubber: 0x7a1712, wood: 0x6b473a, big: true }, { bands: 4, rubber: 0x1b1c1e, wood: 0xffffff, big: true, carbon: true },
];
const ease = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };

/** Shared look of everything in the diver's hands: baked occlusion also dims the sun, and the torch by the mask lights it a little,
 * black neoprene more than wood or it would be a hole in the picture. */
export function heldHook(s) { onTop(s); heldLight(s); }
/** Drawn in the depth slice of held things. */
export function onTop(s) { injectWater(s); s.vertexShader = 'uniform float uUnder;\n' + s.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>\n${heldDepth()}`); }
function heldLight(s) {
  injectWater(s);
  s.fragmentShader = s.fragmentShader.replace('#include <lights_fragment_begin>', `#include <lights_fragment_begin>
#ifdef USE_FOG
  if (uTorch > 0.0) { vec3 tl = vec3(0.10, 0.24, 0.02) - geometryPosition; float td = dot(tl, tl); directLight.color = vec3(0.87, 0.95, 1.0) * uTorch * 0.0085 * mix(2.6 / (td * 0.6 + 0.62), 1.0 / (td + 0.22), smoothstep(0.015, 0.14, max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b)))); directLight.direction = normalize(tl); directLight.visible = true; RE_Direct(directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight); }
#endif`).replace('#include <aomap_fragment>', `#include <aomap_fragment>
#ifdef USE_AOMAP
  reflectedLight.directDiffuse *= mix(1.0, ambientOcclusion, 0.65); reflectedLight.directSpecular *= ambientOcclusion; reflectedLight.indirectSpecular *= ambientOcclusion;
#endif`);
}
export function heldMaterial(m, aniso = 8) {
  m.aoMap = m.roughnessMap; m.aoMapIntensity = 1; m.onBeforeCompile = heldHook; for (const k of ['map', 'normalMap', 'roughnessMap']) if (m[k]) m[k].anisotropy = aniso; return m;
}

export class GunModel {
  constructor(asset, aniso) {
    const src = asset.scene, G = (this.group = new THREE.Group()), get = (n) => { const o = src.getObjectByName(n), h = new THREE.Group(); h.name = n; src.updateMatrixWorld(true); h.add(o); o.traverse((q) => { if (q.isMesh) { q.receiveShadow = true; q.castShadow = false; q.frustumCulled = false; } }); G.add(h); return h; };
    const pivot = (n, at) => { const h = get(n), p = new THREE.Group(); p.position.copy(at); h.position.copy(at).negate(); p.add(h); G.add(p); return p; }; // turns about `at`
    this.stock = get('stock'); this.stock3 = get('stock3'); this.body = get('body'); this.extra = get('extra'); this.spear = get('spear'); this.tip = get('charge'); this.wrap = get('wrap'); this.trigger = pivot('trigger', new THREE.Vector3(0, -0.032, -0.053)); this.reels = [pivot('reelA', REEL), pivot('reelB', REEL)];
    this.spear.add(this.tip); const mesh = (h) => { let m; h.traverse((o) => { m ??= o.isMesh ? o : undefined; }); return m; };
    this.mats = { wood: mesh(this.stock).material, carbon: mesh(this.stock3).material, parts: mesh(this.body).material }; for (const m of Object.values(this.mats)) heldMaterial(m, aniso); this.mats.parts.metalness = 0.9;
    const far = new Map(); this.flying = this.spear.clone(true); this.flying.traverse((o) => { if (!o.isMesh) return; o.castShadow = true; if (!far.has(o.material)) { const c = o.material.clone(); c.onBeforeCompile = heldLight; far.set(o.material, c); } o.material = far.get(o.material); }); /* out in the world: real depth */ this.flyingTip = this.flying.getObjectByName('charge');
    this._rubber(); this.k = new Float32Array(MAX).fill(1); this.wob = 0; this.setLevel(0);
  }

  setLevel(lv) {
    const L = (this.look = LOOK[lv]); this.level = lv; this.stock.visible = !L.carbon; this.stock3.visible = !!L.carbon; this.extra.visible = L.bands > 2; this.reels[0].visible = !L.big; this.reels[1].visible = !!L.big; this.mats.wood.color.setHex(L.wood); this.drum = this.reels[+!!L.big]; this.knobR = L.big ? 0.0255 : 0.0215;
    const c = new THREE.Color(L.rubber), C = this.bands.geometry.attributes.color, dark = new THREE.Color(0x0c0d0e), cord = new THREE.Color(0x6f6a5a); // rubber, whipping, then the cord of the wishbone
    for (let i = 0, v = 0; i < MAX * 2; i++) for (let r = 0; r < RINGS; r++) for (let s = 0; s < SIDES; s++, v++) { const q = r < RINGS - 7 ? c : r < RINGS - 4 ? dark : cord; C.setXYZ(v, q.r, q.g, q.b); } C.needsUpdate = true; this.bands.geometry.setDrawRange(0, L.bands * 2 * (RINGS - 1) * SIDES * 6); this.dirty = true;
  }

  _rubber() {
    const n = MAX * 2 * RINGS * SIDES, g = new THREE.BufferGeometry(), ix = []; for (const k of ['position', 'normal', 'color']) g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(n * 3), 3)); g.attributes.position.setUsage(THREE.DynamicDrawUsage); g.attributes.normal.setUsage(THREE.DynamicDrawUsage);
    for (let t = 0; t < MAX * 2; t++) for (let r = 0; r < RINGS - 1; r++) for (let s = 0; s < SIDES; s++) { const a = (t * RINGS + r) * SIDES + s, b = (t * RINGS + r) * SIDES + (s + 1) % SIDES; if (t % 2) ix.push(a, b, a + SIDES, b, b + SIDES, a + SIDES); else ix.push(a, a + SIDES, b, b, a + SIDES, b + SIDES); } g.setIndex(ix);
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.46 }); m.onBeforeCompile = heldHook; this.bands = new THREE.Mesh(g, m); this.bands.frustumCulled = false; this.bands.receiveShadow = true; this.group.add(this.bands); this.path = new Float32Array(RINGS * 4);
  }
  /** Where the wishbone of rubber i sits at stretch k (0 slack … 1 on its notch). */
  hookZ(i, k) { const a = HOLES[i] + SLACK + 0.012; return a + (NOTCH[i] - a) * k; }

  /** k: stretch per rubber; wobble: how far the slack loops still swing after the shot. */
  setBands(k, wobble = 0) {
    let same = !this.dirty && Math.abs(wobble - this.wob) < 1e-4; for (let i = 0; i < this.look.bands; i++) same &&= Math.abs(k[i] - this.k[i]) < 1e-4; if (same) return; this.dirty = false; this.wob = wobble; const g = this.bands.geometry, P = g.attributes.position.array, N = g.attributes.normal.array, Q = this.path, nb = this.look.bands; let v = 0;
    for (let i = 0; i < nb; i++) {
      const kk = (this.k[i] = k[i]), t = ease(0, 0.28, kk), zh = HOLES[i], zn = this.hookZ(i, Math.max(-0.15, kk)), end = zn - 0.046, len = Math.max(0.12, end - zh), rr = 0.0071 * Math.min(1.06, Math.sqrt(0.2 / len)), lay = nb - 1 - i, w = wobble * (i % 2 ? -1 : 1);
      for (let sd = -1; sd < 2; sd += 2) {
        for (let r = 0; r < RINGS; r++) {
          const o = r * 4; let x, y, z, rad = rr;
          if (r < 6) { const a = r / 5 * Math.PI / 2, R = 0.0112; x = 0.0128 + R * Math.sin(a) + (1 - t) * 0.004 * (r / 5); y = HOLE_Y; z = zh + R * (1 - Math.cos(a)); }
          else {
            const u = r < RINGS - 5 ? (r - 5) / (RINGS - 11) : 1, z0 = zh + 0.0112; // stretched: a straight pull that rolls over the edge of the stock, front rubbers on top of the rear ones
            const ph = lay * 0.42 * ease(0, 0.09, u) + (1.36 - lay * 0.42 * ease(0, 0.09, u)) * (0.25 * u + 0.75 * u * u * u), q = 1 + lay * 0.20 * ease(0, 0.1, u), xl = 0.0046 + 0.0194 * Math.cos(ph) * q, yl = HOLE_Y + 0.0215 * Math.sin(ph) * q, zl = z0 + (end - z0) * u;
            const b = Math.sin(u * Math.PI), xs = 0.028 - 0.017 * u * u + b * (0.011 + 0.005 * i) + w * 0.010 * b, ys = HOLE_Y - b * (0.016 - 0.003 * i) + (0.026 + i * 0.006) * ease(0.35, 1, u) + w * 0.014 * u, zs = z0 + (end - z0) * (u * 0.86 + 0.14 * u * u) ; // slack: sags beside the stock and flops over the track
            x = xs + (xl - xs) * t; y = ys + (yl - ys) * t; z = zs + (zl - zs) * t;
            if (r >= RINGS - 7) { const j = r - (RINGS - 7); if (j < 3) { rad = rr * 0.72 + 0.0012; z -= (2 - j) * 0.006 * 0; } else { const c = (j - 3) / 3, yh = 0.0065 + (1 - t) * (0.007 + i * 0.006 + w * 0.014); x += (0.0004 - x) * c; y += (yh - y) * c; z = end + 0.004 + (zn - end - 0.004) * c; rad = 0.00125; } }
          } Q[o] = x * sd; Q[o + 1] = y; Q[o + 2] = z; Q[o + 3] = rad;
        }
        for (let r = 0; r < RINGS; r++) {
          const o = r * 4, a = Math.max(0, r - 1) * 4, b = Math.min(RINGS - 1, r + 1) * 4; let dx = Q[b] - Q[a], dy = Q[b + 1] - Q[a + 1], dz = Q[b + 2] - Q[a + 2]; const l = Math.hypot(dx, dy, dz) || 1; dx /= l; dy /= l; dz /= l;
          let ux = -dy, uy = dx, uz = 0; const ul = Math.hypot(ux, uy); if (ul > 0.05) { ux /= ul; uy /= ul; } else { ux = 0; uy = 1; } if (uy < 0) { ux = -ux; uy = -uy; } if (Math.abs(dy) < 0.95) { const d = dy; ux = -dx * d; uy = 1 - dy * d; uz = -dz * d; const m = Math.hypot(ux, uy, uz); ux /= m; uy /= m; uz /= m; } const vx = dy * uz - dz * uy, vy = dz * ux - dx * uz, vz = dx * uy - dy * ux;
          for (let s = 0; s < SIDES; s++, v += 3) { const an = s / SIDES * 6.28319 * sd, c = Math.cos(an), q = Math.sin(an), nx = ux * c + vx * q, ny = uy * c + vy * q, nz = uz * c + vz * q; N[v] = nx; N[v + 1] = ny; N[v + 2] = nz; P[v] = Q[o] + nx * Q[o + 3]; P[v + 1] = Q[o + 1] + ny * Q[o + 3]; P[v + 2] = Q[o + 2] + nz * Q[o + 3]; }
        }
      }
    }
    g.attributes.position.needsUpdate = g.attributes.normal.needsUpdate = true;
  }
}
