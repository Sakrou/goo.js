// <goo-blob>: a lump of glossy goo made of metaballs on springs.
// It reaches toward the pointer, a bit of it follows the cursor and pinches off.
// Grab it and pull: the piece stretches, necks, snaps when pulled too far, and flies home.
// A tap splashes it; it pulls itself back together. Drops bead under it and fall.
// The goo is drawn on a canvas larger than the element: it never gets cut at the edges.

import { GooElement, define } from '../core/element.js';
import { Field } from '../core/field.js';
import { GLField } from '../core/glfield.js';
import { Spring, Spring2 } from '../core/spring.js';
import { Droplets } from '../core/droplets.js';
import { prefersReducedMotion } from '../core/materials.js';

const sm = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));

export class GooBlob extends GooElement {
  static attrs = ['count', 'idle', 'shading'];

  setup() {
    this.root.innerHTML = `<style>
:host{position:relative;display:block;width:320px;height:320px;touch-action:none;cursor:grab;-webkit-tap-highlight-color:transparent}
:host(:active){cursor:grabbing}
canvas{position:absolute;left:0;top:0;pointer-events:none}
</style><canvas part="goo"></canvas>`;
    // A real 3D surface on the GPU when it can; the Canvas 2D gel otherwise, or with shading="gel".
    const cv = this.root.querySelector('canvas');
    this.gl = this.getAttribute('shading') === 'gel' ? null : GLField.create(cv);
    this.field = this.gl || new Field(cv);
    this.balls = [];
    this.probe = { s: new Spring2(), r: new Spring(0) };
    this.ptr = { x: 0, y: 0, in: false };
    this.t = Math.random() * 100;
    this.drips = new Droplets({ max: 2, every: [2.2, 4.5] });
    // The pointer is followed outside the element too: the goo reaches for it.
    this._move = (e) => this.move(e);
    this._out = (e) => !e.relatedTarget && ((this.ptr.in = false), this.wake());
    this.addEventListener('pointerdown', (e) => {
      if (e.button) return;
      this.move(e);
      this.setPointerCapture(e.pointerId);
      this.down = { x: this.ptr.x, y: this.ptr.y, t: performance.now() };
      let best = null, bd = Infinity;
      for (const b of this.balls) {
        const d = Math.hypot(b.s.x - this.ptr.x, b.s.y - this.ptr.y) - b.r;
        if (d < bd) (bd = d), (best = b);
      }
      if (best && bd < this.R * 0.3) this.grab = best;
      this.wake();
    });
    const up = () => {
      if (!this.down) return;
      const moved = Math.hypot(this.ptr.x - this.down.x, this.ptr.y - this.down.y);
      if (moved < 6 && performance.now() - this.down.t < 350) this.splash(this.ptr.x, this.ptr.y);
      else if (this.grab) this.drip(1);
      this.grab = null;
      this.down = null;
      this.wake();
    };
    this.addEventListener('pointerup', up);
    this.addEventListener('pointercancel', up);
  }

  connectedCallback() {
    super.connectedCallback();
    addEventListener('pointermove', this._move, { passive: true });
    document.addEventListener('pointerout', this._out);
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    removeEventListener('pointermove', this._move);
    document.removeEventListener('pointerout', this._out);
  }

  changed(name) {
    if (name === 'count') this.layout();
  }

  move(e) {
    if (!this.w || e.pointerType === 'touch' && !this.down) return;
    const r = this.getBoundingClientRect();
    const x = e.clientX - r.left, y = e.clientY - r.top;
    const near = Math.hypot(x - this.w / 2, y - this.h / 2) < this.R * 3.4;
    if (!near && !this.ptr.in) return;
    this.ptr.x = x;
    this.ptr.y = y;
    this.ptr.in = near || !!this.down;
    this.wake();
  }

  /** Make n drops bead under the goo now. */
  drip(n = 1) {
    if (prefersReducedMotion()) return;
    for (let i = 0; i < n; i++) this.drips.spawn(this.anchor());
    this.wake();
  }

  // The lowest point of the goo: drops hang from there.
  anchor() {
    let low = null;
    for (const b of this.balls) if (!low || b.s.y + b.r > low.s.y + low.r) low = b;
    // Inside the surface a little, so a new bead grows out of the goo, not under it.
    return low && { cx: low.s.x, bottom: low.s.y + low.r * (this.gl ? 0.95 : 0.85), w: low.r * 1.1, vx: low.s.vx };
  }

  /** Throw the goo outward from a point. */
  splash(x = this.w / 2, y = this.h / 2, force = 1) {
    for (const b of this.balls) {
      const dx = b.s.x - x, dy = b.s.y - y, d = Math.hypot(dx, dy) || 1;
      // A push, not a blast: heavy goo barely gives.
      const k = (force * 520) / (1 + d / this.R) / Math.sqrt(this.mat.mass);
      b.s.vx += (dx / d) * k;
      b.s.vy += (dy / d) * k;
    }
    this.drip(1);
    this.wake();
  }

