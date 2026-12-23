// Screenshots / scripted checks against the dev server or dist/ (launches a browser: use the gate).
//   ~/.claude/bin/heavy-gate -n 1 -l shot -- node scripts/shot.mjs [--dist] [--page /] [--params q]
//       [--size WxH] [--out dir] [--scenario file.mjs] [--name shot]
// A scenario exports default async ({ page, shot, step, log, goto }) => {}.
// step(n, dt, render) drives window.__game deterministically (the page needs ?manual).
import { createServer, preview } from 'vite';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { withBrowser } from './browser.mjs';

const A = process.argv.slice(2);
const opt = (k, d) => { const i = A.indexOf('--' + k); return i < 0 ? d : A[i + 1]; };
const out = opt('out', '.smoke');
mkdirSync(out, { recursive: true });
const [width, height] = opt('size', '1280x720').split('x').map(Number);
const server = A.includes('--dist')
  ? await preview({ preview: { port: 0, host: '127.0.0.1' }, logLevel: 'error' })
  : await (await createServer({ server: { port: 0, host: '127.0.0.1', hmr: false, watch: null }, logLevel: 'error' })).listen();
const base = `http://127.0.0.1:${server.httpServer.address().port}`;
const sum = { errors: [], warnings: [], logs: [], shots: [] };
const t0 = performance.now();
const secs = () => ((performance.now() - t0) / 1000).toFixed(0) + 's';
try {
  await withBrowser(async (b) => {
    const ctx = await b.newContext({ viewport: { width, height } });
    const page = await ctx.newPage();
    page.setDefaultTimeout(170000);
    // Headless Chrome floods pointer-locked pages with raw mouse moves (unbounded memory): never grant the lock.
    await page.addInitScript(() => { Element.prototype.requestPointerLock = () => Promise.reject(new DOMException('off', 'NotSupportedError')); });
    page.on('console', (m) => (m.type() === 'error' ? sum.errors : m.type() === 'warning' ? sum.warnings : sum.logs).push(m.text().slice(0, 1800)));
    page.on('pageerror', (e) => sum.errors.push(String(e.stack ?? e).slice(0, 1500)));
    const log = (...a) => sum.logs.push(a.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))).join(' '));
    const shot = async (name) => {
      const path = resolve(out, name + '.jpg');
      await page.screenshot({ path, quality: 90, type: 'jpeg' });
      sum.shots.push(`${path} @${secs()}`);
    };
    const goto = async (p) => {
      await page.goto(base + p, { waitUntil: 'load' });
      await page.waitForFunction(() => window.__ready === true, null, { polling: 250 });
    };
    const step = (n, dt = 1 / 60, render = false) => page.evaluate(([k, d, r]) => window.__game.stepN(k, d, r), [n, dt, render]);
    await goto(opt('page', '/') + '?' + opt('params', ''));
    log('ready', secs());
    const sc = opt('scenario');
    if (sc) await (await import(pathToFileURL(resolve(sc)))).default({ page, shot, step, log, goto });
    else await shot(opt('name', 'shot'));
  });
} catch (e) {
  sum.errors.push('harness: ' + (e.stack ?? e));
}
sum.errors = [...new Set(sum.errors)];
sum.warnings = [...new Set(sum.warnings)].slice(0, 12);
console.log(JSON.stringify(sum, null, 1));
process.exit(sum.errors.length ? 1 : 0);
