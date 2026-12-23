// Everything that is not the dive HUD or the cooking games. Each factory returns a UI layer.
import { h, stars, clamp, num, yuan, speciesName, dayText, key, setText } from './dom.js';
import { settingsPanel, creditsPanel } from './panels.js';
import { resetTutorial } from './tutorial.js';
import { logo } from './logotype.js';
import { GEAR, MISSIONS, BLACKOUT } from '../game/data.js';

const screen = (cls, ...kids) => h('section', { class: `screen ${cls}` }, ...kids);

// ---- title

export function titleScreen(ui) {
  const save = ui.game.save || {};
  const day = num(save.day, 1);
  const played = day > 1 || num(save.money) > 0 || Object.keys(save.best || {}).length > 0;
  const menu = h('nav', { class: 'menu' });
  if (save.done) menu.append(ui.button('自由潜水', () => ui.act('freeDive'), { go: true }));
  else if (played) menu.append(ui.button('继续', () => ui.act('start', true), { go: true, note: `${dayText(Math.min(day, MISSIONS.length))}，${MISSIONS[Math.min(day, MISSIONS.length) - 1].dish}` }));
  if (played) menu.append(ui.button('渔具店', () => ui.act('openShop'), { go: true }));
  menu.append(
    ui.button('新的开始', () => { resetTutorial(); ui.act('start', false); }, { go: true, confirm: played || save.done ? '再按一次，覆盖现在的存档' : null }),
    ui.button('设置', () => ui.openPanel(settingsPanel)),
    ui.button('致谢', () => ui.openPanel(creditsPanel)),
  );
  return { el: screen('title', h('div', { class: 'title-col' }, logo(), menu)) };
}

// ---- order: the chat, then the slip

const dots = () => h('span', { class: 'dots', 'aria-hidden': 'true' }, h('i'), h('i'), h('i'));

function slip(ui, m) {
  const list = h('ul', { class: 'slip-need' });
  for (const sp in m.need || {}) list.append(h('li', null, h('span', { text: speciesName(sp) }), h('b', { text: `× ${m.need[sp]}` })));
  const seen = new Map();
  for (const p of m.predators || []) seen.set(p, (seen.get(p) || 0) + 1);
  const threat = [...seen].map(([p, n]) => speciesName(p) + (n > 1 ? ` × ${n}` : '')).join('、');
  const go = ui.button('下水', () => ui.act('accept'), { cls: 'cta', go: true });
  const el = h('article', { class: 'slip', hidden: true },
    h('div', { class: 'slip-day', text: dayText(num(m.day, 1)) }),
    h('h2', { class: 'slip-dish', text: m.dish || '' }),
    list,
    h('dl', { class: 'slip-facts' },
      m.place && h('dt', { text: '地点' }), m.place && h('dd', { text: m.place }),
      h('dt', { text: '当心' }), h('dd', { class: threat ? 'is-threat' : '', text: threat || '今天风平浪静' }),
      m.pay > 0 && h('dt', { text: '报酬' }), m.pay > 0 && h('dd', { text: yuan(m.pay) })),
    m.hint && h('p', { class: 'slip-hint', text: m.hint }),
    go);
  return { el, go };
}

