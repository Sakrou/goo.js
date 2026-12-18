// Soft body: a closed ring of point masses around a rounded rectangle.
//
// Forces on every point, each frame:
//   shape    a spring back to its rest position (shape matching, the "tension")
//   surface  a pull toward the midpoint of its two neighbours (surface tension: smooths
//            the outline and carries ripples around the ring)
//   damping  internal friction
//   pointer  near the pointer the surface swells toward it and gets dragged along with its
//            motion (the "stick"). A press dents it and squashes the whole body.
// The body's centre and scale are springs too, so a press squashes and a release jiggles.

import { Spring, Spring2 } from './spring.js';

export class SoftBody {
  constructor(count = 48) {
    this.n = count;
    this.px = new Float32Array(count);
    this.py = new Float32Array(count);
    this.vx = new Float32Array(count);
    this.vy = new Float32Array(count);
    this.rx = new Float32Array(count); // rest, relative to centre
    this.ry = new Float32Array(count);
    this.nx = new Float32Array(count); // rest outward normal
    this.ny = new Float32Array(count);
    this.center = new Spring2();
    this.sx = new Spring(1);
    this.sy = new Spring(1);
    this.pointer = { x: 0, y: 0, vx: 0, vy: 0, inside: false, near: false, down: false };
    this.reach = 70; // pointer influence radius, px
    this.bulge = 9; // max swell toward the pointer, px
    this.dent = 7; // press dent depth, px
    this.squash = [1.035, 0.9]; // scale x, y while pressed
    this.plop = 60; // outward kick on release, px/s
  }

  /** Sample a rounded rectangle (w x h, radius r) evenly along its perimeter. */
  shape(w, h, r, cx = w / 2, cy = h / 2) {
    r = Math.min(r, w / 2, h / 2);
    const sw = w - 2 * r, sh = h - 2 * r, arc = (Math.PI / 2) * r;
    const per = 2 * sw + 2 * sh + 4 * arc;
    const segs = [
      [sw, (t) => [-w / 2 + r + t, -h / 2, 0, -1]],
      [arc, (t) => corner(w / 2 - r, -h / 2 + r, -Math.PI / 2 + t / r)],
      [sh, (t) => [w / 2, -h / 2 + r + t, 1, 0]],
      [arc, (t) => corner(w / 2 - r, h / 2 - r, t / r)],
      [sw, (t) => [w / 2 - r - t, h / 2, 0, 1]],
      [arc, (t) => corner(-w / 2 + r, h / 2 - r, Math.PI / 2 + t / r)],
      [sh, (t) => [-w / 2, h / 2 - r - t, -1, 0]],
      [arc, (t) => corner(-w / 2 + r, -h / 2 + r, Math.PI + t / r)],
    ];
    function corner(ox, oy, a) {
      const c = Math.cos(a), s = Math.sin(a);
      return [ox + c * r, oy + s * r, c, s];
    }
    const first = !this.w;
    for (let i = 0; i < this.n; i++) {
      let t = (i / this.n) * per;
      let k = 0;
      while (k < segs.length - 1 && t > segs[k][0]) t -= segs[k++][0];
      const [x, y, nx, ny] = segs[k][1](Math.min(t, segs[k][0]));
      this.rx[i] = x;
      this.ry[i] = y;
      this.nx[i] = nx;
      this.ny[i] = ny;
    }
    this.w = w;
    this.h = h;
    this.center.snap(cx, cy);
    if (first) this.reset();
  }

  reset() {
    const c = this.center;
    for (let i = 0; i < this.n; i++) {
      this.px[i] = c.x + this.rx[i];
      this.py[i] = c.y + this.ry[i];
      this.vx[i] = this.vy[i] = 0;
    }
  }

  /** Press: squash the body (wider, flatter). Release: let it spring back. */
  press(down) {
    this.pointer.down = down;
    this.sx.target = down ? this.squash[0] : 1;
    this.sy.target = down ? this.squash[1] : 1;
    if (!down) {
      // A little plop outward on release.
      for (let i = 0; i < this.n; i++) {
        this.vx[i] += this.nx[i] * this.plop;
        this.vy[i] += this.ny[i] * this.plop;
      }
    }
  }

