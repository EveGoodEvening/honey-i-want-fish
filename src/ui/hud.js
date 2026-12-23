// The dive HUD: a wrist computer, a compass, a reticle, and whatever the moment needs. Runs every frame:
// values are cached on the nodes (see dom.js) and nothing is allocated unless something changed.
import { h, s, arcPath, clamp, clamp01, num, damp, setText, setOn, setAlpha, setArc, stars, speciesName, kgText, key } from './dom.js';
import { Tutorial } from './tutorial.js';
import { GEAR, QUALITY, airRate } from '../game/data.js';

const DEG = 180 / Math.PI;
const COMPASS = ['北', '东北', '东', '东南', '南', '西南', '西', '西北'];
const VIEW = 120; // degrees of compass visible
const STRIP = 540; // degrees drawn: -90 … 450, so any heading has neighbours on both sides
const T0 = 125; // tension arc, open at the bottom where the cue text sits
const T1 = 415;
const SAFE = [0.15, 0.7];
const RED = 0.82;
const FLASH_ETA = 0.7;
const THREAT_RANGE = 30;
const THREATS = 4;
const TOASTS = 3;

export class Hud {
  constructor(ui) {
    this.ui = ui;
    this.game = ui.game;
    this.tut = new Tutorial(ui.game);
    this._build();
    this.toasts = [];
    this.inbox = [];
    this.bubbles = [];
    this.active = false;
    this.still = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    this._reset();
    this._size();
    window.addEventListener('resize', () => this._size());
    this._events();
  }

  _size() {
    this.w = window.innerWidth || 1280;
    this.hgt = window.innerHeight || 720;
  }

