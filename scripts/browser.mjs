// Headless Chrome for tests. Chrome refuses to sandbox as root, so when this process is root the
// browser itself runs as an unprivileged account (HONEY_CHROME_USER, default omp-chrome) with its
// own throw-away profile; Playwright attaches over CDP on loopback. Never uses --no-sandbox.
// Always run through ~/.claude/bin/heavy-gate -n 1.
import { chromium } from 'playwright';
import { spawn, execFileSync } from 'node:child_process';
import { mkdtempSync, chownSync, rmSync } from 'node:fs';

const FLAGS = ['--headless=new', '--use-angle=vulkan', '--enable-features=Vulkan', '--enable-gpu', '--ignore-gpu-blocklist',
  '--autoplay-policy=no-user-gesture-required', '--no-first-run', '--no-default-browser-check', '--hide-scrollbars', '--mute-audio', '--disable-gpu-watchdog'];

export async function withBrowser(fn) {
  const root = process.getuid?.() === 0;
  const user = process.env.HONEY_CHROME_USER ?? 'omp-chrome';
  const dir = mkdtempSync('/tmp/honey-chrome-');
  const env = { PATH: process.env.PATH, HOME: dir, LANG: 'C.UTF-8', DBUS_SESSION_BUS_ADDRESS: 'disabled:', VK_ICD_FILENAMES: '/usr/share/vulkan/icd.d/lvp_icd.json' };
  const args = [...FLAGS, '--remote-debugging-port=0', `--user-data-dir=${dir}/p`, 'about:blank'];
  if (root) {
    const id = (f) => +execFileSync('id', [f, user]);
    chownSync(dir, id('-u'), id('-g'));
  }
  const io = { env, stdio: ['ignore', 'ignore', 'pipe'], detached: true };
  const child = root ? spawn('runuser', ['-u', user, '--', '/usr/bin/google-chrome', ...args], io) : spawn('/usr/bin/google-chrome', args, io);
  let browser;
  try {
    const ws = await new Promise((res, rej) => {
      let s = '';
      child.stderr.on('data', (d) => { s += d; const m = s.match(/DevTools listening on (ws:\S+)/); if (m) res(m[1]); });
      child.on('exit', () => rej(new Error('chrome exited: ' + s.slice(-1500))));
      setTimeout(() => rej(new Error('chrome start timeout: ' + s.slice(-1500))), 40000).unref();
    });
    browser = await chromium.connectOverCDP(ws);
    return await fn(browser);
  } finally {
    await browser?.close().catch(() => {});
    const kill = (sig) => { try { process.kill(-child.pid, sig); } catch { /* already gone */ } };
    kill('SIGTERM');
    await new Promise((r) => { if (child.exitCode !== null || child.signalCode) r(); else { child.on('exit', r); setTimeout(r, 3000); } });
    kill('SIGKILL');
    rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
  }
}
