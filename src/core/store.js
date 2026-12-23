// Save data, settings and the event bus.
export class Events { constructor() { this.m = {}; } on(n, f) { (this.m[n] ??= []).push(f); return () => { this.m[n] = this.m[n].filter((x) => x !== f); }; } emit(n, d = {}) { for (const f of this.m[n] ?? []) { try { f(d); } catch (e) { console.error(`[event ${n}]`, e); } } } }
const read = (k) => { try { const v = JSON.parse(localStorage.getItem(k)); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; } catch { return {}; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode: play on without saving */ } };
const num = (v, a, b, d) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(b, Math.max(a, v)) : d);
export const GEARS = ['tank', 'gun', 'fins', 'bag', 'suit', 'torch'];
export function freshSave() { return { day: 1, money: 0, up: Object.fromEntries(GEARS.map((k) => [k, 0])), best: {}, done: false, seed: (Math.random() * 1e6) | 0 }; }
export function loadSave() { const s = read('fish2.save'), o = freshSave(); o.day = Math.round(num(s.day, 1, 7, 1)); o.money = Math.round(num(s.money, 0, 1e9, 0)); for (const k of GEARS) o.up[k] = Math.round(num(s.up?.[k], 0, 3, 0)); for (let d = 1; d <= 6; d++) if (s.best?.[d]) o.best[d] = Math.round(num(s.best[d], 1, 3, 1)); o.done = s.done === true; o.seed = Math.round(num(s.seed, 0, 1e6, o.seed)); return o; }
export const storeSave = (s) => write('fish2.save', s);
export function loadSettings(quality) { const s = read('fish2.settings'); return { quality: ['low', 'medium', 'high'].includes(s.quality) ? s.quality : quality, sens: num(s.sens, 0.1, 3, 1), invertY: s.invertY === true, fov: num(s.fov, 60, 105, 78), volume: num(s.volume, 0, 1, 0.8), music: num(s.music, 0, 1, 0.7), shake: num(s.shake, 0, 1, 1) }; }
export const storeSettings = (s) => write('fish2.settings', s);
/** Guess a preset from the GPU string. */
export function detectQuality(gl) { let n = ''; try { const e = gl.getExtension('WEBGL_debug_renderer_info'); n = String(gl.getParameter(e ? e.UNMASKED_RENDERER_WEBGL : gl.RENDERER)).toLowerCase(); } catch { /* unknown */ } if (/swiftshader|llvmpipe|basic render|mali|adreno|powervr/.test(n)) return 'low'; if (/rtx|radeon rx|rx [5-9]\d{3}|gtx 1[06]\d0|arc|apple m\d (pro|max|ultra)|apple m[3-9]/.test(n)) return 'high'; if (/intel|uhd|iris|vega|radeon\(tm\) graphics/.test(n)) return 'low'; return 'medium'; }
