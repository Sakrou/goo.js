// <goo-nav>: wrap your links, a living drop of goo marks the current one.
//
// Built like the GLUTAMATE header: plain shapes (a drop, three trailing droplets, hanging
// drops and their necks) melted together by an SVG "goo" filter (blur + alpha threshold),
// filled with a liquid chrome texture under a pink veil.
//
// Physics: the drop rides springs, stretches and flattens with speed, grows a snout on the
// leading side and squashes at the back, trembles like jelly when it stops and breathes at
// rest. Droplets trail it and sag under gravity. Drops bead under it, hang by a neck that
// pinches, then fall; a brusque move rips them off. It starts from where the previous page
// left it, so the trip shows between pages.

import { GooElement, define } from '../core/element.js';
import { prefersReducedMotion } from '../core/materials.js';
import { liquidTexture } from '../core/texture.js';

const rnd = (a, b) => a + Math.random() * (b - a);
let uid = 0;

export class GooNav extends GooElement {
  static attrs = ['no-hover', 'no-drip', 'still', 'texture'];

  setup() {
    const id = 'goo-nav-f' + uid++;
    this.root.innerHTML = `<style>
:host{position:relative;display:inline-flex;align-items:center;gap:2px;padding:5px;isolation:isolate;
  --goo-veil:rgba(255,128,196,.8)}
svg{position:absolute;width:0;height:0}
.goo{position:absolute;inset:0;filter:url(#${id});pointer-events:none;z-index:-1}
.goo i{position:absolute;left:0;top:0;display:block;will-change:transform;
  background:linear-gradient(var(--goo-veil),var(--goo-veil)),var(--goo-texture,var(--goo-color,#FF168D)) center/420px auto}
.goo .blob,.goo .tail{border-radius:999px}
.goo .tail{background-position:0 0,40% 50%}
.goo .drip{border-radius:50% 50% 50% 50%/42% 42% 58% 58%;transform-origin:50% 30%}
.goo .neck{border-radius:40% 40% 999px 999px}
::slotted(*){position:relative;padding:.62em 1.15em;border-radius:99px;color:inherit;text-decoration:none;
  white-space:nowrap;transition:color .15s;outline:none}
::slotted([data-goo-on]){color:var(--goo-ink,#09090B)}
::slotted(:focus-visible){box-shadow:0 0 0 2px var(--goo-light,#F5A5D1)}
</style><svg aria-hidden="true" focusable="false"><filter id="${id}" x="-20%" y="-50%" width="140%" height="420%" color-interpolation-filters="sRGB">
<feGaussianBlur in="SourceGraphic" stdDeviation="6.5" result="b"/>
<feColorMatrix in="b" mode="matrix" values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 19 -8" result="g"/>
<feBlend in="SourceGraphic" in2="g"/></filter></svg>
<div class="goo" part="goo" aria-hidden="true"><i class="tail"></i><i class="tail"></i><i class="tail"></i><i class="blob"></i></div><slot></slot>`;
    this.layer = this.root.querySelector('.goo');
    this.P = this.layer.querySelector('.blob');
    this.tails = [...this.layer.querySelectorAll('.tail')];
    this.s = { x: 0, vx: 0, w: 0, vw: 0, sy: 1, vsy: 0 };
    this.tl = this.tails.map(() => ({ x: 0, y: 0, vx: 0, vy: 0 }));
    this.drops = [];
    this.B = { cx: 0, cy: 0, w: 0, h: 0, vx: 0 };
    this.t = Math.random() * 100;
    this.wait = 0.9;
    this.T = null;
    this.addEventListener('pointerover', (e) => {
      if (this.hasAttribute('no-hover')) return;
      const a = this.item(e.target);
      if (a) this.moveTo(a);
    });
    this.addEventListener('pointerleave', () => this.moveTo(this.active()));
    this.addEventListener('focusin', (e) => {
      const a = this.item(e.target);
      if (a) this.moveTo(a);
    });
    this.addEventListener('focusout', (e) => !this.contains(e.relatedTarget) && this.moveTo(this.active()));
    this.addEventListener('click', (e) => {
      const a = this.item(e.target);
      if (a) this.select(a);
    });
    this.root.querySelector('slot').addEventListener('slotchange', () => this.layout());
    this._store = () => this.store();
  }

