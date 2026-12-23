import './ui.css';
import { h } from './dom.js';
import { Hud } from './hud.js';
import { cookScreen } from './cook.js';
import { titleScreen, orderScreen, resultScreen, shopScreen, pauseScreen, blackoutScreen, endingScreen, cineScreen } from './screens.js';
import { MISSIONS } from '../game/data.js';

export { bootScreen } from './boot.js';

const SCREENS = {
  title: titleScreen, order: orderScreen, cook: cookScreen, result: resultScreen,
  shop: shopScreen, blackout: blackoutScreen, ending: endingScreen, cine: cineScreen,
};
const NAV = '[data-nav]:not([hidden])';
const ARM_MS = 300; // a new screen ignores activation this long, so a held or mashed key can't fall through it
const PREV = new Set(['ArrowUp', 'ArrowLeft', 'KeyW', 'KeyA']);
const NEXT = new Set(['ArrowDown', 'ArrowRight', 'KeyS', 'KeyD']);
const PRESS = new Set(['Enter', 'NumpadEnter', 'Space']);

/**
 * A layer is { el, update?(dt), key?(event, down) -> handled, esc?(), destroy?(), first? }.
 * Stack: base (one per game.state) < pause < panel (settings / credits). Only the top one is interactive.
 */
export class UI {
  constructor(game, root) {
    this.game = game;
    this.el = h('div', { class: 'ui' });
    root.append(this.el);
    this.facts = { why: 'air', result: null, moneyBefore: null }; // remembered between events and the screens that show them
    this.state = null;
    this.base = null;
    this.baseState = null;
    this.layers = [];
    this.armAt = 0;
    this._last = 0;
    this._quiet = false;
    this.hud = new Hud(this);
    this.lockEl = h('div', { class: 'lock-hint', text: '点一下画面，继续下潜' });
    this.el.append(this.lockEl);

    const on = (name, fn) => game.events?.on(name, fn);
    on('state', (d) => this._sync(d?.to ?? game.state));
    // These may come before or after the matching state change.
    on('blackout', (d) => { this.facts.why = d?.why; this._remake('blackout'); });
    on('result', (d) => { this.facts.result = d || null; this._remake('result'); });

    window.addEventListener('keydown', (e) => this._key(e, true), true);
    window.addEventListener('keyup', (e) => this._key(e, false), true);
    this.el.addEventListener('focusin', (e) => {
      const it = e.target.closest?.('[data-nav]');
      if (!it) return;
      const top = this.top;
      if (top && top.focused !== it) {
        top.focused = it;
        if (!this._quiet) this.sound('move');
      }
    });
    this.el.addEventListener('pointerover', (e) => { // hover and keyboard share one highlight
      const it = e.target.closest?.('[data-nav]');
      if (it && it !== document.activeElement) it.focus({ preventScroll: true });
    });
    this._sync(game.state);
  }

  get top() { return this.layers[this.layers.length - 1] || null; }

  get mission() {
    const g = this.game;
    return g.mission || MISSIONS[Math.min(MISSIONS.length, Math.max(1, g.save?.day || 1)) - 1];
  }

  sound(kind) { this.game.events?.emit(kind === 'ok' ? 'ui:ok' : 'ui:move', {}); }

  /** Calls game.actions[name] if the game provides it. */
  act(name, ...args) {
    const a = this.game.actions;
    if (typeof a?.[name] === 'function') return a[name](...args);
    console.warn(`[ui] game.actions.${name} missing`);
    return undefined;
  }

  update(dt) {
    const now = performance.now();
    const wall = this._last ? Math.min(0.25, (now - this._last) / 1000) : 0;
    this._last = now;
    this.waited = this.game.waiting ? (this.waited || 0) + wall : 0;
    this.lockEl.classList.toggle('is-on', this.waited > 0.35);
    this.el.classList.toggle('is-held', !!this.game.dir?.hold || this.game.player?.dying > 0.12);
    const step = dt > 0 ? Math.min(dt, 0.25) : wall; // the game clock stands still in menus; the UI does not
    if (this.game.state !== this.state) this._sync(this.game.state);
    if (this.state !== 'pause') this.base?.update?.(step);
    for (let i = 0; i < this.layers.length; i++) if (this.layers[i] !== this.base) this.layers[i].update?.(step);
  }

  // ---- layers

  _sync(state) {
    if (!state || state === this.state) return;
    const from = this.state;
    this.state = state;
    this.el.dataset.state = state;
    while (this.layers.length && this.top !== this.base) this._drop(this.layers.pop());
    if (state === 'pause') return this._push(pauseScreen(this));
    if (state === this.baseState && from === 'pause') return this._settle(); // resumed: what was there is still there
    if (this.base) {
      this.layers.length = 0;
      if (this.base === this.hud) this.hud.leave(); else this._drop(this.base);
      this.base = null;
    }
    this.baseState = state;
    if (state === 'cook') {
      this.facts.moneyBefore = this.game.save?.money ?? null;
      this.facts.result = null;
    }
    if (state === 'dive') {
      this.hud.enter();
      this.base = this.hud;
    } else if (SCREENS[state]) this.base = SCREENS[state](this);
    if (this.base) this._push(this.base); else this._settle();
  }

