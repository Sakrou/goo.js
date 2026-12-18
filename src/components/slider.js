// <goo-slider>: the handle is a drop that lags behind the pointer on a spring.
// Three droplets trail it on softer springs and sag a little; drops bead under the handle
// while you hold it and fall off when you yank it. The fill is a thin capsule the drop
// pulls along. With show-value, a bubble rises out of the handle with the number in it.

import { GooElement, define } from '../core/element.js';
import { Field } from '../core/field.js';
import { Spring } from '../core/spring.js';
import { Drips, Trail } from '../core/drips.js';
import { prefersReducedMotion } from '../core/materials.js';

const PX = 30, PT = 64, PB = 110;

export class GooSlider extends GooElement {
  static attrs = ['min', 'max', 'step', 'value', 'show-value', 'disabled'];
  static formAssociated = true;

  setup() {
    this.internals = this.attachInternals?.();
    this.root.innerHTML = `<style>
:host{position:relative;display:block;height:44px;min-width:120px;touch-action:none;cursor:grab;outline:none;
  -webkit-tap-highlight-color:transparent;user-select:none;-webkit-user-select:none}
:host(:active){cursor:grabbing}
:host([disabled]){opacity:.45;pointer-events:none}
.track{position:absolute;left:0;right:0;top:50%;height:6px;margin-top:-3px;border-radius:6px;
  background:var(--goo-track,rgba(242,234,240,.14))}
:host(:focus-visible) .track{box-shadow:0 0 0 2px var(--goo-light,#F5A5D1)}
canvas{position:absolute;left:-${PX}px;top:-${PT}px;pointer-events:none}
.val{position:absolute;left:0;top:0;min-width:2.4em;text-align:center;font:700 12px/1 ui-monospace,SFMono-Regular,Menlo,monospace;
  color:var(--goo-ink,#09090B);pointer-events:none;opacity:0;font-variant-numeric:tabular-nums;white-space:nowrap}
</style><div class="track" part="track"></div><canvas part="goo"></canvas><span class="val" part="value"></span>`;
    this.field = new Field(this.root.querySelector('canvas'));
    this.out = this.root.querySelector('.val');
    this.hx = new Spring(0);
    this.trail = new Trail([0.7, 0.52, 0.36]);
    this.drips = new Drips({ max: 2, every: [1.1, 2.4] });
    this.hr = new Spring(12);
    this.by = new Spring(0);
    this.ready = false;
    this.setAttribute('role', 'slider');
    if (!this.hasAttribute('tabindex')) this.tabIndex = 0;
    this._v = parseFloat(this.getAttribute('value'));
    this.hovered = false;
    this.dragging = false;

    this.addEventListener('pointerenter', () => ((this.hovered = true), this.aim()));
    this.addEventListener('pointerleave', () => ((this.hovered = false), this.aim()));
    this.addEventListener('pointerdown', (e) => {
      if (e.button) return;
      this.setPointerCapture(e.pointerId);
      this.dragging = true;
      this.focus({ preventScroll: true });
      this.fromPointer(e);
    });
    this.addEventListener('pointermove', (e) => this.dragging && this.fromPointer(e));
    const end = () => {
      if (!this.dragging) return;
      this.dragging = false;
      this.aim();
      this.emit('change');
    };
    this.addEventListener('focus', () => this.aim());
    this.addEventListener('blur', () => this.aim());
    this.addEventListener('pointerup', end);
    this.addEventListener('pointercancel', end);
    this.addEventListener('keydown', (e) => {
      const st = this.stepSize || (this.max - this.min) / 100;
      const big = (this.max - this.min) / 10;
      const map = { ArrowRight: st, ArrowUp: st, ArrowLeft: -st, ArrowDown: -st, PageUp: big, PageDown: -big };
      let v = this.value;
      if (e.key in map) v += map[e.key];
      else if (e.key === 'Home') v = this.min;
      else if (e.key === 'End') v = this.max;
      else return;
      e.preventDefault();
      this.value = v;
      this.emit('input');
      this.emit('change');
    });
  }

