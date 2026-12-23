// Keyboard + mouse. Pressed edges are consumed once per simulated frame.
const MAP = { KeyW: 'f', KeyS: 'b', KeyA: 'l', KeyD: 'r', ArrowUp: 'f', ArrowDown: 'b', ArrowLeft: 'l', ArrowRight: 'r', Space: 'up', KeyC: 'down', ShiftLeft: 'kick', ShiftRight: 'kick', KeyR: 'reload', KeyE: 'use', KeyQ: 'knife', KeyF: 'torch' };
export class Input {
  constructor(game, el) {
    this.game = game; this.el = el; this.held = {}; this.edge = {}; this.dx = this.dy = 0; this.locked = false;
    const live = () => game.state === 'dive' || game.state === 'cine';
    addEventListener('keydown', (e) => { if (e.ctrlKey || e.metaKey || e.altKey) return; if (e.code === 'Escape' && !e.repeat && live()) { if (game.state === 'cine') game.dir.skip(); else game.pause(); return; } const a = MAP[e.code]; if (!a || !live()) return; e.preventDefault(); if (!this.locked && !e.repeat) this.lock(); if (!e.repeat && !this.held[a]) this.edge[a] = true; this.held[a] = true; });
    addEventListener('keyup', (e) => { const a = MAP[e.code]; if (a) this.held[a] = false; });
    addEventListener('mousedown', (e) => { if (!live()) return; if (!this.locked && !game.freeMouse) { this.lock(true); if (game.state !== 'cine') return; } const a = e.button === 0 ? 'fire' : e.button === 2 ? 'aim' : null; if (a) { this.edge[a] = !this.held[a]; this.held[a] = true; } });
    addEventListener('mouseup', (e) => { const a = e.button === 0 ? 'fire' : e.button === 2 ? 'aim' : null; if (a) this.held[a] = false; });
    addEventListener('mousemove', (e) => { if (!live() || !(this.locked || game.freeMouse)) return; if (Math.abs(e.movementX) > 400 || Math.abs(e.movementY) > 400) return; this.dx += e.movementX; this.dy += e.movementY; });
    addEventListener('contextmenu', (e) => e.preventDefault()); addEventListener('blur', () => { this.clear(); if (live()) game.pause(); });
    document.addEventListener('pointerlockchange', () => { const on = document.pointerLockElement === el; const was = this.locked; this.locked = on; if (on) this.refused = 0; else this.lostAt = performance.now(); if (was && !on && live()) { if (game.state === 'cine') game.dir.skip(); else game.pause(); } }); // the browser swallows Esc and lets go of the mouse instead
    document.addEventListener('visibilitychange', () => { if (document.hidden && live()) game.pause(); });
  }
  /** Chrome refuses for ~1.3 s after Esc; the game waits for the next click. Where capture never works, plain mouse movement steers. */
  lock(click) { if (this.game.freeMouse || this.game.lost) return; const no = () => { if (click && performance.now() - (this.lostAt ?? -1e9) > 1600 && (this.refused = (this.refused ?? 0) + 1) >= 3) this.game.freeMouse = true; }; try { this.el.requestPointerLock()?.catch?.(no); } catch { no(); } }
  unlock() { if (document.pointerLockElement) document.exitPointerLock(); }
  hit(a) { const v = this.edge[a]; this.edge[a] = false; return !!v; }
  clear() { this.held = {}; this.edge = {}; this.dx = this.dy = 0; }
  endFrame() { this.edge = {}; this.dx = this.dy = 0; }
}