export function orderScreen(ui) {
  const m = ui.mission;
  const lines = m.order || [];
  const status = h('span', { class: 'chat-status' });
  const log = h('div', { class: 'chat-log', role: 'log' });
  const paper = slip(ui, m);
  const skip = h('div', { class: 'hint-line' }, key('空格'), '快进');
  const el = screen('order', h('div', { class: 'order-wrap' },
    h('div', { class: 'chat' }, h('header', { class: 'chat-head' }, h('b', { text: '老婆' }), status), log, skip),
    h('div', { class: 'slip-side' }, paper.el)));

  let i = 0;
  let typing = null;
  let wait = 0.9;
  let shown = false;
  const say = () => { // the line being waited for arrives
    const [who, text] = lines[i++];
    typing?.remove();
    typing = null;
    status.textContent = '';
    log.append(h('p', { class: `bubble ${who === 'me' ? 'is-me' : 'is-wife'}`, text }));
    ui.sound('move');
    wait = i < lines.length ? 0.55 : 0.9;
  };
  const type = () => {
    const [who, text] = lines[i];
    if (who === 'me') { wait = clamp(0.5 + text.length * 0.05, 0.6, 1.5); typing = h('i', { hidden: true }); return; }
    wait = clamp(0.5 + text.length * 0.06, 0.8, 1.9);
    typing = h('p', { class: 'bubble is-wife is-typing' }, dots());
    status.textContent = '正在输入…';
    log.append(typing);
  };
  const reveal = () => {
    shown = true;
    paper.el.hidden = false;
    skip.classList.add('is-off');
    ui.arm();
    if (ui.top?.el === el) ui.focus(paper.go);
    else layer.focused = paper.go;
  };
  const hurry = () => { if (!shown) { if (i < lines.length) say(); else reveal(); } };
  el.addEventListener('pointerdown', (e) => { if (!e.button) hurry(); });

  const layer = {
    el,
    update(dt) {
      if (shown) return;
      wait -= dt;
      if (wait > 0) return;
      if (i >= lines.length) reveal(); else if (typing) say(); else type();
    },
    key(e, down) {
      if (shown || (e.code !== 'Space' && e.code !== 'Enter' && e.code !== 'NumpadEnter')) return false;
      if (down && !e.repeat) hurry();
      return true;
    },
  };
  return layer;
}

// ---- result

/** Lines to print: the game's own if it sends them, else what the wallet says. */
function earnings(ui, m) {
  const r = { ...ui.game.result, ...ui.facts.result };
  const lines = Array.isArray(r.lines) ? r.lines.map((l) => (Array.isArray(l) ? l : [l.label ?? l.text ?? l.name, l.amount ?? l.value ?? l.money])) : [];
  const money = ui.game.save?.money;
  const gained = ui.facts.moneyBefore != null && money != null ? money - ui.facts.moneyBefore : 0;
  const total = num(r.total ?? r.earned ?? r.money, lines.length ? lines.reduce((a, l) => a + num(l[1]), 0) : gained > 0 ? gained : num(m.pay));
  if (!lines.length && total > 0) {
    const pay = Math.min(total, num(m.pay));
    if (pay) lines.push(['老婆的报酬', pay]);
    if (total > pay) lines.push(['卖掉多余的鱼', total - pay]);
  }
  return { lines, total };
}

export function resultScreen(ui) {
  const m = ui.mission;
  const n = clamp(Math.round(num(ui.facts.result?.stars ?? ui.game.result?.stars ?? ui.game.save?.best?.[m.day], 1)), 1, 3);
  const react = m.react?.[n - 1] || m.react?.findLast?.((t) => t) || '';
  const { lines, total } = earnings(ui, m);
  const bill = h('dl', { class: 'bill' });
  for (const [label, amount] of lines) bill.append(h('dt', { text: label }), h('dd', { text: yuan(amount) }));
  if (lines.length > 1) bill.append(h('dt', { class: 'bill-sum', text: '合计' }), h('dd', { class: 'bill-sum', text: yuan(total) }));
  const el = screen('result', h('div', { class: 'col' },
    stars(n, 'is-big'),
    h('h2', { class: 'dish', text: m.dish || '' }),
    react && h('p', { class: 'bubble is-wife', text: react }),
    lines.length ? bill : null,
    h('nav', { class: 'menu' }, ui.button('收拾碗筷', () => ui.act('toShop'), { go: true }))));
  let t = 0;
  let rung = 0;
  return {
    el,
    update(dt) { // one tick per star, in step with the CSS stagger
      if (rung >= n) return;
      t += dt;
      if (t > 0.55 + rung * 0.28) { rung++; ui.sound(rung === 3 ? 'ok' : 'move'); }
    },
  };
}

// ---- shop

const gearValue = (g, l) => `${g.v[l]} ${g.unit}`;

