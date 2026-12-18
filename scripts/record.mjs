// Record the README previews, frame by frame.
// The physics clock is driven by hand (ticker.manual), so every GIF is smooth and the
// same on every machine, whatever the speed of the screenshots.
//
//   npm run previews              all scenes
//   npm run previews -- button    one scene
//
// Needs Chrome or Edge (set CHROME=path if not found) and ffmpeg on the PATH.

import puppeteer from 'puppeteer-core';
import { spawn, execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';

const FPS = 30;
const W = 640, H = 360;
const PORT = 5199;
const OUT = 'assets/previews';

const browsers = [
  process.env.CHROME,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
].filter(Boolean);
const executablePath = browsers.find((p) => existsSync(p));
if (!executablePath) throw new Error('No Chrome found. Set CHROME=/path/to/chrome');

// Easing helpers for scripted pointer paths.
const lerp = (a, b, t) => a + (b - a) * t;
const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);
const path = (pts, n) => {
  const out = [];
  for (let s = 0; s < pts.length - 1; s++)
    for (let i = 0; i < n; i++) {
      const t = ease(i / n);
      out.push([lerp(pts[s][0], pts[s + 1][0], t), lerp(pts[s][1], pts[s + 1][1], t)]);
    }
  return out;
};
const hold = (p, n) => Array.from({ length: n }, () => p);

// A scene is a list of frames: { at: [x, y], down?, up?, click?, run? }.
const scenes = {
  blob: {
    q: 'c=blob&m=slime',
    frames: [
      ...path([[600, 60], [470, 150], [440, 170]], 22).map((at) => ({ at })),
      { at: [440, 170], down: true },
      ...path([[440, 170], [560, 110]], 26).map((at) => ({ at })),
      ...hold([560, 110], 4).map((at) => ({ at })),
      { at: [560, 110], up: true },
      ...hold([560, 110], 30).map((at) => ({ at })),
      ...path([[560, 110], [330, 190]], 14).map((at) => ({ at })),
      { at: [330, 190], down: true },
      { at: [330, 190], up: true },
      ...hold([330, 190], 40).map((at) => ({ at })),
      ...path([[330, 190], [620, 340]], 16).map((at) => ({ at })),
      ...hold([620, 340], 14).map((at) => ({ at })),
    ],
  },
  button: {
    q: 'c=button&m=slime',
    frames: [
      ...path([[120, 300], [300, 185], [345, 172], [290, 190]], 18).map((at) => ({ at })),
      ...hold([300, 182], 6).map((at) => ({ at })),
      { at: [300, 182], down: true },
      ...hold([300, 182], 10).map((at) => ({ at })),
      { at: [300, 182], up: true },
      ...hold([300, 182], 34).map((at) => ({ at })),
      ...path([[300, 182], [520, 60]], 14).map((at) => ({ at })),
      ...hold([520, 60], 18).map((at) => ({ at })),
    ],
  },
  slider: {
    q: 'c=slider&m=gel',
    frames: [
      ...path([[150, 260], [260, 182]], 12).map((at) => ({ at })),
      { at: [260, 182], down: true },
      ...path([[260, 182], [455, 182]], 14).map((at) => ({ at })),
      ...hold([455, 182], 12).map((at) => ({ at })),
      ...path([[455, 182], [200, 182]], 10).map((at) => ({ at })),
      ...hold([200, 182], 10).map((at) => ({ at })),
      { at: [200, 182], up: true },
      ...hold([200, 182], 30).map((at) => ({ at })),
    ],
  },
  toggle: {
    q: 'c=toggle&m=slime',
    frames: [
      ...path([[150, 280], [293, 180]], 12).map((at) => ({ at })),
      { at: [293, 180], click: true },
      ...hold([293, 180], 36).map((at) => ({ at })),
      ...path([[293, 180], [350, 180]], 8).map((at) => ({ at })),
      { at: [350, 180], click: true },
      ...hold([350, 180], 36).map((at) => ({ at })),
      { at: [350, 180], click: true },
      ...hold([350, 180], 30).map((at) => ({ at })),
    ],
  },
  card: {
    q: 'c=card&m=slime',
    frames: [
      ...path([[80, 330], [250, 140], [410, 150], [380, 230], [300, 200]], 16).map((at) => ({ at })),
      { at: [300, 200], down: true },
      ...hold([300, 200], 10).map((at) => ({ at })),
      { at: [300, 200], up: true },
      ...hold([300, 200], 30).map((at) => ({ at })),
      ...path([[300, 200], [600, 340]], 12).map((at) => ({ at })),
      ...hold([600, 340], 24).map((at) => ({ at })),
    ],
  },
  nav: {
    q: 'c=nav&m=gel',
    frames: [
      ...path([[100, 300], [200, 182]], 10).map((at) => ({ at })),
      ...hold([200, 182], 8).map((at) => ({ at })),
      { at: [430, 182], click: true },
      ...hold([430, 182], 34).map((at) => ({ at })),
      { at: [205, 182], click: true },
      ...hold([205, 182], 34).map((at) => ({ at })),
      { at: [350, 182], click: true },
      ...hold([350, 182], 30).map((at) => ({ at })),
    ],
  },
  cursor: {
    q: 'c=cursor&m=slime',
    cursor: false,
    frames: [
      ...path([[80, 80], [560, 120], [120, 280], [540, 300]], 14).map((at) => ({ at })),
      ...path([[540, 300], [290, 182]], 14).map((at) => ({ at })),
      ...hold([290, 182], 18).map((at) => ({ at })),
      { at: [290, 182], down: true },
      ...hold([290, 182], 6).map((at) => ({ at })),
      { at: [290, 182], up: true },
      ...hold([290, 182], 14).map((at) => ({ at })),
      ...path([[290, 182], [80, 300]], 8).map((at) => ({ at })),
      ...hold([80, 300], 24).map((at) => ({ at })),
    ],
  },
  transition: {
    q: 'c=transition&m=honey',
    frames: [
      ...path([[120, 300], [318, 182]], 12).map((at) => ({ at })),
      { at: [318, 182], click: true },
      ...hold([318, 182], 80).map((at) => ({ at })),
    ],
  },
};