  step(dt, m) {
    const n = this.n, c = this.center, p = this.pointer;
    c.step(dt, m);
    this.sx.step(dt, m, m.tension * 0.8, m.damping * 0.7);
    this.sy.step(dt, m, m.tension * 0.8, m.damping * 0.7);
    const k = m.tension, damp = m.damping, inv = 1 / m.mass;
    const ks = k * m.surface * 1.4;
    const R = this.reach, stick = m.stick;
    const sx = this.sx.x, sy = this.sy.x;
    const { px, py, vx, vy } = this;
    for (let i = 0; i < n; i++) {
      let tx = c.x + this.rx[i] * sx, ty = c.y + this.ry[i] * sy;
      let fx = 0, fy = 0;
      if (p.near && stick > 0) {
        const dx = p.x - tx, dy = p.y - ty;
        const dist = Math.sqrt(dx * dx + dy * dy);
        if (dist < R) {
          const w = (1 - dist / R) ** 2;
          // Swell toward the pointer, or dent under a press.
          const amp = p.down ? -this.dent : this.bulge * stick;
          tx += this.nx[i] * amp * w;
          ty += this.ny[i] * amp * w;
          // Sticky drag: the surface is carried along by the pointer motion.
          fx += p.vx * w * stick * 1.6 * m.damping * 0.25;
          fy += p.vy * w * stick * 1.6 * m.damping * 0.25;
        }
      }
      const a = i ? i - 1 : n - 1, b = i === n - 1 ? 0 : i + 1;
      fx += k * (tx - px[i]) + ks * ((px[a] + px[b]) * 0.5 - px[i]) - damp * vx[i];
      fy += k * (ty - py[i]) + ks * ((py[a] + py[b]) * 0.5 - py[i]) - damp * vy[i];
      vx[i] += fx * inv * dt;
      vy[i] += fy * inv * dt;
    }
    for (let i = 0; i < n; i++) {
      px[i] += vx[i] * dt;
      py[i] += vy[i] * dt;
    }
    // Pointer velocity decays, so a still pointer stops dragging the surface.
    p.vx *= 0.9;
    p.vy *= 0.9;
  }

  settled() {
    if (this.pointer.near && (Math.abs(this.pointer.vx) > 1 || Math.abs(this.pointer.vy) > 1)) return false;
    if (!this.center.rest() || !this.sx.rest(0.0005) || !this.sy.rest(0.0005)) return false;
    for (let i = 0; i < this.n; i++) if (Math.abs(this.vx[i]) > 0.5 || Math.abs(this.vy[i]) > 0.5) return false;
    return true;
  }

  /** Smooth closed path (Catmull-Rom to cubic Bezier) through the ring. */
  path(target, ox = 0, oy = 0) {
    const { px, py, n } = this;
    const svg = !target;
    let out = '';
    const P = (i) => [px[(i + n) % n] + ox, py[(i + n) % n] + oy];
    const [sx, sy] = P(0);
    if (svg) out += `M${sx.toFixed(1)} ${sy.toFixed(1)}`;
    else target.moveTo(sx, sy);
    for (let i = 0; i < n; i++) {
      const [x0, y0] = P(i - 1), [x1, y1] = P(i), [x2, y2] = P(i + 1), [x3, y3] = P(i + 2);
      const c1x = x1 + (x2 - x0) / 6, c1y = y1 + (y2 - y0) / 6;
      const c2x = x2 - (x3 - x1) / 6, c2y = y2 - (y3 - y1) / 6;
      if (svg)
        out += `C${c1x.toFixed(1)} ${c1y.toFixed(1)} ${c2x.toFixed(1)} ${c2y.toFixed(1)} ${x2.toFixed(1)} ${y2.toFixed(1)}`;
      else target.bezierCurveTo(c1x, c1y, c2x, c2y, x2, y2);
    }
    if (svg) return out + 'Z';
    target.closePath();
    return target;
  }
}
