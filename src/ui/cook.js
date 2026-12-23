// Three one-button timing games acted out in the galley (src/game/CookScene.js): pour to the line, press in the band, close the ring.
// update(dt) moves things, press()/release() judge them, each game reports exactly one score. The overlay only draws the line, the gauge
// and the ring, hung on the 3D bowl, wok or plate through cook.mark(); the level, flame and food themselves are the scene's business.
import { h, s, clamp01, key, setOn } from './dom.js';

// per dish: names of the three beats, what to do, and what a bad result is called
const ACTS = {
  1: [['调汁', '倒蒸鱼豉油，到线就松开', '太咸了'], ['蒸', '汽足的时候按下，蒸到第三次开盖', '蒸老了'], ['撒葱', '两个圈重合时放下葱丝', '撒偏了']],
  2: [['调汁', '倒料酒和酱油，到线就松开', '太咸了'], ['收汁', '火候到橙色时按下，淋一勺汁', '糊了'], ['撒葱', '两个圈重合时放下葱丝', '撒偏了']],
  3: [['蒜油', '倒蒜油，到线就松开', '太油了'], ['浇油', '油温到橙色时按下，浇一勺', '蒜糊了'], ['撒葱花', '两个圈重合时撒下去', '撒偏了']],
  4: [['去腥', '倒料酒，到线就松开', '酒味太冲'], ['颠锅', '火苗到橙色时按下，颠一下', '炒老了'], ['出锅', '两个圈重合时倒进盘里', '撒了一半']],
  5: [['酱油', '倒酱油，到线就松开', '太咸了'], ['下刀', '刀走到橙色时按下，切一片', '切歪了'], ['摆船', '两个圈重合时放下大腹', '摆歪了']],
  6: [['酱油', '倒一整桶，到线就松开', '太咸了'], ['煎', '火候到橙色时按下，翻它', '糊了'], ['上桌', '两个圈重合时放绳子', '桌子歪了']],
};
const words = (bad) => (v) => (v >= 0.85 ? '完美' : v >= 0.45 ? '不错' : bad);
const tier = (v) => (v >= 0.85 ? 'is-great' : v >= 0.45 ? 'is-good' : 'is-bad');
/** 1 inside `ok`, falling to 0 at `ok + soft`. */
const near = (err, ok, soft) => clamp01(1 - (Math.abs(err) - ok) / soft);

const pt = { x: 0, y: 0 };
/** Path through n + 1 scene points of beat i. */
function trace(cook, i, a, b, n, r) {
  let d = '';
  for (let k = 0; k <= n; k++) { cook.mark(i, a + (b - a) * k / n, pt, r); d += `${k ? 'L' : 'M'}${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`; }
  return d;
}

// 1. Hold to pour, let go at the line.
function marinate(finish, cook, play) {
  const target = 0.62 + Math.random() * 0.2;
  const line = s('path', { class: 'mark' });
  const tabs = s('path', { class: 'mark-tab' });
  const el = s('g', null, line, tabs);
  let level = 0;
  let held = false;
  play.target = target;
  const judge = () => { held = play.held = false; finish(near(level - target, 0.025, 0.2)); };
  return {
    el, ask: '按住',
    press() { held = play.held = true; },
    release() { if (!held) return; if (level < 0.12) this.cancel(); else judge(); }, // an accidental tap is not a pour
    cancel() { held = play.held = false; },
    update(dt, live) {
      if (held && live) {
        level += dt * (0.3 + level * 0.45);
        if (level >= 1) { level = 1; judge(); }
      }
      play.level = level;
      line.setAttribute('d', trace(cook, 0, 0.12, Math.PI - 0.12, 24));
      cook.mark(0, 0, pt); const { x, y } = pt; cook.mark(0, Math.PI, pt); const u = (x - pt.x) * 0.085;
      tabs.setAttribute('d', `M${x + u} ${y}l${u * 1.6} ${-u * 0.8}v${u * 1.6}zM${pt.x - u} ${pt.y}l${-u * 1.6} ${-u * 0.8}v${u * 1.6}z`);
    },
  };
}