  connectedCallback() {
    super.connectedCallback();
    addEventListener('pagehide', this._store);
    this.texture();
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    removeEventListener('pagehide', this._store);
  }

  changed(name) {
    if (name === 'texture') this.texture();
  }

  /** texture="none": plain color. A --goo-texture set in CSS wins over the generated one. */
  texture() {
    if (this.getAttribute('texture') === 'none') return this.layer.style.setProperty('--goo-texture', 'none');
    this.layer.style.removeProperty('--goo-texture');
    if (getComputedStyle(this).getPropertyValue('--goo-texture').trim()) return;
    liquidTexture().then((url) => this.getAttribute('texture') !== 'none' && this.layer.style.setProperty('--goo-texture', `url(${url})`));
  }

  get key() {
    return 'goo-nav:' + (this.id || 'default');
  }

  store() {
    try {
      sessionStorage.setItem(this.key, JSON.stringify({ x: this.s.x, w: this.s.w }));
    } catch {}
  }

  item(t) {
    while (t && t.parentElement !== this) t = t.parentElement;
    return t || null;
  }

  items() {
    return [...this.children].filter((c) => c.offsetWidth);
  }

  active() {
    const it = this.items();
    return it.find((a) => a.matches('[data-goo-active],[aria-current=page],.active')) || it[0];
  }

  /** Make an item the current one. */
  select(a) {
    for (const c of this.children) c.removeAttribute('data-goo-active');
    a.setAttribute('data-goo-active', '');
    this.moveTo(a);
    this.store();
    this.dispatchEvent(new CustomEvent('goo-select', { detail: { item: a, index: this.items().indexOf(a) }, bubbles: true }));
  }

  moveTo(a) {
    if (!a || !this.w) return;
    this.target = a;
    this.T = { x: a.offsetLeft, y: a.offsetTop, w: a.offsetWidth, h: a.offsetHeight };
    this.wake();
  }

  layout() {
    const w = this.offsetWidth, h = this.offsetHeight;
    if (!w || !h) return;
    const first = !this.w;
    this.w = w;
    this.h = h;
    this.centers = this.items().map((l) => [l, l.offsetLeft + l.offsetWidth / 2]);
    this.moveTo(this.target?.isConnected ? this.target : this.active());
    if (first && this.T) {
      const s = this.s, T = this.T;
      let from = null;
      try {
        from = JSON.parse(sessionStorage.getItem(this.key) || 'null');
      } catch {}
      if (prefersReducedMotion()) from = null;
      s.x = from ? from.x : T.x;
      s.w = from ? from.w : T.w;
      s.sy = 1;
      for (const t of this.tl) (t.x = s.x + s.w / 2), (t.y = T.y + T.h / 2), (t.vx = t.vy = 0);
    }
  }

  // ---- Physics ---------------------------------------------------------------------------

  step(dt) {
    const T = this.T;
    if (!T) return;
    const m = this.mat, s = this.s;
    // The reference numbers are the GLUTAMATE header, which is the gel material.
    const kk = m.tension / 260, cc = m.damping / 14, im = 1 / m.mass;
    this.t += dt;
    if (prefersReducedMotion()) {
      s.x = T.x; s.w = T.w; s.sy = 1; s.vx = s.vw = s.vsy = 0;
      for (const t of this.tl) (t.x = s.x + s.w / 2), (t.y = T.y + T.h / 2), (t.vx = t.vy = 0);
      for (const d of this.drops) d.el.remove(), d.neck.remove();
      this.drops.length = 0;
      return;
    }
    // Main spring, a bit underdamped: it overshoots and comes back (soft bounce).
    s.vx += (150 * kk * (T.x - s.x) - 15 * cc * s.vx) * im * dt;
    s.x += s.vx * dt;
    s.vw += (190 * kk * (T.w - s.w) - 18 * cc * s.vw) * im * dt;
    s.w += s.vw * dt;
    // Jelly: the faster it goes, the more it stretches. Barely damped, so it trembles when it stops.
    const speed = Math.min(Math.abs(s.vx) / 1900, 0.55);
    s.vsy += (320 * kk * (1 - speed * 0.6 - s.sy) - 6.5 * cc * s.vsy) * im * dt;
    s.sy += s.vsy * dt;
    // Trail: each droplet follows the centre on a softer spring, and sags a little (gravity).
    const cx = s.x + s.w / 2, cy = T.y + T.h / 2;
    const kT = [240, 160, 110], cT = [19, 16, 13];
    this.tl.forEach((t, i) => {
      const droop = Math.min(Math.abs(t.vx) / 160, 7);
      t.vx += (kT[i] * kk * (cx - t.x) - cT[i] * cc * t.vx) * dt;
      t.x += t.vx * dt;
      t.vy += (kT[i] * kk * (cy + droop - t.y) - cT[i] * cc * t.vy) * dt;
      t.y += t.vy * dt;
    });
    this.stepDrops(dt);
  }

