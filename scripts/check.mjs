// Smoke test in a headless browser: every element loads without errors, reacts to the
// pointer, comes to rest (the loop must sleep), and still works with reduced motion.
// goo-nav breathes on purpose (alive like a drop): it only has to rest with `still` or reduced motion.
//   npm run check
import puppeteer from 'puppeteer-core';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';

const PORT = 5198;
const exe = [
  process.env.CHROME,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
].find((p) => p && existsSync(p));
if (!exe) throw new Error('No Chrome found. Set CHROME=/path/to/chrome');

const server = spawn(process.execPath, ['scripts/serve.mjs'], { env: { ...process.env, PORT }, stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 500));
const browser = await puppeteer.launch({ executablePath: exe, headless: true });
let failed = 0;

try {
  for (const reduced of [false, true]) {
    for (const c of ['button', 'slider', 'toggle', 'blob', 'card', 'nav', 'cursor', 'transition']) {
      const page = await browser.newPage();
      const errors = [];
      page.on('pageerror', (e) => errors.push(e.message));
      page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
      if (reduced) await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
      await page.setViewport({ width: 640, height: 360 });
      await page.goto(`http://localhost:${PORT}/demo/stage.html?c=${c}`, { waitUntil: 'networkidle0' });
      await page.evaluate(() => Goo.ticker.manual(true));
      // Poke it: move across, press, release.
      for (const [x, y] of [[200, 180], [300, 180], [330, 175]]) {
        await page.mouse.move(x, y);
        await page.evaluate(() => Goo.ticker.advance(16));
      }
      await page.mouse.down();
      await page.evaluate(() => Goo.ticker.advance(100));
      await page.mouse.up();
      await page.mouse.move(630, 350);
      // Let it rest: 20 s of simulated time.
      const awake = await page.evaluate(() => {
        for (let i = 0; i < 1200; i++) Goo.ticker.advance(16.7);
        return [...document.querySelectorAll('*')].filter((e) => e.tagName.startsWith('GOO-') && e.awake && !e.hasAttribute('idle') && !(e.tagName === 'GOO-NAV' && !e.hasAttribute('still') && !matchMedia('(prefers-reduced-motion: reduce)').matches)).map((e) => e.tagName.toLowerCase());
      });
      const ok = !errors.length && !awake.length;
      if (!ok) failed++;
      console.log(`${ok ? 'ok  ' : 'FAIL'} ${c}${reduced ? ' (reduced motion)' : ''}${errors.length ? ' errors: ' + errors.join('; ') : ''}${awake.length ? ' never rests: ' + awake.join(', ') : ''}`);
      await page.close();
    }
  }
} finally {
  await browser.close();
  server.kill();
}
process.exit(failed ? 1 : 0);
