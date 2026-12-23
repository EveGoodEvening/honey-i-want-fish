// Audio self-test, no browser: `node scripts/audio-check.mjs [--seconds 300] [--seed 1]`
// Drives every event and state of the contract through src/audio on a strict stub of Web Audio and fails on
// exceptions, invalid AudioParam values, illegal node use, leaked nodes, or long blocking work.
import { performance } from 'node:perf_hooks';

const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i < 0 ? d : +process.argv[i + 1]; };
const SECONDS = arg('seconds', 300);
let seed = arg('seed', 1) >>> 0;
Math.random = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

const problems = new Map();
const bad = (m) => problems.set(m, (problems.get(m) || 0) + 1);
const where = () => (new Error().stack.split('\n').find((l) => l.includes('/src/audio/')) || '').trim().replace(/^.*\/src\/audio\//, '').replace(/\)$/, '');
const live = new Set(); let created = 0; let playing = 0; let peakPlaying = 0;

class Param {
  constructor(ctx, v = 0) { this.ctx = ctx; this._v = v; this.events = 0; }
  ok(v, what) { if (typeof v !== 'number' || !Number.isFinite(v)) { bad(`${what}: ${v} at ${where()}`); return false; } return true; }
  get value() { return this._v; }
  set value(v) { if (this.ok(v, 'value')) this._v = v; }
  time(t, w) { if (this.ok(t, `${w} time`) && t < 0) bad(`${w}: negative time at ${where()}`); }
  setValueAtTime(v, t) { this.ok(v, 'setValueAtTime'); this.time(t, 'setValueAtTime'); this._v = v; this.pos = v; return this; }
  linearRampToValueAtTime(v, t) { this.ok(v, 'linearRamp'); this.time(t, 'linearRamp'); this._v = v; return this; }
  exponentialRampToValueAtTime(v, t) { this.ok(v, 'expRamp'); this.time(t, 'expRamp'); if (v === 0 || this._v === 0 || v * this._v < 0) bad(`expRamp from ${this._v} to ${v} at ${where()}`); this._v = v; return this; }
  setTargetAtTime(v, t, k) { this.ok(v, 'setTarget'); this.time(t, 'setTarget'); this.ok(k, 'setTarget tau'); if (k < 0) bad(`negative tau at ${where()}`); this._v = v; return this; }
  cancelScheduledValues(t) { this.time(t, 'cancel'); return this; }
}
class Node {
  constructor(ctx, params = {}) { this.ctx = ctx; created++; live.add(this); for (const k in params) this[k] = new Param(ctx, params[k]); }
  connect(d) { if (!(d instanceof Node) && !(d instanceof Param)) throw new TypeError(`connect(${d})`); live.add(this); return d; }
  disconnect() { live.delete(this); }
}
class Source extends Node {
  start(t = 0, o = 0) {
    if (this.t0 !== undefined) throw new Error('InvalidStateError: started twice');
    if (!(t >= 0) || !(o >= 0)) throw new RangeError(`start(${t}, ${o})`);
    if (this instanceof BufferSource && !this.buffer) bad(`source without a buffer at ${where()}`);
    this.t0 = t; this.t1 = Infinity; this.ctx.sources.add(this);
  }
  stop(t = this.ctx.currentTime) { if (this.t0 === undefined) throw new Error('InvalidStateError: stop before start'); if (!(t >= 0)) throw new RangeError(`stop(${t})`); this.t1 = t; }
}
class BufferSource extends Source {}
class Buffer { constructor(c, n, r) { if (!(c > 0 && n > 0 && r >= 3000)) throw new Error('NotSupportedError: buffer'); this.numberOfChannels = c; this.length = n; this.sampleRate = r; this.duration = n / r; this.d = Array.from({ length: c }, () => new Float32Array(n)); this.checked = false; } getChannelData(c) { return this.d[c]; } }
const buffers = [];
class Ctx {
  constructor() { this.currentTime = 0; this.sampleRate = 48000; this.state = 'suspended'; this.sources = new Set(); this.destination = new Node(this); const p = {}; for (const k of ['positionX', 'positionY', 'positionZ', 'forwardX', 'forwardY', 'forwardZ', 'upX', 'upY', 'upZ']) p[k] = new Param(this, 0); this.listener = p; Ctx.last = this; }
  resume() { this.state = 'running'; return Promise.resolve(); }
  suspend() { this.state = 'suspended'; return Promise.resolve(); }
  close() { this.state = 'closed'; return Promise.resolve(); }
  createGain() { return new Node(this, { gain: 1 }); }
  createBiquadFilter() { return new Node(this, { frequency: 350, Q: 1, gain: 0, detune: 0 }); }
  createDynamicsCompressor() { return new Node(this, { threshold: -24, knee: 30, ratio: 12, attack: 0.003, release: 0.25 }); }
  createWaveShaper() { return new Node(this); }
  createConvolver() { const n = new Node(this); let b = null; Object.defineProperty(n, 'buffer', { get: () => b, set: (x) => { if (x.sampleRate !== this.sampleRate) throw new Error('NotSupportedError: convolver rate'); b = x; } }); return n; }
  createStereoPanner() { return new Node(this, { pan: 0 }); }
  createPanner() { return new Node(this, { positionX: 0, positionY: 0, positionZ: 0 }); }
  createOscillator() { return new Source(this, { frequency: 440, detune: 0 }); }
  createBufferSource() { return new BufferSource(this, { playbackRate: 1, detune: 0 }); }
  createBuffer(c, n, r) { const b = new Buffer(c, n, r); buffers.push(b); return b; }
  tick(dt) { if (this.state !== 'running') return; this.currentTime += dt; playing = 0; for (const s of this.sources) if (s.t1 <= this.currentTime) this.sources.delete(s); else playing++; if (playing > peakPlaying) peakPlaying = playing; }
}

const { Audio } = await import('../src/audio/Audio.js');
const { MISSIONS } = await import('../src/game/data.js');

function makeGame() {
  const map = new Map();
  return {
    state: 'boot', settings: undefined, mission: undefined,
    events: { on(n, f) { (map.get(n) || map.set(n, []).get(n)).push(f); }, emit(n, d) { for (const f of map.get(n) || []) f(d); }, map },
    setState(to) { const from = this.state; this.state = to; this.events.emit('state', { from, to }); },
  };
}

// 1. No Web Audio at all: silent, never throws.
{
  const g = makeGame(); const a = new Audio(g); a.update(0.016); a.unlock(); g.setState('title'); g.events.emit('shoot'); a.update(0.016); a.dispose();
  if (a.error) bad(`without Web Audio: ${a.error}`);
  globalThis.AudioContext = class { constructor() { throw new Error('no device'); } };
  const w = console.warn; console.warn = () => {}; const b = new Audio(makeGame()); b.unlock(); b.update(0.016); console.warn = w;
}

// 2. The whole game, five simulated minutes.
globalThis.AudioContext = Ctx;
const game = makeGame(); const audio = new Audio(game);
let worst = 0; let worstAt = ''; const slow = [];
const timed = (name, fn) => { const t = performance.now(); fn(); const d = performance.now() - t; if (d > worst) { worst = d; worstAt = name; } if (d > 12) slow.push(`${name} ${d.toFixed(0)} ms`); };
timed('unlock (cold)', () => audio.unlock()); const ctx = Ctx.last;
if (ctx.state !== 'running') bad('unlock did not resume the context');
const E = (n, d) => timed(n, () => game.events.emit(n, d));
let T = 0; let peakNodes = 0; const trace = []; const DT = 1 / 60;
const vec = (x, y, z) => ({ x, y, z });
const step = (sec, each) => {
  for (let t = 0; t < sec; t += DT) { ctx.tick(DT); T += DT; each?.(t); timed('update', () => audio.update(DT)); if (audio.error) { console.error(audio.error); bad(`exception: ${audio.error.message}`); audio.error = null; } }
  peakNodes = Math.max(peakNodes, live.size); trace.push([T.toFixed(0), game.state, live.size, audio.pool.list.length, audio.music.pool.list.length]);
};
step(1); game.setState('title'); step(14); // everything undefined so far
game.settings = { volume: 0.8, music: 0.7 }; game.camera = { matrixWorld: { elements: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 2, 0, 1] } };
const KINDS = ['blacktip', 'mako', 'hammerhead', 'greatwhite', 'megalodon', 'unknown', undefined];
let day = 0;
while (T < SECONDS - 25 || day < MISSIONS.length) {
  const m = MISSIONS[day++ % MISSIONS.length]; game.mission = m;
  game.setState('order'); for (const [from, text] of m.order) { E('msg', { from, text }); step(0.4); } E('msg', { from: 'sys', text: '' }); E('ui:move'); E('ui:ok'); step(1.5);
  const pl = game.player = { pos: vec(0, -1, 0), vel: vec(0, 0, 0), depth: 0, under: false, o2: 150, o2Max: 150, hp: 100, hpMax: 100, kick: 0 };
  game.gun = { state: 'ready', tension: 0, reload: 1, dist: 0 }; game.danger = 0; game.blood = 0;
  game.predators = m.predators.map((kind, i) => ({ kind, pos: vec(30 + i, -20, 5), state: 'patrol', dist: 30, hp: 100, hpMax: 100, boss: kind === 'megalodon' }));
  game.setState('dive'); E('dive'); const maxDepth = [14, 22, 32, 33, 40, 88][(day - 1) % 6];
  const swim = (sec, extra) => step(sec, (t) => {
    pl.under = true; pl.kick = Math.max(0, Math.sin(T * 0.7)); pl.vel.x = pl.kick * 3; pl.vel.y = Math.sin(T) * 0.4; pl.depth = Math.min(maxDepth, pl.depth + DT * 9); pl.pos.y = -pl.depth; pl.pos.x += pl.vel.x * DT; pl.o2 = Math.max(1, pl.o2 - DT * 4);
    for (const p of game.predators) { p.pos.x += Math.sin(T) * DT; p.dist = 8 + 22 * (1 - game.danger); } const e = game.camera.matrixWorld.elements; e[12] = pl.pos.x; e[13] = pl.pos.y; extra?.(t);
  });
  swim(6); E('shoot'); game.gun.state = 'flying'; swim(0.3); E('spear:miss', day % 2 ? { pos: vec(3, -8, 2) } : {}); game.gun.state = 'reloading'; E('reload'); swim(1.4, (t) => { game.gun.reload = t / 1.4; }); game.gun.state = 'ready'; swim(0.5);
  for (const part of ['brain', 'body', 'tail']) { E('shoot'); swim(0.2); E('spear:hit', { sp: 'sevenband', part, pos: vec(2, -9, 2) }); }
  game.gun.state = 'hooked'; E('fight:start', { sp: 'sevenband' }); E('fight:run'); swim(3, (t) => { game.gun.tension = 0.5 + 0.5 * Math.sin(t * 2); game.gun.dist = 9 + Math.sin(t * 3) * 3; });
  E('fight:end', { ok: day % 2 === 1 }); E('line:snap'); game.gun.state = 'ready'; E('catch', { sp: 'sevenband', kg: 9, q: 1 + (day % 3) }); E('grab', { sp: 'lobster' }); E('bag:full'); E('o2:low');
  for (const kind of KINDS.slice(0, 2 + day)) { E('shark:spot', { kind }); game.danger = 0.8; for (const p of game.predators) p.state = 'charge'; E('shark:charge', { kind, eta: 1.1 }); swim(1.1); if (day % 2) E('deflect', { kind }); else { E('shark:hit', { kind }); E('hurt', { amount: 24, kind }); } E('slash'); swim(0.5); E('shark:flee', { kind }); E('stolen', { sp: 'trevally' }); }
  if (m.id === 'meg') { for (let n = 0; n <= 3; n++) { E('boss:phase', { n }); E('boss:roar'); game.danger = 0.6 + n * 0.1; swim(9); } game.predators[0].hp = 0; E('boss:dead'); }
  game.setState('pause'); step(1.5); game.setState('dive'); swim(1);
  pl.o2 = 8; E('o2:critical'); swim(3); game.danger = 0;
  // hostile values must not reach an AudioParam
  const keep = { ...game }; game.danger = NaN; game.gun = { state: 'hooked', tension: NaN, dist: undefined }; pl.vel.x = NaN; pl.o2 = NaN; pl.depth = NaN; game.predators.push({ kind: 'mako', pos: vec(NaN, 0, 0), dist: 3 }, null); game.settings = { volume: 'x', music: NaN };
  step(0.3); for (const n of ['shark:charge', 'spear:hit', 'cook:beat', 'deposit', 'catch', 'hurt']) { E(n); E(n, { pos: vec(NaN, 1, 2), eta: NaN, amount: NaN, count: NaN, i: NaN, q: NaN }); }
  game.predators.length = m.predators.length; Object.assign(game, { danger: 0, gun: { state: 'ready' }, settings: keep.settings }); pl.vel.x = 0; pl.o2 = 100; pl.depth = 0;
  pl.under = false; E('surface', { out: day % 2 === 0 }); step(1.5); E('o2:refill'); E('deposit', { count: day }); step(1.5);
  if (day === 2) { E('blackout', { why: 'air' }); game.setState('blackout'); step(6); }
  game.setState('cook'); for (let i = 0; i < 3; i++) { step(1.6); E('cook:beat', { i, score: (day * 0.31 + i * 0.4) % 1 }); E('ui:ok'); } step(1);
  game.setState('result'); E('result', { stars: 1 + (day % 3) }); step(4); game.setState('shop'); E('buy', { id: 'fins' }); E('toast', { text: '' }); step(4);
}
// 3. An event storm must stay inside the voice caps.
game.setState('dive'); for (let k = 0; k < 40; k++) for (const n of game.events.map.keys()) if (n !== 'state') E(n, { kind: 'mako', part: 'body', pos: vec(1, 1, 1), n: 2, stars: 3, count: 3, i: 1, score: 1, eta: 1 }); const storm = live.size; step(1);
game.setState('ending'); step(22);
const missing = ['order', 'dive', 'surface', 'shoot', 'spear:hit', 'spear:miss', 'reload', 'fight:start', 'fight:run', 'fight:end', 'line:snap', 'catch', 'deposit', 'bag:full', 'stolen', 'grab', 'slash', 'deflect', 'hurt', 'shark:spot', 'shark:charge', 'shark:hit', 'shark:flee', 'boss:phase', 'boss:roar', 'boss:dead', 'o2:low', 'o2:critical', 'o2:refill', 'blackout', 'cook:beat', 'result', 'buy', 'msg', 'ui:move', 'ui:ok', 'toast'].filter((n) => n !== 'order' && !game.events.map.has(n));
if (missing.length) bad(`events without a listener: ${missing}`);
const playState = live.size; game.setState('boot'); step(30); const idle = live.size;
let mb = 0; for (const b of buffers) { mb += b.length * b.numberOfChannels * 4 / 1048576; for (const d of b.d) for (let i = 0; i < d.length; i++) if (!(Math.abs(d[i]) <= 4)) { bad(`bad sample in a ${b.duration.toFixed(1)} s buffer`); break; } }
if (peakNodes > 1500) bad(`too many live nodes: ${peakNodes}`); if (storm > 3000) bad(`event storm: ${storm} live nodes`); if (idle > 150) bad(`leak: ${idle} nodes alive after 30 s of silence`);
if (ctx.sources.size > 0) bad(`${ctx.sources.size} sources still running when idle`);
audio.dispose(); const E2 = game.events; E2.emit('shoot'); audio.update(0.016);

if (process.argv.includes('-v')) { for (const t of trace) console.log(t.join('\t')); console.log(slow.join('\n')); }
console.log(JSON.stringify({ simulated: Math.round(T), created, peakNodes, storm, atEnding: playState, idle, peakSources: peakPlaying, samplesMB: +mb.toFixed(1), slowest: `${worstAt} ${worst.toFixed(1)} ms` }));
for (const [m, n] of problems) console.error(`FAIL ×${n} ${m}`);
console.log(problems.size ? 'AUDIO FAILED' : 'AUDIO OK'); process.exit(problems.size ? 1 : 0);