export function shopScreen(ui) {
  const balance = h('b', { class: 'purse-sum' });
  const list = h('div', { class: 'shop-list' });
  const rows = [];
  const draw = () => {
    const save = ui.game.save || {};
    const money = num(save.money);
    balance.textContent = yuan(money);
    for (const r of rows) {
      const lvl = clamp(num(save.up?.[r.id]), 0, 3);
      const cost = r.g.cost[lvl];
      const poor = lvl < 3 && money < cost;
      r.pips.forEach((p, i) => p.classList.toggle('is-on', i < lvl));
      r.val.replaceChildren(gearValue(r.g, lvl), ...(lvl < 3 ? [h('i', { text: ' → ' }), h('b', { text: gearValue(r.g, lvl + 1) })] : []));
      r.price.textContent = lvl < 3 ? yuan(cost) : '到顶了';
      r.el.classList.toggle('is-poor', poor);
      r.el.classList.toggle('is-max', lvl >= 3);
      r.el.setAttribute('aria-disabled', String(poor || lvl >= 3));
      r.el.setAttribute('aria-label', `${r.g.name}，${lvl} 级，${r.price.textContent}${poor ? '，钱不够' : ''}`);
    }
  };
  for (const id in GEAR) {
    const g = GEAR[id];
    const pips = [0, 1, 2].map(() => h('i'));
    const val = h('span', { class: 'gear-val' });
    const price = h('span', { class: 'gear-price' });
    const el = h('button', { class: 'gear', type: 'button', 'data-nav': true },
      h('span', { class: 'gear-name', text: g.name }), h('span', { class: 'gear-desc', text: g.desc }), val, h('span', { class: 'pips' }, ...pips), price);
    const row = { id, g, el, pips, val, price };
    let until = 0;
    el.addEventListener('click', () => {
      const now = performance.now();
      if (now < ui.armAt || now < until) return;
      until = now + 200;
      const lvl = num(ui.game.save?.up?.[id]);
      if (lvl >= 3) return;
      if (num(ui.game.save?.money) < g.cost[lvl]) {
        price.textContent = `还差 ${yuan(g.cost[lvl] - num(ui.game.save?.money))}`;
        ui.sound('move');
        return;
      }
      ui.act('buy', id);
      ui.sound('ok');
      draw();
      el.classList.remove('is-bought');
      void el.offsetWidth; // restart the flash
      el.classList.add('is-bought');
    });
    el.addEventListener('focus', () => ui.game.gearShow?.pick(id));
    el.addEventListener('blur', draw);
    rows.push(row);
    list.append(el);
  }
  draw();
  const sleep = ui.button(ui.game.mission ? '睡觉，明天再说' : ui.game.save?.done ? '回到标题' : '出海', () => ui.act('nextDay'), { go: true });
  const capWhat = h('span'); // what stands on the table
  const capName = h('b');
  const cap = h('div', { class: 'shop-cap', 'aria-hidden': 'true' }, capWhat, capName);
  const el = screen('shop', h('div', { class: 'col' },
    h('header', { class: 'shop-head' }, h('h2', { class: 'head', text: '渔具店' }), h('span', { class: 'purse' }, '余额', balance)),
    list, sleep), cap);
  let seen = ui.game.save?.money;
  return { el, update() { const c = ui.game.gearShow?.caption; if (c) { setText(capWhat, c[0]); setText(capName, c[1]); } if (ui.game.save?.money !== seen) { seen = ui.game.save?.money; draw(); } } };
}

// ---- pause

const KEYS = [['W A S D', '游动'], ['空格 / C', '上浮 / 下潜'], ['Shift', '猛蹬；配 A / D 侧闪'], ['右键', '瞄准'], ['左键', '射击，按住收线'], ['R', '装填'], ['E', '抓取、上船'], ['Q', '挥刀、顶开鲨鱼'], ['F', '手电'], ['Tab', '看点菜单']];

