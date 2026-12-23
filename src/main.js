import { Game } from './core/Game.js';
import { UI, bootScreen } from './ui/UI.js';

const q = new URLSearchParams(location.search), root = document.getElementById('app'), ui = document.getElementById('ui-root');
const boot = bootScreen(ui);
try {
  const game = (window.__game = new Game(root, q));
  await game.load((p, t) => boot.progress(p, t));
  const audio = await Object.values(import.meta.glob('./audio/Audio.js'))[0]?.().catch((e) => { console.warn('音频不可用', e); return null; });
  if (audio) { game.audio = new audio.Audio(game); const go = () => game.audio.unlock(); addEventListener('pointerdown', go); addEventListener('keydown', go); }
  game.ui = new UI(game, ui); game.setState('title'); boot.done(); game.start(); window.__ready = true;
} catch (e) { console.error(e); boot.fail(String(e?.message ?? '').startsWith('需要') || String(e?.message ?? '').startsWith('素材') ? e.message : undefined); }