  layout() {
    const w = this.offsetWidth, h = this.offsetHeight;
    if (!w || !h) return;
    this.w = w;
    this.h = h;
    const R = (this.R = Math.min(w, h) * 0.3);
    // Room around the element so the goo can spill out, more below for falling drops.
    this.P = Math.ceil(Math.min(w, h) * 0.5);
    // Big blobs render at a lower resolution: the shading is smooth anyway, and it keeps
    // a hero-sized blob under ~4 ms a frame.
    if (!this.gl) this.field.quality = Math.min(1, Math.sqrt(30000 / (w * h)) / Math.min(globalThis.devicePixelRatio || 1, 1.5));
    const PB = (this.PB = this.P + Math.ceil(R * 1.4));
    this.field.resize(w + this.P * 2, h + this.P + PB);
    this.field.canvas.style.left = this.field.canvas.style.top = -this.P + 'px';
    this.drips.size = R * 0.24;
    const n = Math.max(2, Math.min(16, parseInt(this.getAttribute('count')) || 7));
    const cx = w / 2, cy = h / 2;
    const old = this.balls;
    this.balls = [];
    for (let i = 0; i < n; i++) {
      const a = (i / (n - 1)) * Math.PI * 2 + 0.4;
      const ring = i === 0 ? 0 : R * (0.56 + 0.2 * Math.sin(i * 2.3));
      const b = {
        ax: cx + Math.cos(a) * ring,
        ay: cy + Math.sin(a) * ring * 0.85,
        r: i === 0 ? R * 0.6 : R * (0.3 + 0.11 * Math.cos(i * 1.7)),
        s: old[i]?.s || new Spring2(cx, cy),
        f: [0.6 + Math.random() * 0.5, 0.5 + Math.random() * 0.5, Math.random() * 6, Math.random() * 6],
      };
      this.balls.push(b);
    }
    this.wake();
  }

  step(dt) {
    const m = this.mat, R = this.R, p = this.ptr;
    this.t += dt;
    const idle = this.hasAttribute('idle') ? R * 0.1 : 0;
    const cx = this.w / 2, cy = this.h / 2;
    const dist = Math.hypot(p.x - cx, p.y - cy);
    // The closer the pointer, the more the goo leans toward it.
    const near = p.in ? Math.max(0, 1 - (dist - R) / (R * 1.6)) : 0;
    for (const b of this.balls) {
      let tx = b.ax, ty = b.ay;
      if (idle) {
        tx += Math.sin(this.t * b.f[0] + b.f[2]) * idle;
        ty += Math.cos(this.t * b.f[1] + b.f[3]) * idle;
      }
      if (near > 0 && m.stick > 0) {
        const bd = Math.hypot(p.x - b.ax, p.y - b.ay) || 1;
        const w = near * Math.max(0, 1 - bd / (R * 2.6));
        tx += (p.x - b.ax) * w * 0.22 * m.stick;
        ty += (p.y - b.ay) * w * 0.22 * m.stick;
      }
      let k = m.tension * 0.55, c = m.damping * 0.8;
      if (b === this.grab) {
        tx = p.x;
        ty = p.y;
        // Dragged through syrup: it follows the finger with a lag, never snaps to it.
        k = m.tension * 0.35;
        c = m.damping * 1.6;
        // Pulled too far: the neck snaps and the piece flies home.
        if (Math.hypot(p.x - b.ax, p.y - b.ay) > R * 1.9 / Math.sqrt(m.stick)) (this.grab = null), this.drip(1);
      }
      b.s.set(tx, ty);
      b.s.step(dt, m, k, c);
    }
    // A probe ball under the pointer: the goo reaches out and grabs the cursor.
    // It reaches toward a far pointer, and sits under a close one.
    const reach = Math.min(dist, R * 1.08) / (dist || 1);
    const qx = cx + (p.x - cx) * reach, qy = cy + (p.y - cy) * reach;
    this.probe.s.set(qx, qy);
    if (this.probe.r.x < 0.5) this.probe.s.snap(qx, qy);
    this.probe.s.step(dt, m, m.tension * 3, m.damping * 1.5);
    this.probe.r.target = p.in && !this.grab ? R * 0.34 * near * Math.min(1.4, m.stick) : 0;
    // It swells and melts back slowly, like goo, never pops in or out.
    this.probe.r.step(dt, m, m.tension * 0.3, m.damping * 1.3);
    // Shaken goo ripples: fast pieces stir the surface, the material calms it down.
    let sp = Math.hypot(this.probe.s.vx, this.probe.s.vy) * 0.5;
    for (const b of this.balls) sp = Math.max(sp, Math.hypot(b.s.vx, b.s.vy));
    const wt = prefersReducedMotion() ? 0 : Math.min(1, sp / 700);
    this.wob = (this.wob || 0) + (wt - (this.wob || 0)) * Math.min(1, dt * (wt > (this.wob || 0) ? 10 : m.damping * 0.2));
    // The light leans toward the pointer, and glides there and back: reflections never jump.
    const lt = p.in ? [Math.max(-1, Math.min(1, (p.x / this.w - 0.5) * 1.2)), Math.max(-1, Math.min(1, (p.y / this.h - 0.5) * 1.2))] : [0, 0];
    const L = (this.lean ||= [0, 0]), lk = Math.min(1, dt * 4);
    L[0] += (lt[0] - L[0]) * lk;
    L[1] += (lt[1] - L[1]) * lk;
    this.drips.auto = this.hasAttribute('idle') && !prefersReducedMotion();
    this.drips.step(dt, this.anchor(), m, this.h + this.PB);
  }