  /** Rebuilds the screen on display after its facts changed. */
  _remake(state) {
    if (this.state !== state || this.baseState !== state || !this.base) return;
    while (this.top !== this.base) this._drop(this.layers.pop());
    this.layers.length = 0;
    this._drop(this.base);
    this.base = SCREENS[state](this);
    this._push(this.base);
  }

  _push(layer) {
    this.layers.push(layer);
    if (layer.el.parentNode !== this.el) this.el.append(layer.el);
    this._settle();
  }

  _drop(layer) {
    layer.destroy?.();
    layer.el.inert = true;
    layer.el.classList.add('is-leaving');
    setTimeout(() => layer.el.remove(), 500);
  }

  /** Only the top layer is live; focus goes to where it last was in that layer. */
  _settle() {
    const top = this.top;
    for (const l of this.layers) {
      l.el.inert = l !== top;
      l.el.classList.toggle('is-under', l !== top);
    }
    this.arm();
    const target = top && (top.focused?.isConnected ? top.focused : top.first || top.el.querySelector(NAV));
    if (target) this.focus(target); else document.activeElement?.blur?.();
  }

  openPanel(make) {
    const top = this.top;
    this._push(make(this, () => {
      if (this.top === top) return;
      this._drop(this.layers.pop());
      this._settle();
    }));
  }

  // ---- focus and activation

  arm() { this.armAt = performance.now() + ARM_MS; }

  focus(el) {
    this._quiet = true;
    el.focus({ preventScroll: true });
    this._quiet = false;
  }

  /**
   * Menu entry. opts: cls, note (quiet text beside it), confirm (asks once more with this text),
   * go (changes screen: swallow double activation), sound (default true).
   */
  button(label, fn, opts = {}) {
    const text = h('span', { class: 'item-label', text: label });
    const el = h('button', { class: opts.cls || 'item', type: 'button', 'data-nav': true }, text, opts.note && h('span', { class: 'item-note', text: opts.note }));
    let asked = false;
    let busyUntil = 0;
    const reset = () => { if (asked) { asked = false; text.textContent = label; el.classList.remove('is-asking'); } };
    el.addEventListener('blur', reset);
    el.addEventListener('click', () => {
      const now = performance.now();
      if (now < this.armAt || now < busyUntil) return;
      if (opts.confirm && !asked) {
        asked = true;
        text.textContent = opts.confirm;
        el.classList.add('is-asking');
        this.sound('move');
        busyUntil = now + 250;
        return;
      }
      if (opts.go) busyUntil = now + 1000;
      reset();
      this.sound('ok');
      fn();
    });
    return el;
  }

  _key(e, down) {
    const top = this.top;
    if (this.game.lost) return;
    if (!top || e.metaKey || e.altKey || e.ctrlKey) return;
    if (top === this.hud) {
      if (e.code === 'Tab') { e.preventDefault(); if (down && !e.repeat) this.hud.toggleOrder(); }
      return;
    }
    const code = e.code;
    if (code === 'Escape') {
      if (top.esc) {
        // Keep it from the game's own Esc handler, which would pause again right after this resumes.
        e.preventDefault();
        e.stopPropagation();
        if (down && !e.repeat) { this.sound('ok'); top.esc(); }
      }
      return;
    }
    if (top.key?.(e, down)) { e.preventDefault(); return; }
    const press = PRESS.has(code);
    if (!down) { if (press) e.preventDefault(); return; } // buttons are clicked on keydown, below
    const active = document.activeElement;
    const inside = active && top.el.contains(active) && active.matches?.(NAV);
    if (press) {
      e.preventDefault();
      if (e.repeat) return;
      if (inside) active.click(); else this._step(top, 0);
      return;
    }
    const dir = PREV.has(code) ? -1 : NEXT.has(code) ? 1 : 0;
    if (!dir) return;
    e.preventDefault();
    if (inside && active._slide && (code === 'ArrowLeft' || code === 'ArrowRight' || code === 'KeyA' || code === 'KeyD')) active._slide(dir);
    else this._step(top, dir);
  }

  _step(layer, dir) {
    const items = [...layer.el.querySelectorAll(NAV)];
    if (!items.length) return;
    let i = items.indexOf(document.activeElement);
    if (i < 0) i = Math.max(0, items.indexOf(layer.focused)); else i = (i + dir + items.length) % items.length;
    items[i].focus({ preventScroll: true });
    items[i].scrollIntoView?.({ block: 'nearest' });
  }
}