export function pauseScreen(ui) {
  const resume = () => ui.act('resume');
  const keys = h('dl', { class: 'keys' });
  for (const [k, what] of KEYS) keys.append(h('dt', null, key(k)), h('dd', { text: what }));
  return {
    el: screen('pause', h('div', { class: 'col' }, h('h2', { class: 'head', text: '歇口气' }), h('nav', { class: 'menu' },
      ui.button('继续', resume, { go: true }),
      ui.button('设置', () => ui.openPanel(settingsPanel)),
      ui.button('回到标题', () => ui.act('toTitle'), { go: true, confirm: '再按一次，放弃今天的进度' }))), keys),
    esc: resume,
  };
}

// ---- sequences: nothing but the way out

export function cineScreen() { return { el: screen('cine', h('div', { class: 'hint-line' }, key('空格'), '跳过')) }; }

// ---- blackout

export function blackoutScreen(ui) {
  const why = /air|o2|drown|氧|气/i.test(String(ui.facts.why ?? 'air')) ? 'air' : 'hurt';
  const pool = BLACKOUT[why];
  const line = pool[Math.floor(Math.random() * pool.length)];
  const cut = line.indexOf('：');
  return {
    el: screen('blackout', h('div', { class: 'blackout-col' },
      h('p', { class: 'who', text: cut > 0 ? line.slice(0, cut) : '老婆' }),
      h('p', { class: 'said', text: line.slice(cut + 1) }),
      h('p', { class: 'lost', text: '鱼护里的鱼没了，已经送上船的还在。' }),
      h('nav', { class: 'menu' },
        ui.button('再来一次', () => ui.act('retry'), { go: true }),
        ui.button('回到标题', () => ui.act('toTitle'), { go: true })))),
  };
}

// ---- ending

const LAST_WORDS = [['wife', '锅装不下。'], ['me', '我知道。'], ['wife', '切成小块，冻起来，能吃到明年。'], ['me', '你不是说不吃冻过的鱼吗？'], ['wife', '那明天吃什么？'], ['me', '……你说。'], ['wife', '老公，我想吃鱼了。']];

export function endingScreen(ui) {
  const talk = h('div', { class: 'end-talk' });
  const best = ui.game.save?.best || {};
  const dinners = h('ol', { class: 'end-dinners' });
  for (const m of MISSIONS) dinners.append(h('li', null, h('span', { text: dayText(m.day) }), h('b', { text: m.dish }), stars(clamp(num(best[m.day]), 0, 3))));
  const roll = h('div', { class: 'end-roll', hidden: true },
    logo(), dinners,
    h('p', { class: 'end-thanks', text: '谢谢你陪他们吃完这六顿饭。' }),
    h('nav', { class: 'menu' },
      ui.button('自由潜水', () => ui.act('freeDive'), { go: true }),
      ui.button('致谢', () => ui.openPanel(creditsPanel)),
      ui.button('回到标题', () => ui.act('toTitle'), { go: true })));
  const el = screen('ending', talk, roll);
  let i = 0;
  let wait = 3.6; // first the picture
  const next = () => {
    if (i < LAST_WORDS.length) {
      const [who, text] = LAST_WORDS[i++];
      talk.replaceChildren(h('p', { class: who === 'me' ? 'is-me' : 'is-wife' }, h('i', { text: who === 'me' ? '我' : '老婆' }), text)); // one line at a time, like a film
      wait = i === LAST_WORDS.length ? 4.2 : 1.9 + text.length * 0.11;
    } else if (roll.hidden) {
      talk.classList.add('is-off');
      el.classList.add('is-roll');
      roll.hidden = false;
      ui.arm();
      if (ui.top?.el === el) ui.focus(roll.querySelector('[data-nav]'));
    }
  };
  el.addEventListener('pointerdown', (e) => { if (!e.button && roll.hidden) next(); });
  return {
    el,
    update(dt) { if (roll.hidden && (wait -= dt) <= 0) next(); },
    key(e, down) {
      if (!roll.hidden || (e.code !== 'Space' && e.code !== 'Enter' && e.code !== 'NumpadEnter')) return false;
      if (down && !e.repeat) next();
      return true;
    },
  };
}
