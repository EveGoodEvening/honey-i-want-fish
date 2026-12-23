// Light and water for each mission. Sky images are normalised to mean luminance 1; `gain` sets the scene level.
import * as THREE from 'three';
import SKIES from './skies.json' with { type: 'json' };
import { WATER, refractSun } from './water.js';

// sun: colour x strength in air · amb: skylight irradiance under the surface · k/c: attenuation (diffuse / beam) · scat: in-scatter
// rays: god-ray strength · dive: extra exposure · amp/chop: sea state
export const WEATHER = {
  morning: { sun: [6.4, 4.7, 3.1], elev: 0.42, sky: [0.62, 0.68, 0.82], gain: 0.75, amb: [0.42, 0.62, 0.66], k: [0.046, 0.030, 0.026], c: [0.066, 0.038, 0.032], scat: [0.0030, 0.0160, 0.0195], sunScat: [0.0085, 0.0120, 0.0112], rays: 0.5, caustic: 1.0, amp: 0.42, chop: 0.7, haze: [1.05, 0.86, 0.72, 0.0011], exp: 0.95, stars: 0 },
  noon: { sun: [7.6, 7.2, 6.4], sky: [0.80, 0.92, 1.15], gain: 0.9, amb: [0.50, 0.80, 0.92], k: [0.046, 0.024, 0.019], c: [0.068, 0.036, 0.029], scat: [0.00336, 0.021, 0.0294], sunScat: [0.012, 0.0168, 0.0168], rays: 0.5, caustic: 1.1, amp: 0.5, chop: 1, haze: [0.72, 0.86, 1.05, 0.0009], exp: 0.86, stars: 0 },
  dusk: { sun: [6.2, 3.3, 1.7], elev: 0.36, sky: [0.60, 0.52, 0.62], gain: 0.7, amb: [0.36, 0.46, 0.42], k: [0.046, 0.036, 0.040], c: [0.050, 0.034, 0.041], scat: [0.0052, 0.0150, 0.0148], sunScat: [0.0155, 0.0150, 0.0095], rays: 0.6, caustic: 0.9, amp: 0.45, chop: 0.8, haze: [1.25, 0.82, 0.58, 0.0013], exp: 1.05, stars: 0 },
  night: { sun: [0.20, 0.27, 0.40], sky: [0.018, 0.026, 0.045], gain: 0.022, amb: [0.017, 0.042, 0.070], k: [0.046, 0.040, 0.034], c: [0.068, 0.050, 0.044], scat: [1.3e-04, 0.00078, 0.00134], sunScat: [0.004, 0.008, 0.0112], rays: 0.81, caustic: 0.8, amp: 0.35, chop: 0.6, haze: [0.012, 0.018, 0.032, 0.0010], exp: 1.35, stars: 1 },
  blue: { sun: [8.0, 7.4, 6.2], sky: [0.72, 0.92, 1.30], gain: 0.85, amb: [0.44, 0.80, 1.05], k: [0.046, 0.021, 0.013], c: [0.068, 0.031, 0.021], scat: [0.00168, 0.01512, 0.0294], sunScat: [0.008, 0.0136, 0.0168], rays: 0.84, caustic: 1.1, amp: 0.62, chop: 1.1, haze: [0.62, 0.82, 1.10, 0.0008], exp: 0.86, stars: 0 },
  storm: { sun: [2.6, 2.7, 2.8], sky: [0.26, 0.30, 0.34], gain: 0.32, amb: [0.34, 0.56, 0.60], k: [0.046, 0.027, 0.024], c: [0.060, 0.032, 0.029], scat: [0.00126, 0.0084, 0.01092], sunScat: [0.0096, 0.0136, 0.0136], rays: 1.05, caustic: 0.6, amp: 1.7, chop: 1.8, haze: [0.23, 0.27, 0.31, 0.0035], exp: 1.3, stars: 0 },
};
const v = new THREE.Vector3();
export class Weather {
  constructor(game) { this.game = game; this.name = null; this.w = WEATHER.morning; this.air = new THREE.Vector3(); this.flash = 0; this.next = 6; }
  /** Resolves once this weather is really on screen; asking twice returns the same promise. */
  set(name) { if (this.name !== name) { this.name = name; this.job = this._load(name).catch((e) => { console.warn('[sky]', e); if (this.name === name) this.name = null; }); } return this.job; }
  async _load(name) {
    const g = this.game, S = SKIES[name], w = WEATHER[name];
    const t = await g.assets.texture(`sky/${name}.webp`, { srgb: false }); if (this.name !== name) return this.job; this.w = w; const s = g.surface; s.sky.uSky.value = t; s.sky.uSkyGain.value = w.gain; s.sky.uNightStars.value = w.stars; s.u.uAmp.value = w.amp; s.u.uChop.value = w.chop;
    // The sky image keeps its own sun; lighting may use a higher elevation so rays and caustics read under water.
    this.air.fromArray(S.sun); if (w.elev) { const h = Math.hypot(this.air.x, this.air.z), c = Math.sqrt(1 - w.elev ** 2); this.air.set(this.air.x / h * c, w.elev, this.air.z / h * c); }
    WATER.uSunDirAir.value.fromArray(S.sun); refractSun(this.air, WATER.uSunDir.value); WATER.uSunCol.value.fromArray(w.sun).multiplyScalar(0.45); WATER.uSkyAmb.value.fromArray(w.sky); WATER.uAmb.value.fromArray(w.amb); WATER.uK.value.fromArray(w.k); WATER.uC.value.fromArray(w.c); WATER.uScat.value.fromArray(w.scat); WATER.uSunScat.value.fromArray(w.sunScat); WATER.uHaze.value.fromArray(w.haze); WATER.uCausticAmt.value = w.caustic; g.post.vol.u.uRays.value = w.rays; g.sun.color.setRGB(...w.sun);
  }
  /** Lightning in the storm; returns nothing, drives the shared light level. */
  update(dt) {
    if (this.name !== 'storm') { this.flash = 0; return; } this.next -= dt; if (this.next < 0) { this.next = 5 + Math.random() * 11; this.flash = 1; this.game.events.emit('thunder', {}); } this.flash = Math.max(0, this.flash - dt * 2.6); const f = this.flash * (0.6 + 0.4 * Math.sin(this.flash * 40)); const w = this.w; WATER.uAmb.value.fromArray(w.amb).addScaledVector(v.set(0.5, 0.75, 0.85), f); WATER.uScat.value.fromArray(w.scat).addScaledVector(v.set(0.012, 0.045, 0.055), f); this.game.surface.sky.uSkyGain.value = w.gain * (1 + f * 5);
  }
}