const only = process.argv.slice(2);
const server = spawn(process.execPath, ['scripts/serve.mjs'], { env: { ...process.env, PORT }, stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 500));
const browser = await puppeteer.launch({
  executablePath,
  headless: true,
  args: ['--hide-scrollbars', '--force-color-profile=srgb'],
});
mkdirSync(OUT, { recursive: true });

try {
  for (const [name, scene] of Object.entries(scenes)) {
    if (only.length && !only.includes(name)) continue;
    const page = await browser.newPage();
    await page.setViewport({ width: W, height: H, deviceScaleFactor: 1 });
    await page.goto(`http://localhost:${PORT}/demo/stage.html?${scene.q}`, { waitUntil: 'networkidle0' });
    await page.evaluate(async (fake) => {
      await customElements.whenDefined('goo-button');
      Goo.ticker.manual(true);
      for (let i = 0; i < 40; i++) Goo.ticker.advance(1000 / 30);
      if (fake) {
        const d = document.createElement('div');
        d.id = 'fake';
        d.style.cssText = 'position:fixed;left:0;top:0;width:14px;height:14px;margin:-7px 0 0 -7px;border-radius:50%;border:2px solid #F2EAF0;pointer-events:none;z-index:2147483647;box-sizing:border-box;transition:none';
        document.body.append(d);
      }
    }, scene.cursor !== false);
    const dir = join(OUT, '.frames', name);
    rmSync(dir, { recursive: true, force: true });
    mkdirSync(dir, { recursive: true });
    let i = 0;
    for (const f of scene.frames) {
      await page.mouse.move(f.at[0], f.at[1]);
      if (f.down) await page.mouse.down();
      if (f.up) await page.mouse.up();
      if (f.click) await page.mouse.click(f.at[0], f.at[1]);
      await page.evaluate(([x, y, down]) => {
        const d = document.getElementById('fake');
        if (d) d.style.transform = `translate(${x}px,${y}px) scale(${down ? 0.7 : 1})`;
        Goo.ticker.advance(1000 / 30);
      }, [f.at[0], f.at[1], !!f.down]);
      await page.screenshot({ path: join(dir, String(i++).padStart(4, '0') + '.png') });
    }
    await page.close();
    const gif = join(OUT, `${name}.gif`);
    execFileSync('ffmpeg', [
      '-y', '-loglevel', 'error', '-framerate', String(FPS), '-i', join(dir, '%04d.png'),
      '-vf', 'scale=480:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=128:stats_mode=full[p];[b][p]paletteuse=dither=sierra2_4a',
      '-loop', '0', gif,
    ]);
    console.log('recorded', gif, `${i} frames`);
  }
} finally {
  await browser.close();
  server.kill();
  rmSync(join(OUT, '.frames'), { recursive: true, force: true });
}