// 2. Three presses while the pointer crosses the band.
function heat(finish, cook, play, ui) {
  const HALF = [0.085, 0.07, 0.056];
  const back = s('path', { class: 'dial-back' });
  const band = s('path', { class: 'band' });
  const needle = s('path', { class: 'needle' });
  const dots = [0, 1, 2].map(() => s('circle', { class: 'tick', r: 5 }));
  const el = s('g', null, back, band, needle, ...dots);
  let n = 0;
  let sum = 0;
  let phase = Math.random();
  let centre = 0.6;
  let v = 0;
  const place = () => { centre = [0.58, 0.74, 0.42][n] + (Math.random() - 0.5) * 0.12; play.c = centre; play.half = HALF[n]; };
  place();
  return {
    el, ask: '按三次',
    press() {
      if (n > 2) return;
      const sc = near(v - centre, HALF[n], HALF[n] * 2);
      sum += sc;
      dots[n].classList.add(tier(sc));
      cook.hit(1, n, sc);
      n++;
      play.n = n;
      if (n > 2) finish(sum / 3); else { place(); ui.sound(sc >= 0.45 ? 'ok' : 'move'); }
    },
    update(dt, live) {
      if (live && n < 3) phase += dt * (0.42 + n * 0.1);
      v = 0.5 - 0.5 * Math.cos(phase * Math.PI * 2);
      play.v = v;
      back.setAttribute('d', trace(cook, 1, 0, 1, 28));
      band.setAttribute('d', trace(cook, 1, centre - HALF[n > 2 ? 2 : n], centre + HALF[n > 2 ? 2 : n], 8));
      cook.mark(1, clamp01(v - 0.01), pt); const { x, y } = pt; cook.mark(1, clamp01(v + 0.01), pt); const l = Math.hypot(pt.x - x, pt.y - y) || 1, k = Math.min(ui.game.h / 720, ui.game.w / 800) * 17, dx = (y - pt.y) / l * k, dy = (pt.x - x) / l * k; cook.mark(1, v, pt);
      needle.setAttribute('d', `M${pt.x + dx} ${pt.y + dy}L${pt.x - dx} ${pt.y - dy}`);
      cook.mark(1, 0.5, pt); dots.forEach((c, i) => { c.setAttribute('cx', pt.x + (i - 1) * k * 1.3); c.setAttribute('cy', pt.y + k * 1.9); c.setAttribute('r', k * 0.3); });
    },
  };
}

// 3. One shrinking ring, one press.
function plate(finish, cook, play) {
  const MARK = 70;
  const goal = s('path', { class: 'ring-mark' });
  const ring = s('path', { class: 'ring' });
  const el = s('g', null, goal, ring);
  let r = 190;
  let speed = 78;
  let laps = 0;
  let over = false;
  const end = (score) => { over = true; setOn(el, 'is-set', true); cook.hit(2, 0, score); finish(score); };
  return {
    el, ask: '按一次',
    press() { if (!over) end(near(r - MARK, 3.5, 34)); },
    update(dt, live) {
      if (live && !over) {
        r -= dt * speed;
        if (r < 30) { // let it go by once; the second time counts
          if (laps++) { r = 30; end(0); } else { r = 190; speed = 96; }
        }
      }
      play.r = r;
      goal.setAttribute('d', trace(cook, 2, 0, Math.PI * 2, 56, MARK));
      ring.setAttribute('d', trace(cook, 2, 0, Math.PI * 2, 56, r));
    },
  };
}

const GAMES = [marinate, heat, plate];
/** Stands in when the galley could not be built: the games still run, only their drawing collapses. */
const NONE = { play: {}, cue() {}, hit() {}, mark(i, v, out, r = 70) { const w = innerWidth, k = innerHeight / 720; if (i === 1) { out.x = w / 2 + (v - 0.5) * 420 * k; out.y = innerHeight * 0.72; } else { out.x = w / 2 + Math.cos(v) * r * 1.6 * k; out.y = innerHeight * 0.55 + Math.sin(v) * r * k; } return out; } };

