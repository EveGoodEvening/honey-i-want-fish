// Stills of the running game. SHOTS="title,reef,..." picks views.
const V = {
  title: { state: 'title' },
  order: { state: 'order' },
  reef: { day: 1, p: [30, 0, -10], up: 2.2, yaw: -1.2, pitch: -0.12 },
  reef2: { day: 2, p: [55, 0, 12], up: 1.8, yaw: -0.4, pitch: 0.02 },
  start: { day: 1 },
  snell: { day: 1, p: [30, 0, -10], up: 2, yaw: -1.0, pitch: 0.95 },
  wall: { day: 2, p: [97, -16, 5], yaw: 1.2, pitch: -0.1 },
  wreck: { day: 3, p: [-6, 0, -108], up: 5, yaw: 0.9, pitch: -0.12 },
  night: { day: 4, p: [-10, 0, -110], up: 3, yaw: 0.9, pitch: -0.1, torch: true },
  blue: { day: 5, p: [30, -16, 100], yaw: 3.1, pitch: 0.05 },
  meg: { day: 6, p: [100, -28, 20], yaw: -1.6, pitch: -0.1 },
  hands: { day: 1, p: [30, 0, -10], up: 2.2, yaw: -1.2, pitch: -0.12, zoom: 34 },
  slash: { day: 1, p: [30, 0, -10], up: 2.2, yaw: -1.2, pitch: -0.12, slash: true },
  bream: { day: 1, near: 'redseabream', d: 1.5 }, knife: { day: 2, near: 'knifejaw', d: 1.4 }, grouper: { day: 2, near: 'sevenband', d: 1.8 }, sardine: { day: 1, near: 'sardine', d: 5 }, lobster: { day: 3, near: 'lobster', d: 1.2 }, squid: { day: 4, near: 'squid', d: 2, torch: true }, tuna: { day: 5, near: 'bluefin', d: 4 }, barra: { day: 2, near: 'barracuda', d: 4 },
  gw: { day: 4, pred: 1, d: 6, torch: true }, mako: { day: 5, pred: 1, d: 4 }, hammer: { day: 3, pred: 1, d: 5 }, blacktip: { day: 2, pred: 1, d: 3 }, megteeth: { day: 6, pred: 1, d: 11.5, gape: true }, megside: { day: 6, pred: 1, d: 13 }, megajaw: { day: 6, pred: 1, d: 12.5, charge: true }, turtle: { day: 1, amb: 0, d: 2.2 }, manta: { day: 2, amb: 2, d: 5 }, whale: { day: 5, amb: 6, d: 14 },
  hero: { day: 1, p: [34, 0, -14], up: 2.6, yaw: -0.9, pitch: -0.08 }, float: { day: 2, p: [46, 0.12, 30], yaw: 0, pitch: 0 },
  wreck2: { day: 3, p: [-20, 0, -112], up: 7, yaw: 0.25, pitch: -0.15 },
  // the wreck: at = [half (0 bow, 2 stern: index into rooms of wreck.json), eye, target] in ship space
  hold: { day: 3, at: [0, [-1.4, 2.4, 0.9], [6, 2.0, -0.6]] }, holdup: { day: 3, at: [0, [3.6, 1.9, -1.2], [2.0, 4.6, 0.6]] }, gash: { day: 3, at: [0, [3.2, 2.9, 8.2], [2.2, 2.6, 0]] }, gap: { day: 3, at: [2, [1.2, 3.6, 2.4], [-6, 3.9, -0.4]] }, bridge: { day: 3, at: [2, [-7.7, 7.6, 0.2], [-3, 7.0, 0.3]] }, bridge2: { day: 3, at: [2, [-0.6, 7.8, 5.4], [-7, 6.6, 0]] }, bowname: { day: 3, at: [0, [16.5, 3.6, 8], [9, 4, 1]] }, deck: { day: 3, at: [0, [-3.5, 8.6, 5.5], [4, 4, -0.5]] }, holdnight: { day: 4, torch: true, at: [0, [-1.4, 2.4, 0.9], [6, 2.0, -0.6]] }, gapnight: { day: 4, torch: true, at: [2, [1.2, 3.6, 2.4], [-6, 3.9, -0.4]] },
  heli: { day: 3, p: [48, 0, -143], up: 2.5, yaw: -0.98, pitch: -0.1 }, heli2: { day: 3, p: [59, 0, -141], up: 2.6, yaw: 0.1, pitch: -0.12 }, heli3: { day: 3, p: [66, 0, -150], up: 2.4, yaw: 1.57, pitch: -0.1 }, heli4: { day: 3, p: [58, 0, -161], up: 3, yaw: 3.14, pitch: -0.1 },
  fore: { day: 3, at: [0, [6.75, 2.75, 0.75], [9.4, 2.0, -0.35]] }, foretorch: { day: 3, torch: true, at: [0, [7.0, 2.9, 0.9], [8.9, 1.5, -0.5]] }, fore2: { day: 3, at: [0, [9.9, 3.0, -0.5], [7.4, 1.9, 0.1]] }, hullside: { day: 3, at: [0, [7, 2.5, 5], [7, 2.6, 0]] }, hullport: { day: 3, at: [0, [1.5, 3.4, -5.6], [1.5, 3.6, 0]] }, rail: { day: 3, at: [0, [9.5, 7.6, 4.2], [8.5, 5.6, 0]] },
  // the trench
  stack: { day: 6, p: [104, -30, 22], yaw: -0.75, pitch: -0.12 }, arena: { day: 6, p: [100, -30, 20], yaw: -1.05, pitch: -0.05 }, stack2: { day: 6, p: [138, -52, 22], yaw: 0.75, pitch: 0.12 }, wallside: { day: 6, p: [128, -44, 14], yaw: 2.0, pitch: 0.1 },
  trench: { day: 6, p: [158, 0, 24], up: 8, yaw: 1.35, pitch: 0.05 }, ribs: { day: 6, p: [150, 0, 39], up: 1.6, yaw: 1.45, pitch: 0.12 }, vents: { day: 6, p: [146, 0, 3], up: 5, yaw: 1.45, pitch: 0.16 }, vents2: { day: 6, p: [138, 0, 16], up: 11, yaw: 0.6, pitch: -0.2 }, columns: { day: 6, p: [118, -44, 34], yaw: 2.41, pitch: 0.15 }, stack3: { day: 6, p: [102, -27, 3], yaw: -1.25, pitch: -0.02 }, stack4: { day: 6, p: [117, -28, 7], yaw: -0.38, pitch: -0.1 },
  cook1: { dish: 1 }, cook2: { dish: 2 }, cook3: { dish: 3 }, cook4: { dish: 4 }, cook5: { dish: 5 }, cook6: { dish: 6 }, result: { dish: 2, ui: 'result' }, shop: { dish: 3, ui: 'shop' }, blackout: { ui: 'blackout' }, ending: { dish: 6, ui: 'ending' }, pause: { day: 1, ui: 'pause' },
  poor1: { dish: 1, beat: [2, 0, 1], poor: true }, poor2: { dish: 2, beat: [2, 0, 1], poor: true }, poor4: { dish: 4, beat: [2, 0, 1.1], poor: true }, poor6: { dish: 6, beat: [2, 0, 1.1], poor: true },
  // the three beats of each dish: beat = [which, how far (share of the line / presses / ring distance), seconds after]
  ...Object.fromEntries([1, 2, 3, 4, 5, 6].flatMap((d) => [[`c${d}pour`, { dish: d, beat: [0, 0.75] }], [`c${d}poured`, { dish: d, beat: [0, 1, 0.5] }], [`c${d}heat`, { dish: d, beat: [1, 0, 0.7] }], [`c${d}act`, { dish: d, beat: [1, 1, 0.32] }], [`c${d}act2`, { dish: d, beat: [1, 2, 0.45] }], [`c${d}done`, { dish: d, beat: [1, 3, 0.75] }], [`c${d}hover`, { dish: d, beat: [2, 45] }], [`c${d}land`, { dish: d, beat: [2, 0, 1.0] }], [`r${d}`, { dish: d, ui: 'result' }]])),
  // staged moments (src/game/Director.js): cine = [which, seconds]
  entry: { day: 1, cine: ['entry', 0.6] }, entryjump: { day: 1, cine: ['entry', 2.4] }, entryfoam: { day: 1, cine: ['entry', 4.5] }, entrynight: { day: 4, cine: ['entry', 0.8] }, climb: { day: 1, cine: ['aboard', 0.6] }, catch: { day: 1, cine: ['aboard', 3.8] }, catchtuna: { day: 5, cine: ['aboard', 3.8] }, catchmeg: { day: 6, cine: ['aboard', 4] }, reveal: { day: 6, cine: ['reveal', 4.5] }, megdead: { day: 6, cine: ['dead', 3] }, drown: { day: 1, cine: ['drown', 0.9] },
  kelp: { day: 3, p: [20, 0, -92], up: 3, yaw: 0.6, pitch: 0.1 },
  // first-person model: act = [what, seconds], lv = gun level
  vaim: { day: 1, p: [30, 0, -10], up: 2.2, yaw: -1.2, pitch: -0.12, act: ['aim', 0.8] },
  vrun: { day: 1, p: [30, 0, -10], up: 2.2, yaw: -1.2, pitch: -0.12, act: ['run', 1.1] },
  vfire: { day: 1, p: [30, 0, -10], up: 2.2, yaw: -1.2, pitch: -0.12, act: ['fire', 0.05] },
  vempty: { day: 1, p: [30, 0, -10], up: 2.2, yaw: -1.2, pitch: -0.12, act: ['fire', 1.2] },
  vload1: { day: 1, p: [30, 0, -10], up: 2.2, yaw: -1.2, pitch: -0.12, act: ['reload', 0.2] },
  vload2: { day: 1, p: [30, 0, -10], up: 2.2, yaw: -1.2, pitch: -0.12, act: ['reload', 0.42] },
  vload3: { day: 1, p: [30, 0, -10], up: 2.2, yaw: -1.2, pitch: -0.12, act: ['reload', 0.56] },
  vload4: { day: 1, p: [30, 0, -10], up: 2.2, yaw: -1.2, pitch: -0.12, act: ['reload', 0.72] },
  vslash1: { day: 1, p: [30, 0, -10], up: 2.2, yaw: -1.2, pitch: -0.12, act: ['slash', 0.08] },
  vslash2: { day: 1, p: [30, 0, -10], up: 2.2, yaw: -1.2, pitch: -0.12, act: ['slash', 0.17] },
  vslash3: { day: 1, p: [30, 0, -10], up: 2.2, yaw: -1.2, pitch: -0.12, act: ['slash', 0.28] },
  vreel: { day: 1, p: [30, 0, -10], up: 2.2, yaw: -1.2, pitch: -0.12, act: ['reel', 0.9] },
  vrunout: { day: 1, p: [30, 0, -10], up: 2.2, yaw: -1.2, pitch: -0.12, act: ['tug', 0.9] },
  vcatch: { day: 1, p: [30, 0, -10], up: 2.2, yaw: -1.2, pitch: -0.12, act: ['catch', 0.75, 'redseabream'] },
  vcatch2: { day: 1, p: [30, 0, -10], up: 2.2, yaw: -1.2, pitch: -0.12, act: ['catch', 0.75, 'sevenband'] },
  vcatch3: { day: 1, p: [30, 0, -10], up: 2.2, yaw: -1.2, pitch: -0.12, act: ['catch', 0.75, 'lobster'] },
  vcatch4: { day: 5, p: [30, 0, -10], up: 2.2, yaw: -1.2, pitch: -0.12, act: ['catch', 1.0, 'bluefin'] },
  vcatchload: { day: 1, p: [30, 0, -10], up: 2.2, yaw: -1.2, pitch: -0.12, act: ['catch', 0.72, 'redseabream', 'reload'] }, vcatchload2: { day: 1, p: [30, 0, -10], up: 2.2, yaw: -1.2, pitch: -0.12, act: ['catch', 1.45, 'redseabream', 'reload'] },
  vcatchslash: { day: 1, p: [30, 0, -10], up: 2.2, yaw: -1.2, pitch: -0.12, act: ['catch', 0.56, 'redseabream', 'knife'] }, vloadslash: { day: 1, p: [30, 0, -10], up: 2.2, yaw: -1.2, pitch: -0.12, act: ['reload', 0.72, null, 'knife'] }, vloadslash2: { day: 1, p: [30, 0, -10], up: 2.2, yaw: -1.2, pitch: -0.12, act: ['reload', 0.98, null, 'knife'] },
  // things that used to cut through the hands: a rock face at arm's length, a lobster grabbed among sponges, the head above water
  vrock: { day: 1, p: [30, 0, -10], up: 2.2, yaw: -1.7, pitch: -0.3, swim: 2.9 }, vrock2: { day: 1, p: [30, 0, -10], up: 2.2, yaw: -1.7, pitch: -0.3, swim: 2.5 }, vrockaim: { day: 1, p: [30, 0, -10], up: 2.2, yaw: -1.7, pitch: -0.3, swim: 2.9, act: ['aim', 0.8] },
  vlob: { day: 3, lob: 0 }, vlob2: { day: 3, lob: 3 }, vfloat: { day: 2, p: [46, 0.12, 30], yaw: 0, pitch: -0.25 },
  // close-ups: crop = [x, y, width] of the 1280 x 720 picture
  vbig: { day: 5, p: [30, 0, -10], up: 2.2, yaw: -1.2, pitch: -0.12, act: ['catch', 0.6, 'bluefin'], crop: [300, 380, 420] }, vbig2: { day: 5, p: [30, 0, -10], up: 2.2, yaw: -1.2, pitch: -0.12, act: ['catch', 1.0, 'bluefin'], crop: [300, 380, 420] },
  vhook: { day: 1, p: [30, 0, -10], up: 2.2, yaw: -1.2, pitch: 0.1, act: ['hook', 0.7, 'redseabream'], crop: [440, 160, 480] }, vhook2: { day: 1, p: [30, 0, -10], up: 2.2, yaw: -1.2, pitch: 0.1, act: ['hook', 0.95, 'redseabream'], crop: [440, 160, 480] }, vhookrun: { day: 1, p: [30, 0, -10], up: 2.2, yaw: -1.2, pitch: 0.1, act: ['hookrun', 0.5, 'redseabream'], crop: [440, 160, 480] },
  vcatchnight: { day: 4, p: [-10, 0, -110], up: 3, yaw: 0.9, pitch: -0.1, torch: true, act: ['catch', 0.75, 'squid'] },
  vlv1: { day: 1, p: [30, 0, -10], up: 2.2, yaw: -1.2, pitch: -0.12, lv: 1 },
  vlv2: { day: 1, p: [30, 0, -10], up: 2.2, yaw: -1.2, pitch: -0.12, lv: 2 },
  vlv3: { day: 1, p: [30, 0, -10], up: 2.2, yaw: -1.2, pitch: -0.12, lv: 3 },
  vnight: { day: 4, p: [-10, 0, -110], up: 3, yaw: 0.9, pitch: -0.1, torch: true },
  vboom: { day: 6, p: [100, -28, 20], yaw: -1.6, pitch: -0.1 },
};
export default async ({ page, shot, step, log }) => {
  const names = (process.env.SHOTS || 'title,start,reef,wreck').split(',');
  for (const n of names) {
    const s = V[n];
    const r = await page.evaluate(async (o) => {
      const g = window.__game;
      g.fade = 1; g.fadeTo = 1; g.cut = null; g.time.frame = 0;
      if (o.dish || o.ui === 'blackout') {
        const M = (await import('/src/game/data.js')).MISSIONS; if (o.dish) { g.mission = M[o.dish - 1]; g.save.day = o.dish; g.cook.plate(o.dish); g.hold = Object.entries(g.mission.need).flatMap(([sp, n]) => Array.from({ length: n + 1 }, () => ({ sp, kg: 3, q: 3 }))); g.beats = [0.9, 0.8, 1]; }
        if (g.state !== 'title') { g.setState('title'); g.ui.update(0.01); } /* same state twice would keep the last dish's screen */ if (o.ui === 'result') g.finish(); else if (o.ui === 'ending') g._ending(); else g.setState(o.ui ?? 'cook'); g.ui.update(0.01); if (o.beat) { // plays the real timing games: beat = [which, how far, seconds after]
          const [bi, far, aft = 0] = o.beat, C = g.cook, p = C.play, run = (sec) => { for (let i = 0; i < sec * 60; i++) { g.stepN(1, 1 / 60); C.update(1 / 60, g.w, g.h); } }, key = (d) => g.ui.base.key({ code: 'Space' }, d), until = (f) => { for (let i = 0; i < 1500 && !f(); i++) run(1 / 60); }; Math.random = (() => { let q = 7; return () => (q = (q * 16807) % 2147483647) / 2147483647; })();
          run(0.95); const pour = (k) => { key(true); until(() => p.level >= p.target * k); }, tap = () => { key(true); key(false); }; if (bi === 0 && far < 1) { pour(far); g._render(); return {}; } pour(1); key(false); run(bi === 0 ? aft : 2.2); if (bi === 0) { g._render(); return {}; }
          for (let n = 0; n < (bi === 1 ? far : 3); n++) { until(() => p.on && (o.poor ? Math.abs(p.v - p.c) > p.half * 3.2 : Math.abs(p.v - p.c) < p.half * 0.8)); tap(); run(bi === 1 && n === far - 1 ? aft : n === 2 ? 2.2 : 0.4); } if (bi === 1) { if (!far) run(aft); g._render(); return {}; }
          until(() => p.on && p.r <= 70 + far - (o.poor ? 24 : 0)); if (far < 1) { tap(); run(aft); } g._render(); return { info: { ...g.renderer.info.render } }; } g.stepN(5, 1 / 30); g._render(); return { info: { ...g.renderer.info.render } };
      }
      if (o.state) {
        g.setState(o.state === 'order' ? 'title' : o.state);
        if (o.state === 'order') g._order();
      } else {
        g.dir.stop(); if (g.state === 'dive' || g.state === 'cine') g.setState('title'); g.save.up.gun = o.lv ?? 0;
        g._clearSea(); g.save.day = o.day; g._order();
        await g.weather.set(g.mission.weather);
        await g.beginDive(false);
        if (o.cine) {
          const [what, sec] = o.cine, P = g.player; if (what === 'entry') { g.setState('title'); await g.beginDive(false, true); } g.stepN(what === 'entry' ? 0 : 5, 1 / 30); if (what === 'aboard') { g.hold = Object.entries(g.mission.need).flatMap(([sp, n]) => Array.from({ length: n + 1 }, () => ({ sp, kg: 3, q: 3 }))); g.dir.aboard(() => {}); }
          if (what === 'reveal') { P.pos.set(92, -15, 20); P.yaw = -1.5; P.pitch = -0.05; } if (what === 'dead') { P.pos.set(108, -30, 22); const b = g.predators[0]; b.pos.set(125, -33, 26); b.dir.set(-0.2, 0, 1).normalize(); g.dir.seen = true; g.stepN(20, 1 / 30); g.pred._kill(b); } if (what === 'drown') { P.pos.set(30, g.world.height(30, -10) + 4, -10); g.stepN(20, 1 / 30); g.god = false; P.hurt(999, 'x', null); g.god = true; }
          g.time.frame = 5; g.stepN(Math.round(sec * 30), 1 / 30); g._render(); return { state: g.state, info: { ...g.renderer.info.render } };
        }
        const P = g.player;
        if (o.at) { const { m, t } = (await import('/src/world/wreck.js')).WRECK.rooms[o.at[0]], T = (await import('/src/world/terrain.js')).PLACES.wreck, y0 = g.world.height(...T), W = ([x, y, z]) => [m[0] * x + m[3] * y + m[6] * z + t[0] + T[0], m[1] * x + m[4] * y + m[7] * z + t[1] + y0, m[2] * x + m[5] * y + m[8] * z + t[2] + T[1]], e = W(o.at[1]), l = W(o.at[2]).map((q, i) => q - e[i]); o = { ...o, p: e, yaw: Math.atan2(-l[0], -l[2]), pitch: Math.asin(l[1] / Math.hypot(...l)) }; }
        if (o.p) {
          P.pos.set(o.p[0], o.up !== undefined ? g.world.height(o.p[0], o.p[2]) + o.up : o.p[1], o.p[2]);
          P.yaw = o.yaw; P.pitch = o.pitch; P.vel.set(0, 0, 0);
        }
        if (o.torch !== undefined) P.torch = o.torch;
      }
      if (o.near || o.pred || o.amb !== undefined) {
        g.god = true; g.dir.seen = true; /* no entrance: it would move the shark away from the camera */ g.stepN(20, 1 / 30); const P = g.player; const f = o.near ? g.fish.list.filter((x) => x.sp === o.near).sort((a, b) => a.pos.distanceTo(P.pos) - b.pos.distanceTo(P.pos))[0] : o.pred ? g.predators[0] : g.ambient.list[o.amb];
        const n = Math.hypot(f.dir.x, f.dir.z) || 1, sx = f.dir.z / n, sz = -f.dir.x / n; const fw = o.charge ? 0.97 : o.gape ? 0.9 : 0.45, sd = Math.sqrt(1 - fw * fw); P.pos.copy(f.pos); P.pos.x += (sx * sd + f.dir.x / n * fw) * o.d; P.pos.z += (sz * sd + f.dir.z / n * fw) * o.d; P.pos.y += o.d * 0.12; if (o.charge) { f.jaw = 1; f.state = "charge"; f.t = 0; } const d = f.pos.clone().sub(P.pos); P.yaw = Math.atan2(-d.x, -d.z); P.pitch = Math.asin(d.y / d.length()); P.vel.set(0, 0, 0); P.o2 = 100; if (f.jaw !== undefined) f.jaw = o.charge ? 1 : 0.3; g.time.frame = 0; g.stepN(2, 1 / 60); if (o.charge || o.gape) { f.jaw = 1; g.pred._place(f); } g._render();
        g.ui.update(0.01); return { state: g.state, info: { ...g.renderer.info.render } };
      }
      g.time.frame = 0;
      const t = performance.now();
      const out = g.stepN(o.p ? 40 : 70, 1 / 30, false);
      g.time.frame = 1;
      const t1 = performance.now();
      if (o.swim) { g.input.held.f = true; g.stepN(Math.round(o.swim * 60), 1 / 60); g.input.held = {}; }
      if (o.lob !== undefined) { const P = g.player, L = g.fish.list.filter((x) => x.sp === 'lobster' && !x.gone), f = L[o.lob * 3 % L.length]; P.pos.copy(f.pos).addScaledVector(f.dir, 1.1); P.pos.y += 0.55; g.world.collide(P.pos, 0.42); const d = f.pos.clone().sub(P.pos); P.yaw = Math.atan2(-d.x, -d.z); P.pitch = Math.asin(d.y / d.length()); P.vel.set(0, 0, 0); g.stepN(20, 1 / 60); for (let i = 0; i < 40 && !g.gun.show; i++) { P.pos.addScaledVector(d.normalize(), g.prompt ? 0 : 0.02); g.input.edge.use = true; g.stepN(1, 1 / 60); } g.stepN(48, 1 / 60); }
      if (o.slash) { g.player.slashT = 0; g.stepN(12, 1 / 60); }
      if (o.act) {
        const [what, sec, sp, key] = o.act, G = g.gun, P = g.player, I = g.input; if (what === 'aim') I.held.aim = true; if (what === 'run') I.held.f = I.held.kick = true; if (what === 'fire') G.fire(); if (what === 'reload') { G.state = 'empty'; G._reload(); } if (what === 'slash') P.slashT = 0;
        if (what === 'reel' || what === 'tug' || what === 'catch') { const f = g.fish.list.filter((x) => x.sp === (sp ?? 'redseabream'))[0]; f.pos.copy(P.pos).addScaledVector(P.dir, what === 'catch' ? 1.6 : 9); f.pos.x += what === 'tug' ? 1.8 : 0; f.hooked = true; if (what === 'catch') { f.dead = true; G.state = 'empty'; G.show = { f, t: 0 }; } else { G.fish = f; G.state = 'hooked'; G.fightT = 0; G.run = what === 'tug' ? 2 : 0; G.rest = 9; G.rd = P.dir.clone(); G.rd.x += 0.8; G.rd.normalize(); G.tension = 0.6; f.stamina = 1; G.shaft.visible = G.line.visible = true; I.held.fire = what === 'reel'; } }
        if (what === 'hook' || what === 'hookrun') { const f = g.fish.list.find((x) => x.sp === sp); f.hp = 60; f.pos.copy(P.pos).addScaledVector(P.dir, 7); f.vel.set(0, 0, 0); G.dist = 7; G.fire(); g.stepN(14, 1 / 60); if (what === 'hookrun') { G.run = 2; G.rd = P.dir.clone(); G.rd.x += 0.6; G.rd.normalize(); } else { G.rest = 9; I.held.fire = true; } }
        const N = Math.round(sec * (what === 'reload' ? 1.35 : 1) * 60), at = key ? 30 : 0; g.stepN(at, 1 / 60); if (key) I.edge[key] = true; g.stepN(N - at, 1 / 60); /* key: pressed half a second in */ I.held = {};
      }
      if (o.zoom) { g.camera.fov = o.zoom; g.camera.rotateX(-0.22); g.camera.rotateY(-0.16); g.camera.updateProjectionMatrix(); g.camera.updateMatrixWorld(); }
      if (o.crop) g.camera.setViewOffset(innerWidth, innerHeight, o.crop[0], o.crop[1], o.crop[2], o.crop[2] * innerHeight / innerWidth); g._render(); g.camera.clearViewOffset(); g.renderer.getContext().readPixels(0, 0, 1, 1, 6408, 5121, new Uint8Array(4));
      return { ...out, simMs: ((t1 - t) / 70).toFixed(2), drawMs: (performance.now() - t1).toFixed(0), info: { ...g.renderer.info.render } };
    }, s);
    log(n, r);
    if (process.env.TRIS) log(await page.evaluate(() => { const g = window.__game, l = []; g.scene.traverse((o) => { if (!o.isMesh || !o.visible || !o.geometry) return; const t = (o.geometry.index?.count ?? o.geometry.attributes.position.count) / 3 * (o.isInstancedMesh ? o.count : 1); if (t > 20000) l.push([t | 0, o.castShadow ? 'S' : '-', o.count ?? 1, (o.geometry.index?.count / 3) | 0]); }); return l.sort((a, b) => b[0] - a[0]).slice(0, 16); }));
    if (s.ui === 'pause') await page.evaluate(() => { window.__game.setState('pause'); window.__game.ui.update(0.02); window.__game._render(); });
    if (s.state || s.dish || s.ui) for (let i = 0; i < 5; i++) { await new Promise((r) => setTimeout(r, 380)); if (!s.beat) await page.evaluate(() => { const g = window.__game; g.stepN(6, 1 / 20); g._render(); }); }
    await shot('v-' + n);
  }
};
