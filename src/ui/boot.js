import './ui.css';
import { h, clamp01, setText } from './dom.js';
import { logo } from './logotype.js';

/**
 * Loading screen. The title sits exactly where the title screen puts it, so done() dissolves one into the other.
 * bootScreen(root) -> { progress(0..1, text), done(), fail(text), el }
 */
export function bootScreen(root) {
  document.getElementById('boot-splash')?.remove();
  const bar = h('i');
  const line = h('div', { class: 'boot-line', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-label': '载入' }, bar);
  const label = h('div', { class: 'boot-text', role: 'status', text: '正在解缆' });
  const el = h('div', { class: 'ui boot' }, h('div', { class: 'boot-col' }, logo(), line, label));
  root.append(el);
  let best = 0;
  let over = false;
  return {
    el,
    progress(p, text) {
      if (over) return;
      best = Math.max(best, clamp01(p)); // never runs backwards
      bar.style.transform = `scaleX(${best.toFixed(3)})`;
      line.setAttribute('aria-valuenow', String(Math.round(best * 100)));
      if (text) setText(label, text);
    },
    fail(text) {
      over = true;
      el.classList.add('is-failed');
      setText(label, text || '载入失败，请刷新页面再试');
    },
    done() {
      if (over) return;
      over = true;
      bar.style.transform = 'scaleX(1)';
      el.classList.add('is-gone');
      setTimeout(() => el.remove(), 1300);
    },
  };
}
