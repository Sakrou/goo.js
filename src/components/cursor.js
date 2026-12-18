// <goo-cursor>: a drop of goo that follows the pointer. A chain of metaballs on springs:
// the faster you move, the longer it stretches, then it snaps back into one drop.
// It swells and leans toward interactive things (magnet), squashes on press.

import { GooElement, define } from '../core/element.js';
import { Field } from '../core/field.js';
import { Spring, Spring2 } from '../core/spring.js';

const SELECTOR = 'a,button,input,select,textarea,label,[role=button],[data-goo-magnet],goo-button,goo-slider,goo-toggle,goo-card,goo-nav a';

export class GooCursor extends GooElement {
  static attrs = ['size', 'hide-native', 'magnet'];

  setup() {
    this.root.innerHTML = `<style>
:host{position:fixed;inset:0;pointer-events:none;z-index:2147483000;contain:strict}
canvas{position:absolute;left:0;top:0}
</style><canvas part="goo"></canvas>`;
    this.field = new Field(this.root.querySelector('canvas'));
    this.balls = Array.from({ length: 5 }, () => ({ s: new Spring2(-100, -100), r: new Spring(0) }));
    this.ptr = { x: -100, y: -100, in: false, down: false };
    this.coarse = matchMedia('(pointer: coarse)');
    const move = (e) => {
      if (e.pointerType === 'touch') return;
      const first = !this.ptr.in;
      this.ptr.x = e.clientX;
      this.ptr.y = e.clientY;
      this.ptr.in = true;
      if (first) for (const b of this.balls) b.s.snap(e.clientX, e.clientY);
      this.aim();
    };
    this._on = [
      ['pointermove', move],
      ['pointerdown', (e) => ((this.ptr.down = true), move(e))],
      ['pointerup', (e) => ((this.ptr.down = false), move(e))],
      ['pointerover', (e) => ((this.over = e.target.closest?.(this.getAttribute('magnet') || SELECTOR)), this.aim())],
      ['pointerout', (e) => !e.relatedTarget && ((this.ptr.in = false), this.aim())],
      ['scroll', () => this.aim()],
    ];
  }

  connectedCallback() {
    super.connectedCallback();
    for (const [t, f] of this._on) addEventListener(t, f, { passive: true, capture: true });
    this.changed('hide-native');
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    for (const [t, f] of this._on) removeEventListener(t, f, { capture: true });
    this._style?.remove();
  }

  changed(name) {
    if (name !== 'hide-native') return;
    const on = this.hasAttribute('hide-native') && !this.coarse.matches;
    if (on && !this._style) {
      this._style = document.createElement('style');
      this._style.textContent = '*,*::before,*::after{cursor:none!important}';
      document.head.append(this._style);
    } else if (!on && this._style) {
      this._style.remove();
      this._style = null;
    }
  }

  layout() {
    this.field.resize(innerWidth, innerHeight);
  }

  aim() {
    const p = this.ptr, R = parseFloat(this.getAttribute('size')) || 11;
    let tx = p.x, ty = p.y, grow = 1;
    if (this.over && this.over.isConnected) {
      const r = this.over.getBoundingClientRect();
      const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      const pull = Math.min(0.3, 60 / Math.max(r.width, 1));
      tx += (cx - tx) * pull;
      ty += (cy - ty) * pull;
      grow = 1.6;
    }
    if (p.down) grow *= 0.65;
    if (!p.in || this.coarse.matches) grow = 0;
    const head = this.balls[0];
    head.s.set(tx, ty);
    head.r.target = R * grow;
    this.balls.forEach((b, i) => i && (b.r.target = R * grow * (1 - i * 0.16) * (grow > 1.5 ? 0.55 : 1)));
    this.wake();
  }

  step(dt) {
    const m = this.mat;
    const [head] = this.balls;
    const kh = m.tension * 5;
    head.s.step(dt, m, kh, 2 * Math.sqrt(kh * m.mass) * 0.75);
    for (let i = 1; i < this.balls.length; i++) {
      const b = this.balls[i], prev = this.balls[i - 1];
      b.s.set(prev.s.x, prev.s.y + Math.min(Math.abs(b.s.vx) / 160, 7) * 0.6); // sags a little, like a drop
      const k = (m.tension * 4.5) / (1 + i * 0.25);
      b.s.step(dt, m, k, 2 * Math.sqrt(k * m.mass) * (0.55 + m.damping / 60));
    }
    for (const b of this.balls) b.r.step(dt, m, m.tension * 1.5, m.damping * 1.1);
  }

  render() {
    const B = this.balls;
    const prims = B.map((b) => ({ x: b.s.x, y: b.s.y, r: Math.max(0, b.r.x) }));
    // Thin strands between links keep the trail one piece of goo; they thin as it stretches.
    for (let i = 1; i < B.length; i++) {
      const a = B[i - 1], b = B[i];
      const len = Math.hypot(a.s.x - b.s.x, a.s.y - b.s.y);
      const r = Math.min(a.r.x, b.r.x) * 0.55 * Math.max(0, 1 - len / 160);
      if (r > 0.4) prims.push({ x: a.s.x, y: a.s.y, x2: b.s.x, y2: b.s.y, r });
    }
    this.field.draw(prims, this.pal, { bevel: 8 });
  }

  settled() {
    return this.balls.every((b) => b.s.rest(0.05) && b.r.rest(0.01));
  }
}

define('goo-cursor', GooCursor);
