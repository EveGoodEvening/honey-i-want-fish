// The name of the game as drawn shapes (scripts/logo.mjs): no font to download, the same brush everywhere.
import { h, s } from './dom.js';
import { LOGO } from './logo.js';

export const logo = () => h('h1', { class: 'game-title', 'aria-label': '老公，我想吃鱼了' }, s('svg', { viewBox: LOGO.box.join(' '), 'aria-hidden': 'true' }, s('path', { class: 'ink', d: LOGO.ink }), s('path', { class: 'fish', d: LOGO.fish })));
