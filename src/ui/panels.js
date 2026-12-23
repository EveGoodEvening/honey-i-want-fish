// Settings and credits: opened over the title or the pause screen.
import { h, clamp } from './dom.js';

const pct = (v) => `${Math.round(v * 100)}`;
const ROWS = [
  { k: 'quality', name: '画质', options: [['low', '低'], ['medium', '中'], ['high', '高']] },
  { k: 'sens', name: '灵敏度', min: 0.2, max: 3, step: 0.1, def: 1, show: (v) => v.toFixed(1) },
  { k: 'fov', name: '视野', min: 60, max: 100, step: 1, def: 75, show: (v) => `${Math.round(v)}°` },
  { k: 'volume', name: '音量', min: 0, max: 1, step: 0.05, def: 0.8, show: pct },
  { k: 'music', name: '音乐', min: 0, max: 1, step: 0.05, def: 0.6, show: pct },
  { k: 'invertY', name: '反转 Y 轴', options: [[false, '关'], [true, '开']] },
  { k: 'shake', name: '镜头晃动', min: 0, max: 1, step: 0.1, def: 1, show: pct, options: [[false, '关'], [true, '开']] },
];

function panel(ui, title, close) {
  const body = h('div', { class: 'panel-body' });
  const el = h('section', { class: 'screen panel', role: 'dialog', 'aria-label': title },
    h('div', { class: 'col' }, h('h2', { class: 'head', text: title }), body, ui.button('返回', close, { cls: 'item back' })));
  return { el, body, esc: close };
}

export function settingsPanel(ui, close) {
  const p = panel(ui, '设置', close);
  const st = ui.game.settings || (ui.game.settings = {});
  const save = (k, v) => {
    if (typeof ui.game.actions?.setSetting === 'function') ui.game.actions.setSetting(k, v);
    else st[k] = v;
  };
  for (const r of ROWS) {
    // `shake` may be stored as an on/off flag or as an amount.
    const asOptions = r.options && !(r.step && typeof st[r.k] === 'number');
    p.body.append(asOptions ? optionRow(ui, r, st, save) : sliderRow(ui, r, st, save));
  }
  return p;
}

function optionRow(ui, r, st, save) {
  let i = Math.max(0, r.options.findIndex(([v]) => v === st[r.k]));
  if (r.step && st[r.k] == null) i = 1;
  const opts = r.options.map(([, name], n) => {
    const o = h('span', { class: 'opt', text: name });
    o.addEventListener('click', (e) => { e.stopPropagation(); set(n); });
    return o;
  });
  const el = h('div', { class: 'set', role: 'slider', tabindex: '0', 'data-nav': true, 'aria-label': r.name, 'aria-valuemin': '0', 'aria-valuemax': String(opts.length - 1) },
    h('span', { class: 'set-name', text: r.name }), h('span', { class: 'opts' }, ...opts));
  const draw = () => {
    opts.forEach((o, n) => o.classList.toggle('is-on', n === i));
    el.setAttribute('aria-valuenow', String(i));
    el.setAttribute('aria-valuetext', r.options[i][1]);
  };
  const set = (n) => {
    if (n === i || !r.options[n]) return;
    i = n;
    draw();
    save(r.k, r.options[i][0]);
    ui.sound('ok');
  };
  el._slide = (d) => set(i + d);
  el.addEventListener('click', () => set((i + 1) % opts.length));
  draw();
  return el;
}

function sliderRow(ui, r, st, save) {
  let v = clamp(Number.isFinite(st[r.k]) ? st[r.k] : r.def, r.min, r.max);
  const bar = h('i');
  const track = h('span', { class: 'track' }, h('span', { class: 'rail' }, bar));
  const val = h('span', { class: 'set-val' });
  const el = h('div', { class: 'set', role: 'slider', tabindex: '0', 'data-nav': true, 'aria-label': r.name, 'aria-valuemin': String(r.min), 'aria-valuemax': String(r.max) },
    h('span', { class: 'set-name', text: r.name }), track, val);
  const draw = () => {
    bar.style.transform = `scaleX(${((v - r.min) / (r.max - r.min)).toFixed(3)})`;
    val.textContent = r.show(v);
    el.setAttribute('aria-valuenow', v.toFixed(2));
    el.setAttribute('aria-valuetext', r.show(v));
  };
  const set = (n) => {
    n = clamp(Number((Math.round(n / r.step) * r.step).toFixed(3)), r.min, r.max);
    if (n === v) return;
    v = n;
    draw();
    save(r.k, v);
    ui.sound('move');
  };
  el._slide = (d) => set(v + d * r.step);
  const drag = (e) => {
    const b = track.getBoundingClientRect();
    if (b.width) set(r.min + clamp((e.clientX - b.left) / b.width, 0, 1) * (r.max - r.min));
  };
  track.addEventListener('pointerdown', (e) => {
    if (e.button) return;
    track.setPointerCapture?.(e.pointerId);
    track._drag = true;
    drag(e);
  });
  track.addEventListener('pointermove', (e) => { if (track._drag) drag(e); });
  const end = () => { track._drag = false; };
  track.addEventListener('pointerup', end);
  track.addEventListener('pointercancel', end);
  draw();
  return el;
}

const BASE = import.meta.env?.BASE_URL ?? './';
async function readText(name) {
  const r = await fetch(BASE + name);
  const t = r.ok ? await r.text() : '';
  // The dev server answers unknown paths with index.html.
  if (!t.trim() || /^\s*<(!doctype|html)/i.test(t)) throw new Error(`${name} unavailable`);
  return t.trim();
}

export function creditsPanel(ui, close) {
  const p = panel(ui, '致谢', close);
  const text = h('div', { class: 'credits', text: '正在读取…' });
  p.el.classList.add('is-credits');
  p.body.append(text);
  Promise.allSettled([readText('CREDITS.txt'), readText('THIRD_PARTY_NOTICES.txt')]).then((all) => {
    const got = all.filter((r) => r.status === 'fulfilled').map((r) => r.value);
    text.replaceChildren(...(got.length ? got.map((t) => h('pre', { text: t })) : [h('p', { text: '名单没有读出来。请检查网络后重新打开这一页。' })]));
  });
  // One button only, so the arrows scroll.
  p.key = (e, down) => {
    const d = { ArrowDown: 1, KeyS: 1, PageDown: 6, ArrowUp: -1, KeyW: -1, PageUp: -6 }[e.code];
    if (!d) return false;
    if (down) p.body.scrollTop += d * window.innerHeight * 0.08;
    return true;
  };
  return p;
}