  _build() {
    // ---- wrist computer
    const dial = s('svg', { viewBox: '0 0 140 140', 'aria-hidden': 'true' },
      s('circle', { class: 'dial-face', cx: 70, cy: 70, r: 66 }),
      s('path', { class: 'dial-rail', d: arcPath(70, 70, 58, 135, 405) }),
      (this.airArc = s('path', { class: 'dial-air', d: arcPath(70, 70, 58, 135, 405), pathLength: 100 })));
    this.depth = h('span', { class: 'depth', text: '0.0' });
    this.time = h('b', { class: 'air-time', text: '0:00' });
    this.bagText = h('b', { text: '0' });
    this.bagCap = h('span', { text: '' });
    this.bagRow = h('div', { class: 'wrist-row' }, h('span', { class: 'lab', text: '鱼护' }), this.bagText, this.bagCap);
    this.hpText = h('b', { text: '' });
    this.hpBar = h('i');
    this.hpRow = h('div', { class: 'wrist-row is-hp' }, h('span', { class: 'lab', text: '体力' }), h('span', { class: 'hp-rail' }, this.hpBar), this.hpText);
    this.wrist = h('div', { class: 'wrist' },
      h('div', { class: 'dial' }, dial, h('div', { class: 'dial-in' }, this.depth, h('span', { class: 'unit', text: '米' }))),
      h('div', { class: 'wrist-rows' }, this.hpRow, h('div', { class: 'wrist-row is-air' }, h('span', { class: 'lab', text: '空气' }), this.time), this.bagRow));

    // ---- compass
    this.strip = h('div', { class: 'strip' });
    for (let d = -90; d <= 450; d += 15) {
      const major = d % 45 === 0;
      const t = h('span', { class: major ? 'is-major' : '', style: `left:${(((d + 90) / STRIP) * 100).toFixed(3)}%` }, major && COMPASS[(((d % 360) + 360) % 360) / 45]);
      this.strip.append(t);
    }
    this.boatDist = h('span', { class: 'boat-dist' });
    this.boat = h('div', { class: 'boat' }, h('div', { class: 'boat-in' },
      s('svg', { viewBox: '0 0 24 16', 'aria-hidden': 'true' }, s('path', { d: 'M2 9h20l-3 6H5zM11 1.5V8H6z M12.4 2.5V8H18z' })), this.boatDist));
    this.compass = h('div', { class: 'compass' }, h('div', { class: 'strip-mask' }, this.strip), h('div', { class: 'needle-c' }), this.boat);

    // ---- order
    this.orderList = h('ul');
    this.orderMore = h('div', { class: 'order-more' });
    this.orderEl = h('aside', { class: 'order-hud' }, this.orderList, this.orderMore);

    // ---- reticle, reload, tension
    const at = (v) => T0 + v * (T1 - T0);
    this.safe = s('path', { class: 'zone-safe', d: arcPath(0, 0, 66, at(SAFE[0]), at(SAFE[1])) });
    this.tenArc = s('path', { class: 'ten-val', d: arcPath(0, 0, 60, T0, T1), pathLength: 100 });
    this.tenTick = s('path', { class: 'ten-tick', d: 'M54 0H70' });
    this.tension = s('g', { class: 'tension' },
      s('path', { class: 'ten-rail', d: arcPath(0, 0, 60, T0, T1) }), this.safe,
      s('path', { class: 'zone-red', d: arcPath(0, 0, 66, at(RED), at(1)) }), this.tenArc, this.tenTick);
    this.reload = s('path', { class: 'reload', d: arcPath(0, 0, 18, -90, 269.9), pathLength: 100 });
    this.aim = s('g', { class: 'aim' }, s('path', { class: 'under', d: 'M-22 0h-10M22 0h10M0 22v10' }), s('path', { d: 'M-22 0h-10M22 0h10M0 22v10' }));
    this.dot = s('g', { class: 'dot' }, s('circle', { class: 'under', r: 2.6 }), s('circle', { r: 1.4 }));
    this.reticle = s('svg', { class: 'reticle', viewBox: '-100 -100 200 200', 'aria-hidden': 'true' }, this.aim, this.dot, this.reload, this.tension);
    this.cue = h('b');
    this.cueDist = h('span');
    this.fight = h('div', { class: 'fight' }, this.cue, this.cueDist);

    this.promptKey = h('kbd');
    this.promptText = h('span');
    this.prompt = h('div', { class: 'prompt' }, this.promptKey, this.promptText);

    // ---- danger
    this.chargeRing = s('circle', { r: 60 });
    this.charge = h('div', { class: 'charge' }, s('svg', { viewBox: '-200 -200 400 400', 'aria-hidden': 'true' }, s('circle', { class: 'charge-mark', r: 60 }), this.chargeRing),
      h('div', { class: 'charge-text' }, key('Q'), h('span', { text: '顶开' })));
    this.threats = [];
    for (let i = 0; i < THREATS; i++) {
      this.threats.push(h('div', { class: 'threat' }, s('svg', { viewBox: '0 0 240 40', 'aria-hidden': 'true' }, s('path', { d: 'M0 38Q120 -22 240 38Q120 2 0 38Z' }))));
    }
    this.bossName = h('span');
    this.bossBar = h('i');
    this.boss = h('div', { class: 'boss' }, this.bossName, h('div', { class: 'boss-rail' }, this.bossBar));
    this.vigAir = h('div', { class: 'vig vig-air' });
    this.vigHurt = h('div', { class: 'vig vig-hurt' });
    this.flash = h('div', { class: 'vig vig-flash' });

    this.toastBox = h('div', { class: 'toasts', role: 'status' });
    this.chat = h('div', { class: 'hud-chat', role: 'log' });

    this.el = h('section', { class: 'screen hud' },
      this.vigAir, this.vigHurt, this.flash, ...this.threats,
      this.reticle, this.fight, this.charge, this.prompt, this.tut.el,
      h('div', { class: 'hud-safe' }, this.compass, this.wrist, this.orderEl, this.chat, this.toastBox, this.boss));
  }

  _reset() {
    this.hurt = 0;
    this.eta = -1;
    this.runCue = 0;
    this.reeling = true;
    this.secs = -1;
    this.t = 0;
    this.aimK = 0;
    this.rangeK = 0;
    this.fightK = 0;
    this.bagPulse = 0;
    this.complete = false;
    this.moreUntil = 0;
    setOn(this.orderEl, 'is-open', false);
  }

