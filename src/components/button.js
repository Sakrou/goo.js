// <goo-button>: a soft-body button. Swells toward the pointer, gets dragged by its motion,
// squashes on press and jiggles back on release.

import { GooElement, define, canvasCtx } from '../core/element.js';
import { SoftBody } from '../core/softbody.js';
import { EdgeDrips } from '../core/edgedrips.js';
import { drawPuffy } from '../core/puffy.js';
import { rgba } from '../core/color.js';

const PAD = 26;

export class GooButton extends GooElement {
  static attrs = ['radius', 'disabled', 'href'];
  static formAssociated = true;

  setup() {
    this.internals = this.attachInternals?.();
    this.root.innerHTML = `<style>
:host{position:relative;display:inline-grid;place-items:center;padding:.85em 1.55em;min-height:2.9em;box-sizing:border-box;
  color:var(--goo-ink,#09090B);font:inherit;font-weight:650;line-height:1;cursor:pointer;user-select:none;
  -webkit-user-select:none;-webkit-tap-highlight-color:transparent;touch-action:manipulation;outline:none;isolation:isolate}
:host([disabled]){opacity:.45;pointer-events:none}
canvas{position:absolute;left:-${PAD}px;top:-${PAD}px;pointer-events:none;z-index:-1}
.label{display:inline-flex;align-items:center;gap:.5em;white-space:nowrap;will-change:transform}
</style><canvas part="goo"></canvas><span class="label" part="label"><slot></slot></span>`;
    this.canvas = this.root.querySelector('canvas');
    this.label = this.root.querySelector('.label');
    this.body = new SoftBody(56);
    this.edge = new EdgeDrips(this.root);
    this.light = [0, 0];
    if (!this.hasAttribute('tabindex')) this.tabIndex = 0;
    if (!this.hasAttribute('role')) this.setAttribute('role', this.hasAttribute('href') ? 'link' : 'button');

    const p = this.body.pointer;
    this.addEventListener('pointerenter', (e) => {
      p.t = 0;
      this.track(e, p, PAD, PAD);
      p.near = true;
      this.wake();
    });
    this.addEventListener('pointermove', (e) => {
      this.track(e, p, PAD, PAD);
      this.light = [(p.x - PAD) / this.w - 0.5, (p.y - PAD) / this.h - 0.5];
      this.wake();
    });
    this.addEventListener('pointerleave', () => {
      p.near = false;
      this.light = [0, 0];
      this.wake();
    });
    this.addEventListener('pointerdown', (e) => {
      if (e.button) return;
      this.setPointerCapture?.(e.pointerId);
      this.body.press(true);
      this.wake();
    });
    const up = () => {
      if (!p.down) return;
      this.body.press(false);
      this.wake();
    };
    this.addEventListener('pointerup', up);
    this.addEventListener('pointercancel', up);
    this.addEventListener('keydown', (e) => {
      if (e.repeat || (e.key !== 'Enter' && e.key !== ' ')) return;
      e.preventDefault();
      this.body.press(true);
      this.wake();
    });
    this.addEventListener('keyup', (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      up();
      this.click();
    });
    this.addEventListener('focus', () => this.wake());
    this.addEventListener('blur', () => this.wake());
    this.addEventListener('click', () => {
      if (this.hasAttribute('disabled')) return;
      const href = this.getAttribute('href');
      if (href) return void (location.href = href);
      const form = this.internals?.form;
      if (!form) return;
      const type = this.getAttribute('type') || 'submit';
      if (type === 'submit') form.requestSubmit();
      else if (type === 'reset') form.reset();
    });
  }

  changed(name) {
    if (name === 'radius') this.layout();
    if (name === 'disabled') this.setAttribute('aria-disabled', this.hasAttribute('disabled'));
  }

  layout() {
    const w = this.offsetWidth, h = this.offsetHeight;
    if (!w || !h) return;
    this.w = w;
    this.h = h;
    this.ctx = canvasCtx(this.canvas, w + PAD * 2, h + PAD * 2);
    const r = parseFloat(this.getAttribute('radius'));
    this.body.reach = Math.max(60, Math.min(w, h) * 1.6);
    this.body.bulge = Math.min(10, h * 0.2);
    this.body.shape(w, h, Number.isFinite(r) ? r : h * 0.42, PAD + w / 2, PAD + h / 2);
    this.edge.resize(w, h, PAD);
  }

  step(dt) {
    const b = this.body;
    b.step(dt, this.mat);
    this.edge.step(dt, b.pointer.near, { cx: b.center.x - PAD, bottom: b.center.y - PAD + (this.h / 2) * b.sy.x, w: this.w * 0.8, vx: b.center.vx });
  }

  render() {
    const ctx = this.ctx;
    if (!ctx) return;
    const b = this.body;
    ctx.clearRect(0, 0, this.w + PAD * 2, this.h + PAD * 2);
    const path = b.path(new Path2D());
    if (this.matches(':focus-visible')) {
      ctx.lineWidth = 7;
      ctx.lineJoin = 'round';
      ctx.strokeStyle = rgba(this.pal.light);
      ctx.stroke(path);
    }
    this.edge.render(this.pal);
    drawPuffy(ctx, path, this.pal, { x: PAD, y: PAD, w: this.w, h: this.h }, this.light);
    const dx = b.center.x - (PAD + this.w / 2), dy = b.center.y - (PAD + this.h / 2);
    this.label.style.transform = `translate(${dx.toFixed(2)}px,${dy.toFixed(2)}px) scale(${b.sx.x.toFixed(4)},${b.sy.x.toFixed(4)})`;
  }

  settled() {
    return this.body.settled() && !this.edge.busy;
  }
}

define('goo-button', GooButton);
