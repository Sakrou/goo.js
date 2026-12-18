// <goo-card>: real content with a living edge. The card's outline is a soft body used as
// a clip-path, so the edge swells toward the pointer and ripples when you press it.
// The card tilts on springs and its gloss follows the light.

import { GooElement, define } from '../core/element.js';
import { SoftBody } from '../core/softbody.js';
import { EdgeDrips } from '../core/edgedrips.js';
import { Spring } from '../core/spring.js';

const INSET = 9;
// Room drawn around the card: the body paints PAD px past the host on every side, so a swelling
// edge is never cut flat by its own box (the clip-path decides what shows).
const PAD = 28;

export class GooCard extends GooElement {
  static attrs = ['radius', 'tilt'];

  setup() {
    this.root.innerHTML = `<style>
:host{position:relative;display:flow-root;perspective:900px;isolation:isolate;-webkit-tap-highlight-color:transparent}
.body{position:relative;height:calc(100% + ${PAD * 2}px);margin:-${PAD}px;box-sizing:border-box;padding:calc(1.3em + ${INSET + PAD}px);
  background:var(--goo-surface,var(--goo-color,#FF168D));color:var(--goo-ink,#09090B);will-change:transform,clip-path;
  transform-origin:50% 50%}
.gloss{position:absolute;inset:0;pointer-events:none;
  background:radial-gradient(150px 115px at var(--gx,30%) var(--gy,18%),rgba(255,226,241,.24),rgba(255,214,236,.1) 45%,rgba(255,214,236,0)),
  radial-gradient(90% 70% at 70% 110%,rgba(0,0,0,.18),rgba(0,0,0,0) 60%)}
</style><div class="body" part="body"><slot></slot><span class="gloss" part="gloss"></span></div>`;
    this.el = this.root.querySelector('.body');
    this.body = new SoftBody(72);
    this.edge = new EdgeDrips(this.root, { every: [1.4, 3], max: 2 });
    this.body.squash = [1.012, 0.975];
    this.body.dent = 10;
    this.body.plop = 35;
    this.rx = new Spring(0);
    this.ry = new Spring(0);
    this.light = [0.3, 0.18];
    this.glow = [0.3, 0.18]; // the sheen eases toward the light instead of jumping to the pointer
    const p = this.body.pointer;
    this.addEventListener('pointerenter', (e) => {
      p.t = 0;
      this.track(e, p, PAD, PAD);
      p.near = true;
      this.wake();
    });
    this.addEventListener('pointermove', (e) => {
      this.track(e, p, PAD, PAD);
      const tilt = parseFloat(this.getAttribute('tilt'));
      const deg = Number.isFinite(tilt) ? tilt : 7;
      const u = (p.x - PAD) / this.w - 0.5, v = (p.y - PAD) / this.h - 0.5;
      this.ry.target = u * deg * Math.min(1.5, this.mat.stick);
      this.rx.target = -v * deg * Math.min(1.5, this.mat.stick);
      this.light = [u + 0.5, v + 0.5];
      this.wake();
    });
    this.addEventListener('pointerleave', () => {
      p.near = false;
      this.rx.target = this.ry.target = 0;
      this.light = [0.3, 0.18];
      this.wake();
    });
    this.addEventListener('pointerdown', (e) => {
      if (e.button) return;
      this.body.press(true);
      this.wake();
    });
    const up = () => p.down && (this.body.press(false), this.wake());
    this.addEventListener('pointerup', up);
    this.addEventListener('pointercancel', up);
  }

  changed() {
    this.layout();
  }

  layout() {
    const w = this.offsetWidth, h = this.offsetHeight;
    if (!w || !h) return;
    this.w = w;
    this.h = h;
    const r = parseFloat(this.getAttribute('radius'));
    this.body.reach = Math.max(90, Math.min(w, h) * 0.6);
    this.body.bulge = INSET - 1;
    this.body.shape(w - INSET * 2, h - INSET * 2, Number.isFinite(r) ? r : 26, w / 2 + PAD, h / 2 + PAD);
    this.edge.resize(w, h, 0);
  }

  step(dt) {
    const m = this.mat;
    const b = this.body;
    b.step(dt, m);
    this.edge.step(dt, b.pointer.near, { cx: b.center.x - PAD, bottom: b.center.y - PAD + ((this.h - INSET * 2) / 2) * b.sy.x, w: (this.w - INSET * 2) * 0.8, vx: b.center.vx });
    this.rx.step(dt, m, m.tension * 0.5, m.damping * 0.9);
    this.ry.step(dt, m, m.tension * 0.5, m.damping * 0.9);
    const k = 1 - Math.exp(-dt * 9);
    this.glow[0] += (this.light[0] - this.glow[0]) * k;
    this.glow[1] += (this.light[1] - this.glow[1]) * k;
  }

  render() {
    if (!this.w) return;
    const b = this.body;
    this.edge.render(this.pal);
    this.el.style.clipPath = `path('${b.path()}')`;
    this.el.style.transform = `rotateX(${this.rx.x.toFixed(3)}deg) rotateY(${this.ry.x.toFixed(3)}deg) scale(${b.sx.x.toFixed(4)},${b.sy.x.toFixed(4)})`;
    // Light in host coordinates, mapped onto the body (which is PAD px larger on every side).
    this.el.style.setProperty('--gx', (PAD + this.glow[0] * this.w).toFixed(1) + 'px');
    this.el.style.setProperty('--gy', (PAD + this.glow[1] * this.h).toFixed(1) + 'px');
  }

  settled() {
    return this.body.settled() && !this.edge.busy && this.rx.rest() && this.ry.rest()
      && Math.abs(this.light[0] - this.glow[0]) + Math.abs(this.light[1] - this.glow[1]) < 0.002;
  }
}

define('goo-card', GooCard);