  addDrop() {
    const B = this.B;
    if (this.drops.length > 2) return;
    const el = document.createElement('i'), neck = document.createElement('i');
    el.className = 'drip';
    neck.className = 'neck';
    this.layer.append(neck, el);
    el.style.borderRadius = `${rnd(42, 58)}% ${rnd(42, 58)}% ${rnd(44, 56)}% ${rnd(44, 56)}% / ${rnd(36, 48)}% ${rnd(36, 48)}% ${rnd(52, 64)}% ${rnd(52, 64)}%`;
    const u = rnd(-0.32, 0.32);
    this.drops.push({ el, neck, u, x: B.cx + u * B.w, vx: 0, L: 0, vL: 0, y: 0, vy: 0, r: 2, rMax: rnd(5.5, 8), neckL: 0, fall: false, a: 1, tw: rnd(-0.25, 0.25) });
  }

  stepDrops(dt) {
    const B = this.B;
    if (!this.hasAttribute('no-drip') && !this.hasAttribute('still')) {
      this.wait -= dt;
      if (this.wait <= 0) {
        this.wait = rnd(1.6, 3.8);
        if (B.w) this.addDrop();
      }
    }
    const bottom = B.cy + B.h / 2;
    for (let i = this.drops.length - 1; i >= 0; i--) {
      const d = this.drops[i];
      if (!d.fall) {
        // Hanging: the anchor follows the drop, the bead lags behind it (soft inertia).
        const ax = B.cx + d.u * B.w * 0.8;
        d.vx += (95 * (ax - d.x) - 8 * d.vx) * dt;
        d.x += d.vx * dt;
        d.r = Math.min(d.rMax, d.r + dt * 3.2);
        const Lt = d.r * 0.9 + (d.r / d.rMax) ** 3 * 13;
        d.vL += (60 * (Lt - d.L) - 5 * d.vL) * dt;
        d.L += d.vL * dt;
        d.y = bottom + d.L - d.r * 0.6;
        // Too heavy, or ripped off by a brusque move: it lets go.
        if ((d.r >= d.rMax && d.L > Lt - 0.6 && Math.random() < dt * 2.5) || Math.abs(d.x - ax) > 16) {
          d.fall = true;
          d.vy = Math.max(d.vL, 20);
          d.vx = d.vx * 0.6 + B.vx * 0.15;
          d.neckL = d.L;
        }
      } else {
        d.vy += 1500 * dt;
        d.y += d.vy * dt;
        d.vx *= 1 - 2 * dt;
        d.x += d.vx * dt;
        d.neckL += (0 - d.neckL) * Math.min(1, dt * 18);
        d.a = Math.max(0, 1 - (d.y - bottom) / 95);
        if (d.a <= 0) {
          d.el.remove();
          d.neck.remove();
          this.drops.splice(i, 1);
        }
      }
    }
  }

  // ---- Paint -----------------------------------------------------------------------------