  get min() {
    return parseFloat(this.getAttribute('min')) || 0;
  }
  get max() {
    const v = parseFloat(this.getAttribute('max'));
    return Number.isFinite(v) ? v : 100;
  }
  get stepSize() {
    return parseFloat(this.getAttribute('step')) || 0;
  }
  get value() {
    const v = Number.isFinite(this._v) ? this._v : (this.min + this.max) / 2;
    return this.clampValue(v);
  }
  set value(v) {
    this._v = this.clampValue(+v);
    this.sync();
  }

  clampValue(v) {
    const { min, max, stepSize } = this;
    if (stepSize) v = min + Math.round((v - min) / stepSize) * stepSize;
    v = Math.min(max, Math.max(min, v));
    return +v.toFixed(10);
  }

  changed(name, val) {
    if (name === 'value') {
      this._v = parseFloat(val);
    }
    this.sync();
  }

  emit(type) {
    this.dispatchEvent(new Event(type, { bubbles: true }));
  }

  fromPointer(e) {
    const r = this.getBoundingClientRect();
    const t = (e.clientX - r.left - this.r0) / (r.width - 2 * this.r0);
    const before = this.value;
    this._v = this.clampValue(this.min + Math.min(1, Math.max(0, t)) * (this.max - this.min));
    this.sync();
    if (this.value !== before) this.emit('input');
  }

  sync() {
    const v = this.value;
    this.setAttribute('aria-valuemin', this.min);
    this.setAttribute('aria-valuemax', this.max);
    this.setAttribute('aria-valuenow', v);
    this.internals?.setFormValue?.(String(v));
    const dec = Math.max(0, -Math.floor(Math.log10(this.stepSize || 1)));
    this.out.textContent = this.getAttribute('format') ? this.getAttribute('format').replace('{v}', v.toFixed(dec)) : v.toFixed(dec);
    this.aim();
  }

  aim() {
    if (!this.w) return;
    const t = (this.value - this.min) / (this.max - this.min || 1);
    this.hx.target = this.r0 + t * (this.w - 2 * this.r0);
    this.hr.target = this.dragging ? 15 : this.hovered || this.matches(':focus-visible') ? 13.5 : 12;
    this.by.target = this.hasAttribute('show-value') && (this.dragging || this.matches(':focus-visible')) ? -36 : 0;
    if (!this.ready) {
      this.ready = true;
      this.hx.snap();
      this.trail.snap(this.hx.x, this.h / 2);
    }
    this.wake();
  }

  layout() {
    const w = this.offsetWidth, h = this.offsetHeight;
    if (!w || !h) return;
    this.w = w;
    this.h = h;
    this.r0 = 12;
    this.field.resize(w + PX * 2, h + PT + PB);
    this.sync();
  }

  step(dt) {
    const m = this.mat;
    this.hx.step(dt, m);
    this.trail.step(dt, this.hx.x, this.h / 2, m);
    this.drips.auto = (this.dragging || this.hovered) && !prefersReducedMotion();
    this.drips.step(dt, { cx: this.hx.x, bottom: this.h / 2 + this.hr.x * 0.9, w: this.hr.x * 1.1, vx: this.hx.v });
    this.hr.step(dt, m, m.tension * 1.4, m.damping);
    this.by.step(dt, m, m.tension * 0.9, m.damping * 0.8);
  }

  render() {
    if (!this.w) return;
    const cy = this.h / 2 + PT, x = this.hx.x + PX;
    const prims = [
      { x: PX + 2, y: cy, x2: x, y2: cy, r: 4 },
      { x, y: cy, r: this.hr.x },
    ];
    this.trail.prims(prims, this.hr.x, PX, PT);
    this.drips.prims(prims, PX, PT);
    const lift = -this.by.x;
    if (lift > 1) prims.push({ x, y: cy - lift, r: 6 + Math.min(1, lift / 30) * 9 });
    this.field.draw(prims, this.pal, { bevel: 7 });
    const show = Math.max(0, Math.min(1, (lift - 16) / 16));
    this.out.style.opacity = show;
    this.out.style.transform = `translate(${(this.hx.x - this.out.offsetWidth / 2).toFixed(1)}px,${(this.h / 2 - lift - 6).toFixed(1)}px)`;
  }

  settled() {
    if (this.drips.busy || this.drips.auto) return false;
    return this.hx.rest(0.02) && this.trail.rest(this.hx.x, this.h / 2) && this.hr.rest() && this.by.rest();
  }
}

define('goo-slider', GooSlider);
