// First dive only: one line at a time, gone as soon as the player has done it.
import { h, key, setOn, num } from './dom.js';

const KEY = 'fish2.tut';
export function resetTutorial() { try { localStorage.removeItem(KEY); } catch { /* storage blocked */ } }
const isDone = () => { try { return !!localStorage.getItem(KEY); } catch { return false; } };
const markDone = () => { try { localStorage.setItem(KEY, '1'); } catch { /* storage blocked */ } };

/** say: string | {k: key} pieces. ok(t): performed? t = running totals (see update). when: wait before showing. */
const STEPS = [
  { say: ['移动鼠标看看四周，', { k: 'W A S D' }, '往看的方向游'], ok: (t) => t.turned > 0.9 && t.moved > 3 },
  { say: [{ k: 'C' }, '下潜，', { k: '空格' }, '上浮'], ok: (t) => t.depth > 4 && t.sunk > 1.5 },
  { say: ['慢慢靠近一条鱼，按住', { k: '右键' }, '瞄准'], ok: (t) => t.aimed > 0.35 },
  { say: [{ k: '左键' }, '放箭，瞄头最准'], ok: (t) => t.shots > 0 },
  { say: ['中了就按住', { k: '左键' }, '收线，把鱼拉到身边'], alt: ['没中？按', { k: 'R' }, '重新装填'], useAlt: (t) => t.empty, ok: (t) => t.catches > 0 },
  { say: ['够了。跟着罗盘上的小船回去，靠近按', { k: 'E' }, '上船'], when: (t) => t.complete || t.air < 0.4, ok: (t) => t.home > 0 },
];

const pieces = (list) => list.map((p) => (typeof p === 'string' ? p : key(p.k)));

export class Tutorial {
  constructor(game) {
    this.game = game;
    this.el = h('div', { class: 'tut', role: 'status' });
    this.t = { turned: 0, moved: 0, depth: 0, sunk: 0, aimed: 0, shots: 0, catches: 0, home: 0, empty: false, complete: false, air: 1 };
    this.on = false;
    const count = (name, k) => game.events?.on(name, () => { if (this.on) this.t[k]++; });
    count('shoot', 'shots');
    count('catch', 'catches');
    count('deposit', 'home');
  }

  enter(mission) {
    this.on = mission?.day === 1 && !!mission.order && !isDone();
    this.i = 0;
    this.gap = 1.6;
    this.shown = false;
    this.age = 0;
    this.alt = false;
    this.yaw = null;
    for (const k in this.t) this.t[k] = typeof this.t[k] === 'number' ? 0 : false;
    setOn(this.el, 'is-on', false);
  }

  /** The dive ended (ashore, or blacked out). */
  leave() {
    if (this.on && this.i >= 4) markDone(); // knows how to swim and shoot: don't lecture again
    this.on = false;
    setOn(this.el, 'is-on', false);
  }

  update(dt, complete) {
    if (!this.on) return;
    const { player: p, gun } = this.game;
    const t = this.t;
    const step = STEPS[this.i];
    if (this.yaw != null) {
      t.turned += Math.abs(num(p.yaw) - this.yaw) + Math.abs(num(p.pitch) - this.pitch);
      const v = p.vel;
      if (v) t.moved += Math.hypot(num(v.x), num(v.y), num(v.z)) * dt;
      t.sunk += Math.max(0, num(p.depth) - t.depth);
    }
    this.yaw = num(p.yaw);
    this.pitch = num(p.pitch);
    t.depth = num(p.depth);
    if (p.aiming) t.aimed += dt;
    t.empty = gun?.state === 'empty' || gun?.state === 'reloading';
    t.complete = complete;
    t.air = p.o2Max ? num(p.o2) / p.o2Max : 1;

    if (!this.shown) {
      this.gap -= dt;
      if (this.gap > 0 || (step.when && !step.when(t))) return;
      if (step.ok(t)) return this._next(0); // already did it unprompted
      this.shown = true;
      this.age = 0;
      this._write(step, false);
      setOn(this.el, 'is-on', true);
      return;
    }
    this.age += dt;
    const alt = !!step.useAlt?.(t);
    if (alt !== this.alt) this._write(step, alt);
    if (this.age > 1 && step.ok(t)) this._next(0.9);
  }

  _write(step, alt) {
    this.alt = alt;
    this.el.replaceChildren(...pieces(alt ? step.alt : step.say));
  }

  _next(gap) {
    setOn(this.el, 'is-on', false);
    this.shown = false;
    this.gap = gap;
    if (++this.i >= STEPS.length) { this.on = false; markDone(); }
  }
}