  _events() {
    const on = (name, fn) => this.game.events?.on(name, (d) => { if (this.active) fn(d || {}); });
    on('hurt', (d) => { this.hurt = Math.min(1, this.hurt + 0.35 + num(d.amount, 10) / 45); });
    const calm = () => { this.eta = -1; };
    on('shark:hit', calm);
    on('shark:flee', calm);
    on('deflect', () => { calm(); this.toast('顶开了'); });
    on('fight:run', () => { this.runCue = 1.1; });
    on('fight:end', () => { this.runCue = 0; });
    on('line:snap', () => this.toast('线断了', 'is-bad'));
    on('stolen', (d) => this.toast(`${d.sp ? speciesName(d.sp) : '鱼'}被抢走了`, 'is-bad'));
    on('bag:full', () => { this.bagPulse = 1.2; this.toast('鱼护满了，先送回船上'); });
    on('deposit', (d) => { if (num(d.count) > 0) this.toast(`${d.count} 条已经送上船`); });
    on('o2:low', () => this.toast('空气不多了，该往回游了'));
    on('o2:critical', () => this.toast('没气了，马上上浮', 'is-bad'));
    on('o2:refill', () => this.toast('气瓶换好了'));
    on('toast', (d) => { if (d.text) this.toast(d.text); });
    on('catch', (d) => this._caught(d));
    // Messages may arrive just before the dive begins, so these are queued in any state.
    this.game.events?.on('msg', (d) => {
      if (!d?.text) return;
      if (d.from === 'sys') { if (this.active) this.toast(d.text); return; }
      this.inbox.push(d);
      if (this.inbox.length > 6) this.inbox.shift();
    });
  }

  enter() {
    this.active = true;
    this.el.inert = false;
    this.el.classList.remove('is-leaving', 'is-under');
    this._reset();
    this._order();
    this.tut.enter(this.game.freeDive ? null : this.ui.mission);
  }

  /** The dive is over. The node is kept for the next one. */
  leave() {
    this.active = false;
    this.tut.leave();
    this.inbox.length = 0;
    this.typing = null;
    this.toasts.length = this.bubbles.length = 0;
    this.toastBox.replaceChildren();
    this.chat.replaceChildren();
    this.el.remove();
  }

  // ---- order list

  _order() {
    const m = this.game.mission;
    this.orderFor = m;
    this.rows = [];
    const need = m?.need || {};
    for (const sp in need) {
      const count = h('b');
      const el = h('li', null, h('span', { text: speciesName(sp) }), count, s('svg', { viewBox: '0 0 16 16', 'aria-hidden': 'true' }, s('path', { d: 'M3 8.5l3.4 3.4L13 4.6' })));
      this.rows.push({ sp, need: need[sp], have: -1, el, count });
    }
    this.orderList.replaceChildren(...this.rows.map((r) => r.el));
    this.orderMore.replaceChildren(...(m ? [h('p', { class: 'more-dish', text: m.dish || '' }), m.place && h('p', { text: m.place }), m.hint && h('p', { text: m.hint })].filter(Boolean) : []));
    setOn(this.orderEl, 'is-off', !this.rows.length);
  }

  toggleOrder() {
    this.moreUntil = this.moreUntil > this.t ? 0 : this.t + 9;
  }

  _counts() {
    const { bag, hold } = this.game;
    const tow = this.game.tow?.item.sp;
    let all = this.rows.length > 0;
    for (let i = 0; i < this.rows.length; i++) {
      const r = this.rows[i];
      let n = 0;
      if (bag) for (let k = 0; k < bag.length; k++) if (bag[k].sp === r.sp) n++;
      if (hold) for (let k = 0; k < hold.length; k++) if (hold[k].sp === r.sp) n++;
      if (tow === r.sp) n++;
      if (n < r.need) all = false;
      if (n === r.have) continue;
      if (r.have >= 0 && n > r.have) { r.el.classList.remove('is-new'); void r.el.offsetWidth; r.el.classList.add('is-new'); }
      r.have = n;
      r.count.textContent = `${Math.min(n, r.need)}/${r.need}`;
      setOn(r.el, 'is-done', n >= r.need);
    }
    if (all && !this.complete && !this.tut.on) this.toast('点的都齐了，回船吧');
    this.complete = all;
  }

  // ---- toasts and messages

  toast(text, cls = '', node = null) {
    for (const t of this.toasts) if (t.text === text && t.life > 0.5) { t.life = 2.6; return; }
    const el = h('div', { class: `toast ${cls}` }, node || text);
    this.toastBox.append(el);
    this.toasts.push({ el, text, life: node ? 4 : 2.6 + text.length * 0.05 });
    if (this.toasts.length > TOASTS) this.toasts[0].life = Math.min(this.toasts[0].life, 0);
  }

  _caught(d) {
    const kg = num(d.kg ?? d.item?.kg);
    const q = clamp(Math.round(num(d.q ?? d.item?.q, 1)), 1, 3);
    const name = speciesName(d.sp ?? d.item?.sp);
    const node = h('span', { class: 'catch' }, h('b', { text: name }), h('span', { text: `${kgText(kg)} 公斤 · ${QUALITY[q]}` }), stars(q));
    this.toast(`${name}${kg}${this.t}`, 'is-catch', node);
  }

