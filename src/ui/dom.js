// Small DOM helpers. Setters cache the last value on the node, so per-frame calls cost nothing until something changes.
import { SPECIES, PREDATORS } from '../game/data.js';

const NS = 'http://www.w3.org/2000/svg';

function fill(el, props, kids) {
  if (props) {
    for (const k in props) {
      const v = props[k];
      if (v == null || v === false) continue;
      if (k === 'text') el.textContent = v;
      else el.setAttribute(k, v === true ? '' : v);
    }
  }
  for (const c of kids) if (c != null && c !== false) el.append(c);
  return el;
}
/** h('div', { class, text, ...attributes }, ...children) */
export const h = (tag, props, ...kids) => fill(document.createElement(tag), props, kids);
/** Same for SVG. */
export const s = (tag, props, ...kids) => fill(document.createElementNS(NS, tag), props, kids);

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const clamp01 = (v) => (v > 0 ? (v < 1 ? v : 1) : 0);
export const num = (v, d = 0) => (Number.isFinite(v) ? v : d);

export function setText(el, v) {
  if (el._text !== v) { el._text = v; el.textContent = v; }
}
export function setOn(el, cls, on) {
  const key = '_on_' + cls;
  on = !!on;
  if (el[key] !== on) { el[key] = on; el.classList.toggle(cls, on); }
}
/** Opacity in 1/50 steps; fully transparent nodes are taken out of painting. */
export function setAlpha(el, a) {
  const q = Math.round(clamp01(a) * 50);
  if (el._alpha === q) return;
  el._alpha = q;
  el.style.opacity = q / 50;
  el.style.visibility = q ? 'visible' : 'hidden';
}
/** Drawn share of a path that has pathLength=100. */
export function setArc(el, frac) {
  const q = Math.round(clamp01(frac) * 400);
  if (el._arc === q) return;
  el._arc = q;
  el.style.strokeDasharray = `${q / 4} 200`;
}

/** SVG arc, degrees, 0 = right, clockwise. */
export function arcPath(cx, cy, r, a0, a1) {
  const p = (a) => {
    const t = (a * Math.PI) / 180;
    return `${(cx + Math.cos(t) * r).toFixed(2)} ${(cy + Math.sin(t) * r).toFixed(2)}`;
  };
  return `M${p(a0)}A${r} ${r} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${p(a1)}`;
}

const STAR = 'M10 1.6l2.5 5.4 5.9.7-4.4 4 1.2 5.8L10 14.6l-5.2 2.9L6 11.7l-4.4-4 5.9-.7z';
/** n lit stars out of three. */
export function stars(n, cls = '') {
  const el = h('span', { class: `stars ${cls}`, role: 'img', 'aria-label': `${n} 星` });
  for (let i = 0; i < 3; i++) {
    el.append(s('svg', { viewBox: '0 0 20 20', class: i < n ? 'star is-lit' : 'star', 'aria-hidden': 'true' }, s('path', { d: STAR })));
  }
  return el;
}

export const speciesName = (sp) => SPECIES[sp]?.name ?? PREDATORS[sp]?.name ?? String(sp ?? '');
export const yuan = (n) => `${Math.round(num(n)).toLocaleString('zh-CN')} 元`;
export const kgText = (kg) => (kg >= 100 ? kg.toFixed(0) : kg >= 0.1 ? kg.toFixed(1) : kg.toFixed(2));
const DAYS = ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九', '十'];
export const dayText = (d) => `第${DAYS[d] ?? ` ${d} `}天`;
export const key = (k) => h('kbd', { text: k });
/** Smooth approach, frame-rate independent. */
export const damp = (a, b, rate, dt) => b + (a - b) * Math.exp(-rate * dt);
