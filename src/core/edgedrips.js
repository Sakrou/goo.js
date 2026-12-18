// Drops that bead under the bottom edge of a soft body (button, card) while it is hovered.
// They live on their own metaball canvas behind the element; a hidden capsule along the
// edge gives the neck something to fuse with, so it reads as goo leaving the body.

import { Field } from './field.js';
import { Drips } from './drips.js';
import { prefersReducedMotion } from './materials.js';

const FALL = 120;

export class EdgeDrips {
  constructor(root, { every = [0.9, 2.2], max = 2 } = {}) {
    this.canvas = document.createElement('canvas');
    this.canvas.setAttribute('part', 'drips');
    this.canvas.style.cssText = 'position:absolute;pointer-events:none;z-index:-2';
    root.prepend(this.canvas);
    this.field = new Field(this.canvas);
    this.drips = new Drips({ every, max });
    this.on = false;
  }

  /** Element size, and the margin the body may move into. */
  resize(w, h, pad) {
    this.pad = pad;
    this.field.resize(w + pad * 2, h + pad + FALL);
    this.canvas.style.left = this.canvas.style.top = -pad + 'px';
  }

  /** A = { cx, bottom, w, vx } in element coordinates. */
  step(dt, hovered, A) {
    this.A = A;
    this.drips.auto = hovered && !prefersReducedMotion();
    this.drips.step(dt, A);
  }

  render(pal) {
    const A = this.A, p = this.pad;
    if (!A) return;
    const prims = [];
    if (this.drips.busy) {
      prims.push({ x: A.cx - A.w * 0.42 + p, y: A.bottom - 9 + p, x2: A.cx + A.w * 0.42 + p, y2: A.bottom - 9 + p, r: 8.5 });
      this.drips.prims(prims, p, p);
    }
    this.field.draw(prims, pal, { bevel: 5 });
  }

  get busy() {
    return this.drips.busy || this.drips.auto;
  }
}