  _notes(dt) {
    for (let i = this.toasts.length - 1; i >= 0; i--) {
      const t = this.toasts[i];
      t.life -= dt;
      if (t.life <= 0) setOn(t.el, 'is-out', true);
      if (t.life <= -0.5) { t.el.remove(); this.toasts.splice(i, 1); }
    }
    for (let i = this.bubbles.length - 1; i >= 0; i--) {
      const b = this.bubbles[i];
      b.life -= dt;
      if (b.life <= 0) setOn(b.el, 'is-out', true);
      if (b.life <= -0.5) { b.el.remove(); this.bubbles.splice(i, 1); }
    }
    if (this.typing) {
      this.typing.wait -= dt;
      if (this.typing.wait > 0) return;
      const { el, text } = this.typing;
      el.classList.remove('is-typing');
      el.replaceChildren(text);
      this.bubbles.push({ el, life: 3.2 + text.length * 0.12 });
      if (this.bubbles.length > 3) this.bubbles[0].life = Math.min(this.bubbles[0].life, 0);
      this.typing = null;
      this.rest = 0.7;
    } else if (this.inbox.length && (this.rest = num(this.rest) - dt) <= 0) {
      const { from, text } = this.inbox.shift();
      const me = from === 'me';
      const el = h('p', { class: `bubble ${me ? 'is-me' : 'is-wife'} is-typing` }, h('span', { class: 'dots', 'aria-hidden': 'true' }, h('i'), h('i'), h('i')));
      this.chat.append(el);
      this.typing = { el, text: String(text), wait: me ? 0.5 : 0.9 };
    }
  }

  // ---- frame

  update(dt) {
    const g = this.game;
    const p = g.player;
    this.t += dt;
    if (g.mission !== this.orderFor) this._order();
    this._notes(dt);
    if (!p) return;
    this._counts();
    this._wrist(p, g, dt);
    this._compass(p, g);
    this._gun(p, g, dt);
    this._danger(p, g, dt);
    this.tut.update(dt, this.complete);
    setOn(this.orderEl, 'is-open', this.moreUntil > this.t);
  }

  _wrist(p, g, dt) {
    const up = g.save?.up;
    const depth = Math.max(0, num(p.depth, p.pos ? -p.pos.y : 0));
    const d10 = Math.round(depth * 10);
    if (d10 !== this._d10) { this._d10 = d10; this.depth.textContent = (d10 / 10).toFixed(1); }

    const max = num(p.o2Max, 1) || 1;
    const air = clamp01(num(p.o2, max) / max);
    this.air = air;
    setArc(this.airArc, air);
    setOn(this.wrist, 'is-low', air < 0.35);
    setOn(this.wrist, 'is-crit', air < 0.15);
    // Air in surface seconds, spent faster with depth.
    const tank = GEAR.tank.v[num(up?.tank)] ?? GEAR.tank.v[0];
    const left = (air * tank) / airRate(depth, num(up?.suit));
    this.secs = this.secs < 0 || Math.abs(left - this.secs) > 25 ? left : damp(this.secs, left, 2.5, dt);
    const sec = Math.max(0, Math.floor(this.secs));
    if (sec !== this._sec) { this._sec = sec; this.time.textContent = `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`; }

    let kg = 0;
    if (g.bag) for (let i = 0; i < g.bag.length; i++) kg += num(g.bag[i].kg);
    const k10 = Math.round(kg * 10);
    if (k10 !== this._k10) { this._k10 = k10; this.bagText.textContent = k10 ? (k10 / 10).toFixed(1) : '0'; }
    const cap = GEAR.bag.v[num(up?.bag)] ?? GEAR.bag.v[0];
    if (cap !== this._cap) { this._cap = cap; this.bagCap.textContent = `/ ${cap} 公斤`; }
    this.bagPulse = Math.max(0, this.bagPulse - dt);
    setOn(this.bagRow, 'is-full', this.bagPulse > 0 || kg >= cap * 0.98);

    const hpMax = num(p.hpMax, 100) || 100;
    const hp = clamp(num(p.hp, hpMax), 0, hpMax);
    this.hpFrac = hp / hpMax;
    setOn(this.hpRow, 'is-on', this.hpFrac < 0.995);
    setOn(this.hpRow, 'is-crit', this.hpFrac < 0.35);
    const hq = Math.ceil(hp);
    if (hq !== this._hq) { this._hq = hq; this.hpText.textContent = String(hq); this.hpBar.style.transform = `scaleX(${this.hpFrac.toFixed(3)})`; }
  }

