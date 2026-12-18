// <goo-toggle>: the knob is a drop with three droplets trailing it on softer springs.
// When it flips, the trail pulls out behind it like a drop sliding on glass, sags a bit,
// then merges back into one ball. The track changes color with the knob's real position.

import { GooElement, define } from '../core/element.js';
import { Field } from '../core/field.js';
import { Spring } from '../core/spring.js';
import { Trail } from '../core/drips.js';
import { parseColor, mix } from '../core/color.js';

const P = 14;

export class GooToggle extends GooElement {
  static attrs = ['checked', 'disabled'];
  static formAssociated = true;

  setup() {
    this.internals = this.attachInternals?.();
    this.root.innerHTML = `<style>
:host{position:relative;display:inline-block;width:60px;height:34px;vertical-align:middle;cursor:pointer;outline:none;
  -webkit-tap-highlight-color:transparent;touch-action:manipulation}
:host([disabled]){opacity:.45;pointer-events:none}
canvas{position:absolute;left:-${P}px;top:-${P}px;pointer-events:none}
.ring{position:absolute;inset:-4px;border-radius:99px;box-shadow:0 0 0 2px var(--goo-light,#F5A5D1);opacity:0}
:host(:focus-visible) .ring{opacity:1}
</style><span class="ring"></span><canvas part="track"></canvas><canvas part="knob"></canvas>`;
    const [a, b] = this.root.querySelectorAll('canvas');
    this.track = new Field(a);
    this.knob = new Field(b);
    this.head = new Spring(0);
    this.tail = new Spring(0);
    this.kr = new Spring(0);
    this.trail = new Trail([0.75, 0.55, 0.4]);
    this.setAttribute('role', 'switch');
    if (!this.hasAttribute('tabindex')) this.tabIndex = 0;
    this.addEventListener('click', () => this.toggle());
    this.addEventListener('keydown', (e) => {
      if (e.key !== ' ' && e.key !== 'Enter') return;
      e.preventDefault();
      this.toggle();
    });
    this.addEventListener('pointerdown', () => ((this.pressed = true), this.aim()));
    const up = () => ((this.pressed = false), this.aim());
    this.addEventListener('pointerup', up);
    this.addEventListener('pointerleave', up);
  }

  get checked() {
    return this.hasAttribute('checked');
  }
  set checked(v) {
    this.toggleAttribute('checked', !!v);
  }

  toggle() {
    if (this.hasAttribute('disabled')) return;
    this.checked = !this.checked;
    this.dispatchEvent(new Event('input', { bubbles: true }));
    this.dispatchEvent(new Event('change', { bubbles: true }));
  }

  changed() {
    this.aim();
  }

  layout() {
    const w = this.offsetWidth, h = this.offsetHeight;
    if (!w || !h) return;
    this.w = w;
    this.h = h;
    this._off = this._knob = null;
    this.track.resize(w + P * 2, h + P * 2);
    this.knob.resize(w + P * 2, h + P * 2);
    this.first = true;
    this.aim();
  }

  aim() {
    if (!this.w) return;
    this.setAttribute('aria-checked', this.checked);
    this.internals?.setFormValue?.(this.checked ? this.getAttribute('value') || 'on' : null);
    const r = this.h / 2, kr = r - 5;
    const x = this.checked ? this.w - r : r;
    this.head.target = this.tail.target = x;
    this.kr.target = this.pressed ? kr * 0.82 : kr;
    if (this.first) {
      this.first = false;
      this.head.snap();
      this.tail.snap();
      this.kr.snap();
      this.trail.snap(x, this.h / 2);
    }
    this.wake();
  }

  step(dt) {
    const m = this.mat;
    this.head.step(dt, m, m.tension * 1.6, m.damping * 1.1);
    this.tail.step(dt, m, m.tension * 0.55, m.damping * 0.75);
    this.kr.step(dt, m, m.tension * 1.5, m.damping);
    this.trail.step(dt, this.head.x, this.h / 2, m);
  }

  render() {
    if (!this.w) return;
    const r = this.h / 2, cy = r + P;
    const t = Math.max(0, Math.min(1, (this.head.x - r) / (this.w - 2 * r || 1)));
    // CSS colors are read once per layout or refresh, not every frame.
    const cs = (this._cs ||= getComputedStyle(this));
    const off = (this._off ||= parseColor(cs.getPropertyValue('--goo-off').trim() || '#3A2732'));
    const on = this.pal.color;
    const pal = this.pal;
    const tp = { color: mix(off, on, t), light: mix(off, pal.light, 0.3 + t * 0.7), deep: mix(off, pal.deep, t), ink: pal.ink };
    // The track bulges a little under the moving knob.
    const stretch = Math.abs(this.head.x - this.tail.x);
    this.track.draw(
      [
        { x: P + r, y: cy, x2: P + this.w - r, y2: cy, r },
        { x: P + (this.head.x + this.tail.x) / 2, y: cy, r: r * 0.55 + stretch * 0.08 },
      ],
      tp,
      { bevel: 9 }
    );
    const knob = (this._knob ||= parseColor(cs.getPropertyValue('--goo-knob').trim() || '#F2EAF0'));
    const kp = { color: knob, light: [255, 255, 255, 1], deep: mix(knob, pal.deep, 0.35), ink: pal.ink };
    const kr = this.kr.x;
    this.knob.draw(this.trail.prims([{ x: P + this.head.x, y: cy, r: kr }], kr, P, P), kp, { bevel: 7 });
  }

  settled() {
    return this.head.rest() && this.tail.rest() && this.kr.rest() && this.trail.rest(this.head.x, this.h / 2);
  }
}

define('goo-toggle', GooToggle);
