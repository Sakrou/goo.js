// goo.transition(): a curtain of goo pours over the screen, you swap the content while it
// is covered, then it slides off. Each column is a viscous mass falling under gravity,
// coupled to its neighbours by surface tension, so the drips race each other unevenly.

import { ticker } from './core/ticker.js';
import { readPalette, parseColor, rgba, mix } from './core/color.js';
import { prefersReducedMotion } from './core/materials.js';

const KEY = 'goo-transition';

/**
 * transition({ onCover, color, viscosity }) -> Promise
 *   onCover   called once the screen is fully covered (await it to swap content)
 *   color     any CSS color, defaults to --goo-color on <html>
 *   viscosity 0.5 runny ... 2 thick, default 1
 */
export function transition(opts = {}) {
  return run({ ...opts, phase: 'cover' });
}

/** Start fully covered and slide off. Used after a page load. */
export function reveal(opts = {}) {
  return run({ ...opts, phase: 'reveal' });
}

/**
 * Intercept links and pour goo between pages.
 * transition.links('a[data-goo]'). Call it on every page: it also plays the reveal.
 */
transition.links = function links(selector = 'a[data-goo-transition]', opts = {}) {
  const stored = sessionStorage.getItem(KEY);
  if (stored) {
    sessionStorage.removeItem(KEY);
    reveal({ ...opts, color: opts.color || stored });
  }
  document.addEventListener('click', (e) => {
    const a = e.target.closest?.(selector);
    if (!a || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    if (a.target && a.target !== '_self') return;
    const url = new URL(a.href, location.href);
    if (url.origin !== location.origin) return;
    e.preventDefault();
    transition({
      ...opts,
      onCover: () => {
        sessionStorage.setItem(KEY, opts.color || readPalette(document.documentElement).css.color);
        location.href = url.href;
        return new Promise(() => {}); // stay covered until the next page takes over
      },
    });
  });
};
transition.reveal = reveal;

function run({ phase, onCover, color, viscosity = 1, zIndex = 2147483600 }) {
  return new Promise((resolve) => {
    const pal = readPalette(document.documentElement);
    if (color) pal.color = parseColor(color);
    const W = innerWidth, H = innerHeight;
    if (prefersReducedMotion()) {
      // No pouring: a plain cut through the color.
      const veil = document.createElement('div');
      veil.style.cssText = `position:fixed;inset:0;z-index:${zIndex};background:${rgba(pal.color)}`;
      document.body.append(veil);
      Promise.resolve(phase === 'cover' ? onCover?.() : 0).then(() => (veil.remove(), resolve()));
      return;
    }
    const canvas = document.createElement('canvas');
    const dpr = Math.min(devicePixelRatio || 1, 2);
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    canvas.style.cssText = `position:fixed;inset:0;width:100vw;height:100vh;z-index:${zIndex};pointer-events:auto;touch-action:none`;
    document.body.append(canvas);
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const n = Math.max(6, Math.ceil(W / 54) + 1);
    const cw = W / (n - 1);
    const cols = Array.from({ length: n }, (_, i) => ({
      x: i * cw,
      tip: phase === 'reveal' ? H + 90 : -40,
      tv: 0,
      top: 0,
      pv: 0,
      mass: 0.7 + Math.random() * 0.8,
      visc: (1.6 + Math.random() * 1.8) * viscosity,
      delay: Math.random() * 0.16 + Math.abs(i - n / 2) / n * 0.08,
      bulb: 0.5 + Math.random() * 0.5,
    }));
    let stage = phase === 'reveal' ? 'drain' : 'pour';
    let t = 0;

    const sim = {
      visible: true,
      step(dt) {
        t += dt;
        const g = 5200;
        for (let i = 0; i < n; i++) {
          const c = cols[i];
          if (t < c.delay) continue;
          const l = cols[Math.max(0, i - 1)], r = cols[Math.min(n - 1, i + 1)];
          if (stage === 'pour') {
            const tension = ((l.tip + r.tip) / 2 - c.tip) * 26;
            c.tv += ((g + tension) / c.mass - c.visc * c.tv) * dt;
            c.tip += c.tv * dt;
          } else if (stage === 'drain') {
            const tension = ((l.top + r.top) / 2 - c.top) * 26;
            c.pv += ((g * 1.1 + tension) / c.mass - c.visc * 0.8 * c.pv) * dt;
            c.top += c.pv * dt;
            c.tip = Math.max(c.tip, c.top + 40) + c.pv * dt * 0.6;
          }
        }
        if (stage === 'pour' && cols.every((c) => c.tip > H + 60)) {
          stage = 'hold';
          Promise.resolve(onCover?.()).then(() => {
            stage = 'drain';
            t = 0;
            for (const c of cols) c.delay = Math.random() * 0.12;
            ticker.wake(sim);
          });
        }
      },
      render() {
        ctx.clearRect(0, 0, W, H);
        const body = ctx.createLinearGradient(0, 0, 0, H);
        body.addColorStop(0, rgba(mix(pal.color, pal.light, 0.15)));
        body.addColorStop(1, rgba(pal.deep));
        const tips = cols.map((c) => [c.x, c.tip]);
        const tops = cols.map((c) => [c.x, c.top]);
        const p = new Path2D();
        p.moveTo(-10, tops[0][1]);
        curve(p, [[-10, tops[0][1]], ...tops, [W + 10, tops[n - 1][1]]], false);
        p.lineTo(W + 10, tips[n - 1][1]);
        curve(p, [[W + 10, tips[n - 1][1]], ...tips.slice().reverse(), [-10, tips[0][1]]], false);
        p.closePath();
        ctx.fillStyle = body;
        ctx.fill(p);
        // Drip bulbs, only on the columns running ahead of their neighbours.
        for (let i = 0; i < n; i++) {
          const c = cols[i], l = cols[Math.max(0, i - 1)], rr = cols[Math.min(n - 1, i + 1)];
          if (c.tip < 0 || c.tip - c.top < 30 || c.tip < (l.tip + rr.tip) / 2 + 8) continue;
          const r = cw * 0.36 * c.bulb;
          ctx.beginPath();
          ctx.arc(c.x, c.tip - r * 0.4, r, 0, Math.PI * 2);
          ctx.fill();
        }
        // Gloss along the leading edge.
        ctx.save();
        ctx.clip(p);
        ctx.strokeStyle = rgba(pal.light, 0.55);
        ctx.lineWidth = 5;
        ctx.filter = 'blur(3px)';
        const gl = new Path2D();
        gl.moveTo(-10, tips[0][1] - 16);
        curve(gl, [[-10, tips[0][1] - 16], ...tips.map(([x, y]) => [x, y - 16]), [W + 10, tips[n - 1][1] - 16]], false);
        ctx.stroke(gl);
        ctx.restore();
      },
      settled() {
        if (stage === 'drain' && cols.every((c) => c.top > H + 120)) {
          ticker.remove(sim);
          canvas.remove();
          resolve();
          return true;
        }
        return stage === 'hold';
      },
    };
    ticker.add(sim);
  });
}

// Catmull-Rom through pts, starting from the current point pts[0].
function curve(p, pts) {
  for (let i = 0; i < pts.length - 1; i++) {
    const [x0, y0] = pts[Math.max(0, i - 1)], [x1, y1] = pts[i], [x2, y2] = pts[i + 1];
    const [x3, y3] = pts[Math.min(pts.length - 1, i + 2)];
    p.bezierCurveTo(x1 + (x2 - x0) / 6, y1 + (y2 - y0) / 6, x2 - (x3 - x1) / 6, y2 - (y3 - y1) / 6, x2, y2);
  }
}