export function cookScreen(ui) {
  const cook = ui.game.cook?.ready && ui.game.cook.mark ? ui.game.cook : NONE;
  const play = cook.play;
  const acts = ACTS[ui.mission.day] ?? ACTS[1];
  const steps = acts.map(([name]) => h('li', null, h('b', { text: name }), h('span')));
  const stage = s('svg', { class: 'cook-stage', 'aria-hidden': 'true' });
  const word = h('div', { class: 'cook-word', role: 'status' });
  const ask = h('div', { class: 'cook-ask' });
  const el = h('section', { class: 'screen cook' },
    h('header', { class: 'cook-head' }, h('h2', { class: 'dish', text: ui.mission.dish || '' }), h('ol', { class: 'cook-steps' }, ...steps)),
    stage, word, ask);

  let i = -1;
  let game = null;
  let phase = 'in'; // in -> play -> judged -> (next) … -> done
  let t = 0;
  let holding = false; // the current game has been told about this press
  let down = false; // the key or button is physically down

  const begin = () => {
    i++;
    phase = 'in';
    t = 0;
    holding = false;
    const mine = i;
    const say = words(acts[i][2]);
    play.held = false;
    play.on = false;
    cook.cue(i);
    game = GAMES[i]((score) => { // each beat counts once, whatever arrives later
      if (mine !== i || phase !== 'play') return;
      phase = 'judged';
      t = 0;
      score = Number.isFinite(score) ? clamp01(score) : 0;
      play.done = true;
      play.on = false;
      play.t = 0;
      if (mine === 0) cook.hit(0, 0, score);
      const w = say(score);
      word.className = `cook-word is-on ${tier(score)}`;
      word.textContent = w;
      steps[mine].lastChild.textContent = w;
      steps[mine].classList.add(tier(score));
      ask.classList.add('is-off');
      stage.classList.add('is-off');
      ui.sound(score >= 0.45 ? 'ok' : 'move');
      ui.act('cookBeat', score);
    }, cook, play, ui);
    steps.forEach((x, n) => x.classList.toggle('is-now', n === i));
    word.className = 'cook-word';
    stage.replaceChildren(game.el);
    stage.setAttribute('class', `cook-stage is-${i}`);
    ask.className = 'cook-ask';
    ask.replaceChildren(h('span', { text: game.ask }), key('空格'), h('span', { text: acts[i][1] }));
  };
  begin();

  const press = () => {
    down = true;
    if (phase !== 'play' || holding || ui.state !== 'cook') return;
    holding = true;
    game.press();
  };
  const release = () => {
    down = false;
    if (!holding) return;
    holding = false;
    if (phase === 'play') game.release?.();
  };
  const cancel = () => { down = holding = false; if (phase === 'play') game.cancel?.(); };
  el.addEventListener('pointerdown', (e) => {
    if (e.button) return;
    try { el.setPointerCapture?.(e.pointerId); } catch { /* pointer already gone */ }
    press();
  });
  el.addEventListener('pointerup', (e) => { if (!e.button) release(); });
  el.addEventListener('pointercancel', cancel);
  window.addEventListener('blur', cancel);

  return {
    el,
    update(dt) {
      t += dt;
      if (phase === 'done') return;
      game.update(dt, phase === 'play');
      if (phase === 'in' && t > 0.8) {
        phase = 'play';
        play.on = true;
        if (down && game.release) press(); // held a moment early: start pouring now
      }
      else if (phase === 'judged' && t > 1.25) {
        if (i < GAMES.length - 1) begin();
        else { phase = 'done'; ui.act('cookDone'); }
      }
    },
    key(e, isDown) {
      if (e.code !== 'Space' && e.code !== 'Enter' && e.code !== 'NumpadEnter') return false;
      if (!isDown) release(); else if (!e.repeat) press();
      return true;
    },
    destroy() { phase = 'done'; play.held = false; window.removeEventListener('blur', cancel); },
  };
}