  render() {
    const T = this.T;
    if (!T) return;
    // Resting and breathing: half the frames are enough.
    if (this.lazy && (this._skip = !this._skip)) return;
    const s = this.s, B = this.B, P = this.P;
    const stretch = 1 + (1 - s.sy) * 1.3;
    const w = s.w * stretch, h = T.h * s.sy;
    const cx = s.x + s.w / 2, cy = T.y + T.h / 2;
    B.cx = cx; B.cy = cy; B.w = w; B.h = h; B.vx = s.vx;
    this.paintDrops();
    P.style.width = w + 'px';
    P.style.height = h + 'px';
    P.style.transform = `translate(${cx - w / 2}px, ${cy - h / 2}px)`;
    // A drop, not a pill: the front grows a snout, the back squashes, and the trembling
    // jelly (sy) twists the corners diagonally.
    const v = Math.max(-1, Math.min(1, s.vx / 1300)), av = Math.abs(v);
    const r0 = h / 2, wob = Math.max(-0.35, Math.min(0.35, (s.sy - 1) * 3.5 + s.vsy * 0.012));
    const lead = r0 * (1 + 1.1 * av), trail = r0 * (1 - 0.35 * av);
    const rL = Math.min(w / 2, v > 0 ? trail : lead), rR = Math.min(w / 2, v > 0 ? lead : trail);
    // Constant breathing, the same at rest and in motion: no jump when a drop is born.
    const still = this.hasAttribute('still');
    const n = (i) => (still ? 0 : 0.13 * (Math.sin(this.t * (0.9 + i * 0.37) + i * 1.7) * 0.6 + Math.sin(this.t * (1.6 + i * 0.23) + i * 4.1) * 0.4));
    P.style.borderRadius = `${rL * (1 + wob + n(0))}px ${rR * (1 - wob + n(1))}px ${rR * (1 + wob + n(2))}px ${rL * (1 - wob + n(3))}px / ${r0 * (1 - wob * 0.6 + n(4))}px ${r0 * (1 + wob * 0.6 + n(5))}px ${r0 * (1 - wob * 0.6 + n(6))}px ${r0 * (1 + wob * 0.6 + n(7))}px`;
    // Text turns ink only once the drop really covers it.
    for (const [l, c] of this.centers || []) l.toggleAttribute('data-goo-on', Math.abs(c - cx) < w / 2 - 6);
    const dT = [0.78, 0.6, 0.44];
    this.tails.forEach((el, i) => {
      const d = T.h * dT[i], t = this.tl[i];
      el.style.width = el.style.height = d + 'px';
      el.style.transform = `translate(${t.x - d / 2}px, ${t.y - d / 2}px)`;
    });
  }

  paintDrops() {
    const B = this.B, bottom = B.cy + B.h / 2;
    for (const d of this.drops) {
      const sy = d.fall ? 1 + Math.min(d.vy / 900, 0.7) : 1 + d.L / 40, sx = 1 / Math.sqrt(sy);
      const D = d.r * 2;
      d.el.style.width = d.el.style.height = D + 'px';
      d.el.style.opacity = d.a;
      d.el.style.transform = `translate(${d.x - d.r}px, ${d.y - d.r}px) rotate(${(d.tw + d.vx / 400).toFixed(3)}rad) scale(${sx}, ${sy})`;
      // The neck: thin when the drop hangs far, it pulls back into the drop after the fall.
      const len = d.fall ? d.neckL : d.L, nw = Math.max(2, d.r * 1.5 * (1 - len / 26));
      const nx = d.fall ? B.cx + d.u * B.w * 0.8 : d.x;
      d.neck.style.width = nw + 'px';
      d.neck.style.height = Math.max(0, len + 4) + 'px';
      d.neck.style.transform = `translate(${nx - nw / 2}px, ${bottom - 6}px)`;
    }
  }

  // Alive by default: it breathes and drips like a real drop. `still` lets it sleep.
  settled() {
    if (!this.T) return true;
    const s = this.s, T = this.T;
    const rest =
      !this.drops.length && Math.abs(T.x - s.x) < 0.3 && Math.abs(s.vx) < 2 && Math.abs(T.w - s.w) < 0.3 &&
      Math.abs(s.vsy) < 0.02 && Math.abs(1 - s.sy) < 0.004 &&
      this.tl.every((t) => Math.abs(t.vx) < 2 && Math.abs(s.x + s.w / 2 - t.x) < 0.6);
    if (rest && !this.lazy) this.store();
    this.lazy = rest;
    if (this.hasAttribute('still') || prefersReducedMotion()) return rest;
    return false;
  }
}

define('goo-nav', GooNav);