  render() {
    if (!this.w) return;
    // Just breathing, nobody around: half the frames are plenty.
    if (this.hasAttribute('idle') && !this.ptr.in && !this.grab && !this.drips.busy && (this._skip = !this._skip)) return;
    const P = this.P;
    const prims = this.balls.map((b) => ({ x: b.s.x + P, y: b.s.y + P, r: b.r }));
    if (this.probe.r.x > 0.5) prims.push({ x: this.probe.s.x + P, y: this.probe.s.y + P, r: this.probe.r.x });
    this.drips.prims(prims, P, P);
    const light = this.lean;
    if (!this.gl) return this.field.draw(prims, this.pal, { bevel: this.R * 0.45, light });
    // A smooth union is leaner than a metaball field: balls a bit bigger, and an explicit
    // neck toward any piece pulled away, thinning as it stretches.
    let gx = 0, gy = 0;
    for (const b of this.balls) (gx += b.s.x), (gy += b.s.y);
    gx = gx / this.balls.length + P;
    gy = gy / this.balls.length + P;
    const nb = this.balls.length;
    for (let i = 0; i < nb; i++) {
      const b = this.balls[i], q = prims[i];
      q.r *= 1.12;
      // The neck grows in as the piece leaves, thins as it stretches, fades as it breaks.
      const d = Math.hypot(q.x - gx, q.y - gy), rest = this.R * 0.62;
      const k = Math.max(0, 1 - (d - rest) / (this.R * 2.2 / Math.sqrt(this.mat.stick)));
      const w = sm((d - rest) / (this.R * 0.35)) * sm(k / 0.3);
      if (w > 0.005) prims.push({ x: gx, y: gy, x2: q.x, y2: q.y, r: b.r * (0.2 + 0.45 * k), w });
    }
    if (this.probe.r.x > 0.5) {
      const q = prims[nb];
      // Grows in smoothly (no needle while tiny), attached by a neck.
      const k = Math.min(1, Math.max(0, (q.r - this.R * 0.05) / (this.R * 0.15)));
      q.r *= 1.12;
      q.w = k * k * (3 - 2 * k);
      if (q.w > 0.005) prims.push({ x: gx, y: gy, x2: q.x, y2: q.y, r: q.r * 0.6, w: q.w });
    }
    // Jelly: the candy material, tuned by the goo. High surface tension = smooth varnish
    // (honey), low = matte velvet (gum). Heavy goo has wide lazy swirls and rolls slower.
    const m = this.mat, sf = m.surface, R = this.R;
    const cx = gx, cy = gy;
    const roll = 0.6 / m.mass / R;
    this.field.draw(prims, this.pal, {
      light,
      jelly: {
        rough: Math.min(0.55, Math.max(0.06, 0.62 - sf * 0.54)),
        sheen: Math.min(1, Math.max(0.15, 1.25 - sf * 1.05)),
        clear: Math.min(1, 0.1 + sf * sf),
        size: R * (0.9 + 0.5 * m.mass),
        blend: R * 0.13,
        cx, cy,
        roll: [cy * roll + this.t * 0.04, cx * roll + this.t * 0.03],
        wobble: this.wob || 0,
        t: this.t,
        r: R,
      },
    });
  }

  settled() {
    if (this.hasAttribute('idle') || this.grab) return false;
    const L = this.lean || [0, 0];
    return !this.drips.busy && this.balls.every((b) => b.s.rest(0.05)) && this.probe.r.rest(0.05) && Math.abs(L[0]) + Math.abs(L[1]) < 0.004;
  }
}

define('goo-blob', GooBlob);