  _compass(p, g) {
    // yaw as in three.js: 0 looks north (-z), positive turns left.
    const yaw = num(p.yaw);
    let head = (-yaw * DEG) % 360;
    if (head < 0) head += 360;
    const hq = Math.round(head * 5);
    if (hq !== this._head) {
      this._head = hq;
      this.strip.style.transform = `translate3d(${((0.5 * VIEW - (hq / 5 + 90)) / STRIP * 100).toFixed(3)}%,0,0)`;
    }
    if (!p.pos) return;
    const b = g.boat?.pos || g.boat?.position;
    const dx = num(b?.x) - p.pos.x;
    const dz = num(b?.z) - p.pos.z;
    const flat = Math.hypot(dx, dz);
    const sin = Math.sin(yaw);
    const cos = Math.cos(yaw);
    const rel = flat < 0.5 ? 0 : Math.atan2(dx * cos - dz * sin, -dx * sin - dz * cos) * DEG;
    const edge = VIEW / 2 - 3;
    const rq = Math.round(clamp(rel, -edge, edge) * 5);
    if (rq !== this._rel) { this._rel = rq; this.boat.style.transform = `translate3d(${((rq / 5 / VIEW) * 100).toFixed(2)}%,0,0)`; }
    setOn(this.boat, 'is-edge', Math.abs(rel) > edge);
    const m = Math.round(Math.hypot(flat, p.pos.y));
    if (m !== this._m) { this._m = m; this.boatDist.textContent = `${m} 米`; }
  }

  _gun(p, g, dt) {
    const gun = g.gun;
    const st = gun?.state;
    const fighting = st === 'hooked';
    this.aimK = damp(this.aimK, p.aiming && !fighting ? 1 : 0, 14, dt);
    const range = GEAR.gun.range[num(g.save?.up?.gun)] ?? GEAR.gun.range[0];
    const inRange = !!gun?.target && num(gun.dist, 0) <= range;
    this.rangeK = damp(this.rangeK, inRange ? 1 : 0, 10, dt);
    const aq = Math.round(this.aimK * 50);
    if (aq !== this._aq) { this._aq = aq; this.aim.style.transform = `scale(${(0.35 + aq / 50 * 0.65).toFixed(3)})`; }
    setAlpha(this.aim, this.aimK * (0.3 + 0.7 * this.rangeK));
    setAlpha(this.dot, fighting ? 0 : 0.55 + 0.45 * this.aimK * this.rangeK);

    setAlpha(this.reload, st === 'reloading' ? 1 : 0);
    if (st === 'reloading') setArc(this.reload, num(gun.reload));

    this.fightK = damp(this.fightK, fighting ? 1 : 0, fighting ? 12 : 7, dt);
    if (this.fightK < 0.01 && !fighting) this.fightK = 0;
    setAlpha(this.tension, this.fightK);
    setAlpha(this.fight, this.flashing ? 0 : this.fightK);
    this.runCue = Math.max(0, this.runCue - dt);
    if (fighting) {
      const ten = clamp01(num(gun.tension));
      setArc(this.tenArc, ten);
      const tq = Math.round(ten * 400);
      if (tq !== this._tq) { this._tq = tq; this.tenTick.style.transform = `rotate(${(T0 + (tq / 400) * (T1 - T0)).toFixed(1)}deg)`; }
      // Hysteresis, so the word does not flicker at the edge.
      if (ten > RED - 0.04 || (this.runCue > 0 && ten > SAFE[1] - 0.1)) this.reeling = false;
      else if (ten < SAFE[1] - 0.08 && this.runCue <= 0) this.reeling = true;
      setText(this.cue, this.reeling ? '收线' : '松手');
      setOn(this.fight, 'is-red', !this.reeling);
      setOn(this.tension, 'is-red', ten > RED - 0.04);
      const q = Math.round(num(gun.dist) * 2);
      if (q !== this._fd) { this._fd = q; this.cueDist.textContent = `${(q / 2).toFixed(1)} 米`; }
    }

    // What E does now; or a nudge to reload when nothing else is on offer.
    const pr = g.prompt;
    const nudge = !pr && st === 'empty' && !gun.show && !this.tut.shown;
    const show = !!(pr || (nudge && !fighting)) && !this.flashing;
    this.fight.style.visibility = fighting && pr ? 'hidden' : '';
    if (show) { setText(this.promptKey, pr ? String(pr.key ?? 'E') : 'R'); setText(this.promptText, pr ? String(pr.text ?? '') : '装填'); }
    setOn(this.prompt, 'is-on', show);
    setOn(this.promptKey, 'is-none', !!pr && !pr.key);
  }

