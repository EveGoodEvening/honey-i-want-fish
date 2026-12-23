// Plays the menus and one whole day on the real animation loop with real key presses. Use the gate:
//   ~/.claude/bin/heavy-gate -n 1 -l flow -- node scripts/shot.mjs --dist --params 'quality=low&god' --size 960x540 --out .smoke --scenario scripts/flow.mjs
// Each step logs "ok" or "FAIL"; a failed step throws, so the run exits 1.
export default async ({ page, shot, log }) => {
  const g = (f, a) => page.evaluate(f, a);
  const until = async (what, f, a) => {
    const t = Date.now();
    try { await page.waitForFunction(f, a, { polling: 100, timeout: 45000 }); } catch { log('FAIL', what, await g(() => { const x = window.__game; return { state: x.state, fade: x.fade, waiting: x.waiting, cut: !!x.cut }; })); throw new Error('flow: ' + what); }
    log('ok', what, `${((Date.now() - t) / 1000).toFixed(1)} s`);
  };
  const state = (s) => until('state ' + s, (x) => window.__game.state === x && window.__game.fade > 0.9, s);
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const press = async (k) => { await wait(450); await page.keyboard.press(k); };
  const click = async (text) => { await wait(450); await page.locator('button:not([inert] *)', { hasText: text }).last().click(); };

  await until('title menu', () => !!document.querySelector('.title [data-nav]'));
  await click('设置'); await until('settings panel', () => !!document.querySelector('.panel')); await press('Escape'); await until('panel closed', () => !document.querySelector('.panel:not(.is-leaving)'));
  await click('致谢'); await until('credits', () => (document.querySelector('.panel')?.textContent.length ?? 0) > 200); await press('Escape');
  await click('新的开始'); await state('order');
  for (let i = 0; i < 12 && !(await g(() => !!document.querySelector('.slip:not([hidden])'))); i++) await press('Space');
  await shot('flow-order'); await click('下水'); await state('cine'); await until('the jump plays', () => window.__game.dir.t > 1.5); await shot('flow-entry'); await until('dive', () => window.__game.state === 'dive'); // played to the end once

  // This harness always refuses pointer lock: the game must hold still and say so, then fall back after clicks.
  await until('waits for the mouse', () => window.__game.waiting && !!document.querySelector('.lock-hint.is-on'));
  const o2 = await g(() => window.__game.player.o2); await wait(700); if (await g(() => window.__game.player.o2) !== o2) throw new Error('flow: air drains while waiting');
  for (let i = 0; i < 3; i++) { await page.mouse.click(480, 200); await wait(200); }
  await until('mouse fallback', () => window.__game.freeMouse && !window.__game.waiting);
  const [p0, t0] = await g(() => [window.__game.player.pos.toArray(), window.__game.diveT]); await page.keyboard.down('KeyW'); await until('two seconds of swimming', (t) => window.__game.diveT > t + 2, t0); await page.keyboard.up('KeyW'); // game time: a busy machine runs in slow motion
  const moved = await g((p) => Math.hypot(...window.__game.player.pos.toArray().map((v, i) => v - p[i])), p0); if (moved < 1) throw new Error('flow: did not swim ' + moved); log('ok swam', moved.toFixed(1), 'm');
  await shot('flow-dive');
  await press('Escape'); await state('pause'); await press('Escape'); await until('resumed', () => window.__game.state === 'dive');
  await press('Escape'); await state('pause'); await click('设置'); await g(() => window.__game.actions.setSetting('quality', 'medium')); await wait(1500); await g(() => window.__game.actions.setSetting('quality', 'low')); await press('Escape'); await click('继续'); await until('resumed after a quality change', () => window.__game.state === 'dive');

  // Losing focus in the middle of the climb and going home: the next dive must still have a working gun.
  const bream = () => { const x = window.__game, n = x.fish.list.filter((f) => f.sp === 'redseabream').slice(0, 3); x.player.pos.set(x.boat.pos.x + 3, -2.5, x.boat.pos.z + 5); for (const f of n) x.catchFish(f); };
  const slip = async () => { for (let i = 0; i < 12 && !(await g(() => !!document.querySelector('.slip:not([hidden])'))); i++) await press('Space'); };
  await g(bream); await press('KeyE'); await until('a climb to walk out of', () => window.__game.state === 'cine' && window.__game.dir.t > 0.3); await g(() => dispatchEvent(new Event('blur'))); await state('pause'); await click('回到标题'); await click('再按一次'); await state('title');
  await click('新的开始'); await state('order'); await slip(); await click('下水'); await state('cine'); await press('Escape'); await until('dive again', () => window.__game.state === 'dive' && window.__game.fade > 0.9 && window.__game.diveT > 0.5);
  await page.mouse.click(480, 200); await until('the gun still fires', () => window.__game.gun.state !== 'ready' || window.__game.stats.shots > 0);

  // Catch through the real path, next to the boat.
  await g(bream);
  await until('order list ticked', () => /3\/3/.test(document.querySelector('.order-hud')?.textContent ?? ''));
  await press('KeyE'); await until('the climb plays', () => window.__game.state === 'cine' && window.__game.dir.t > 1); await shot('flow-aboard'); await page.keyboard.press('Space'); await state('cook');
  for (let i = 0; i < 80 && (await g(() => window.__game.state)) === 'cook'; i++) { await page.keyboard.down('Space'); await wait(700); await page.keyboard.up('Space'); await wait(250); }
  await state('result'); await wait(2500); await shot('flow-result'); log('result', await g(() => window.__game.result));
  await click('收拾碗筷'); await until('shop', () => window.__game.state === 'shop'); const m0 = await g(() => window.__game.save.money); await wait(500); await page.locator('.gear').first().click(); await until('bought', (m) => window.__game.save.money < m, m0);
  await click('睡觉'); await state('order'); await until('day 2', () => window.__game.mission.day === 2);

  // Death and retry.
  for (let i = 0; i < 12 && !(await g(() => !!document.querySelector('.slip:not([hidden])'))); i++) await press('Space');
  await click('下水'); await state('cine'); await until('sequence runs', () => window.__game.dir.t > 0.3); const cineT = await g(() => window.__game.dir.t); await page.keyboard.press('Escape'); await until('Esc skips it', () => window.__game.state !== 'cine'); if (cineT > 3) throw new Error('flow: too late to prove a skip'); await until('dive 2', () => window.__game.state === 'dive'); await g(() => { window.__n = 0; const x = window.__game; x.events.on('blackout', () => window.__n++); x.god = false; x.player.hurt(999, 'blacktip', null); });
  await until('blackout', () => window.__game.state === 'blackout'); if (await g(() => window.__n) !== 1) throw new Error('flow: blackout fired ' + (await g(() => window.__n)));
  await wait(3500); await click('再来一次'); await until('retry', () => window.__game.state === 'dive' && window.__game.player.hp > 50);
  await press('Escape'); await state('pause'); await click('回到标题'); await click('再按一次'); await state('title');
  await until('continue offered', () => /继续/.test(document.querySelector('.title:not(.is-leaving)')?.textContent ?? '')); await click('渔具店'); await until('shop from title', () => window.__game.state === 'shop'); await wait(800); await shot('flow-shop');
  // The megalodon's entrance, cut short: the next dive must start in silence, and must be able to show it again.
  await g(async () => { const x = window.__game; x._clearSea(); x.save.day = 6; x._order(); await x.weather.set(x.mission.weather); await x.beginDive(false); x.player.pos.set(92, -15, 20); x.player.yaw = -1.5; }); await until('the megalodon enters', () => !!window.__game.dir.show);
  const roars = await g(async () => { const x = window.__game; let n = 0; x.events.on('boss:roar', () => n++); await x.beginDive(false); x.stepN(40, 1 / 30); const quiet = n === 0 && !x.dir.show; x.player.pos.set(92, -15, 20); x.stepN(3, 1 / 30); return { quiet, again: !!x.dir.show }; }); if (!roars.quiet || !roars.again) throw new Error('flow: the entrance leaked into the next dive ' + JSON.stringify(roars)); log('ok a cut entrance stays cut');
  // The last evening, straight from the table of day 6.
  await g(() => { const x = window.__game; x.actions.nextDay(); }); await wait(1500); await g(() => { const x = window.__game; x.save.day = 6; x._order(); x.setState('result'); x.actions.toShop(); });
  await state('ending'); await until('she writes', () => !!document.querySelector('.end-talk p')); await shot('flow-ending'); for (let i = 0; i < 12 && !(await g(() => !!document.querySelector('.end-roll:not([hidden])'))); i++) await press('Space');
  await until('last menu', () => !!document.querySelector('.end-roll:not([hidden]) [data-nav]')); await click('回到标题'); await state('title'); if (await g(() => !!window.__game.boatScene.meg || window.__game.boatScene.sail > 0)) throw new Error('flow: the title still tows the shark');
  log('FLOW OK', await g(() => ({ audio: String(window.__game.audio?.error ?? 'fine'), fps: +(1 / Math.max(0.001, window.__game.time.dt)).toFixed(1), geometries: window.__game.renderer.info.memory.geometries })));
};