  _danger(p, g, dt) {
    const yaw = num(p.yaw);
    const pitch = num(p.pitch);
    const sy = Math.sin(yaw);
    const cy = Math.cos(yaw);
    const sp = Math.sin(pitch);
    const cp = Math.cos(pitch);
    const tanV = Math.tan((num(g.settings?.fov, 75) * 0.5) / DEG);
    const tanH = (tanV * this.w) / this.hgt;
    const list = g.predators;
    let n = 0;
    let boss = null;
    if (list && p.pos) {
      for (let i = 0; i < list.length; i++) {
        const q = list[i];
        if (!q || !q.pos || (q.hp != null && q.hp <= 0)) continue;
        if (q.boss && q.state !== 'show' && (q.state !== 'patrol' || g.dir?.seen !== false)) boss = q;
        const dx = q.pos.x - p.pos.x;
        const dy = q.pos.y - p.pos.y;
        const dz = q.pos.z - p.pos.z;
        const dist = Math.hypot(dx, dy, dz);
        if (dist > THREAT_RANGE || n >= THREATS) continue;
        const right = dx * cy - dz * sy;
        const flat = -dx * sy - dz * cy;
        const fwd = flat * cp + dy * sp;
        const upw = dy * cp - flat * sp;
        if (fwd > 0 && Math.abs(right) < fwd * tanH * 0.95 && Math.abs(upw) < fwd * tanV * 0.95) continue; // on screen
        // Around the screen edge: ahead = top, behind = bottom.
        const a = Math.atan2(right, flat);
        const el = this.threats[n++];
        const aq = Math.round(a * 60);
        if (aq !== el._a || el._w !== this.w) {
          el._a = aq;
          el._w = this.w;
          const x = Math.sin(a) * Math.min(this.w * 0.44, this.hgt * 0.95);
          const y = -Math.cos(a) * this.hgt * 0.42;
          el.style.transform = `translate(-50%,-50%) translate3d(${x.toFixed(0)}px,${y.toFixed(0)}px,0) rotate(${(a * DEG).toFixed(0)}deg)`;
        }
        const hot = /charg|attack|ram|bite/i.test(q.state || '');
        setOn(el, 'is-hot', hot);
        setAlpha(el, hot ? 0.95 : 0.2 + 0.55 * (1 - dist / THREAT_RANGE));
      }
    }
    for (let i = n; i < THREATS; i++) setAlpha(this.threats[i], 0);

    if (boss) {
      setText(this.bossName, speciesName(boss.kind));
      const b = Math.round(clamp01(num(boss.hp, 1) / (num(boss.hpMax, 1) || 1)) * 500);
      if (b !== this._boss) { this._boss = b; this.bossBar.style.transform = `scaleX(${b / 500})`; }
    }
    setOn(this.boss, 'is-on', !!boss);

    // The charge: a ring closes on the reticle; when it meets the mark, press Q.
    this.eta = -1; const near = g.predators; if (near) for (let k = 0; k < near.length; k++) if (near[k].state === 'charge') this.eta = num(near[k].eta, 1); // live, from the jaws
    this.flashing = this.eta > -0.15 && this.eta < FLASH_ETA;
    setOn(this.charge, 'is-on', this.flashing);
    if (this.flashing) this.chargeRing.setAttribute('r', (60 + (Math.max(0, this.eta) / FLASH_ETA) * 120).toFixed(0));
    setAlpha(this.flash, this.flashing && !this.still?.matches ? clamp01((this.eta - FLASH_ETA + 0.18) / 0.18) * 0.55 : 0);

    // Vignettes breathe on the game clock, so a pause holds them still.
    this.hurt = Math.max(0, this.hurt - dt * (0.5 + this.hurt * 0.8));
    const weak = clamp01((0.4 - num(this.hpFrac, 1)) / 0.4);
    setAlpha(this.vigHurt, Math.max(this.hurt, weak * 0.5));
    const low = clamp01((0.22 - num(this.air, 1)) / 0.22);
    setAlpha(this.vigAir, low ? low * 0.75 + 0.2 + (this.still?.matches ? 0 : 0.12) * Math.sin(this.t * (3 + low * 4)) : 0);
  }
}
