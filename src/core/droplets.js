// Droplets for the 3D jelly (goo-blob): a drop that forms, hangs, pinches and falls.
//
// 1. Bead: a bump swells under the goo, fed by it (radius eases to its max).
// 2. Sag: gravity pulls the bead down. It hangs by a neck, a cone wide at the body and
//    thin at the bead. The neck is viscous: the more it stretches, the weaker it holds
//    (its stiffness drops with length), so the fall starts slow and runs away.
// 3. Pinch: the neck thins as it stretches. When it is a thread, it snaps. A brusque
//    move of the goo rips the drop off earlier.
// 4. Fall: the drop falls under gravity as a teardrop stretched by its speed, a tiny
//    satellite droplet from the thread falls behind it, and the rest of the neck pulls
//    back up into the goo.
// Every shape carries a weight that fades in and out: nothing pops.
//
// Shapes are round cones { x, y, r, x2, y2, r2, w } (r at one end, r2 at the other).

const rnd = (a, b) => a + Math.random() * (b - a);
const sm = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));

export class Droplets {
  /**
   * size   drop radius at full size, px
   * max    drops alive at once
   * every  [min, max] seconds between spontaneous drops, when auto is on
   */
  constructor({ size = 14, max = 2, every = [2.2, 4.5] } = {}) {
    this.size = size;
    this.max = max;
    this.every = every;
    this.list = [];
    this.wait = rnd(0.8, 1.6);
    this.auto = false;
  }

  /** u: where under the goo, -0.5 (left) to 0.5 (right). */
  spawn(A, u = rnd(-0.3, 0.3)) {
    if (!A || this.list.filter((d) => !d.fall).length >= this.max) return;
    const rMax = this.size * rnd(0.85, 1.15);
    const x = A.cx + u * A.w;
    this.list.push({ u, x, vx: 0, L: 0, vL: 0, r: rMax * 0.3, rMax, age: 0, fall: false });
  }

  /**
   * A = { cx, bottom, w, vx } the underside the drops hang from, this frame.
   * m: material (mass, damping, stick). floor: y past which fallen drops are gone.
   */
  step(dt, A, m, floor) {
    if (this.auto && A) {
      this.wait -= dt;
      if (this.wait <= 0) {
        this.wait = rnd(this.every[0], this.every[1]);
        this.spawn(A);
      }
    }
    // Thick goo is slow goo: honey takes its time, gum is quick.
    const slow = 1 / Math.sqrt(m.mass * Math.max(0.6, m.stick));
    for (let i = this.list.length - 1; i >= 0; i--) {
      const d = this.list[i];
      d.age += dt;
      if (!d.fall) {
        if (!A) {
          this.snap(d);
          continue;
        }
        const ax = A.cx + d.u * A.w;
        d.ax = ax;
        d.top = A.bottom;
        // The bead lags behind when the goo moves sideways (soft inertia).
        d.vx += (60 * (ax - d.x) - 7 * d.vx) * dt;
        d.x += d.vx * dt;
        // Fed by the goo: swells toward its full size.
        d.r += (d.rMax - d.r) * Math.min(1, dt * 1.4 * slow);
        const mass = (d.r / d.rMax) ** 3;
        // Viscous neck: stiff while short, gives way as it stretches.
        // The neck holds at most k0 * Lb / 4: past half its weight, the drop always wins.
        const Lb = d.rMax * 2.6, G = 900 * slow * slow;
        const k = ((2.2 * G) / Lb) * Math.max(0.04, 1 - d.L / Lb);
        const g = G * mass;
        d.vL += (g - k * d.L - (4 * m.damping / 7) * d.vL) * dt;
        d.L += d.vL * dt;
        if (d.L < 0) (d.L = 0), (d.vL = 0);
        d.neck = d.r * 0.55 * Math.max(0, 1 - d.L / (d.rMax * 2.4)) ** 0.8;
        // A thread now, or ripped off by a brusque move: it lets go.
        if (d.neck < d.r * 0.09 || Math.abs(d.x - ax) > d.rMax * 2.4) this.snap(d, A);
      } else {
        d.ft += dt;
        d.vy += 1800 * dt;
        d.y += d.vy * dt;
        d.vx *= 1 - 2 * dt;
        d.x += d.vx * dt;
        // The rest of the neck pulls back into the goo.
        d.nL += (0 - d.nL) * Math.min(1, dt * 9);
        if (A) (d.ax = A.cx + d.u * A.w), (d.top = A.bottom);
        const s = d.sat;
        if (s) {
          s.vy += 1800 * dt;
          s.y += s.vy * dt;
        }
        d.fade = Math.min(1, Math.max(0, (floor - d.y) / (d.rMax * 4)));
        if (d.y - d.r > floor) this.list.splice(i, 1);
      }
    }
  }

  snap(d, A) {
    const y = (d.top ?? 0) - d.r * 0.4 + d.L;
    d.fall = true;
    d.y = y;
    d.vy = Math.max(d.vL, 60);
    d.vx = d.vx * 0.6 + ((A && A.vx) || 0) * 0.15;
    d.nL0 = d.nL = Math.max(1, d.L);
    d.ax ??= d.x;
    d.ft = 0;
    // The neck recoils from exactly where it was: same end, same thickness.
    d.nx = d.x;
    d.nEnd = d.L - d.r * 0.45;
    d.neck0 = Math.max(0.6, d.neck || 0);
    // The thread breaks in two: a tiny droplet stays from its lower end.
    d.sat = { x: d.x, y: y - d.r * 1.15, r: d.r * 0.26, vy: d.vy * 0.5 };
  }

  /** Push shapes into out, offset by (ox, oy). */
  prims(out, ox = 0, oy = 0) {
    for (const d of this.list) {
      const born = sm(d.age / 0.35);
      if (!d.fall) {
        const top = d.top ?? 0, y = top - d.r * 0.4 + d.L;
        out.push({ x: d.x + ox, y: y + oy, r: d.r, w: born });
        // Neck: a cone from the goo (wide) to the bead (thin).
        if (d.L > 0.5)
          out.push({
            x: d.ax + ox, y: top - d.r * 0.5 + oy, r: d.r * 0.9,
            x2: d.x + ox, y2: y - d.r * 0.55 + oy, r2: Math.max(0.6, d.neck),
            w: born * sm(d.L / (d.r * 0.6)),
          });
        continue;
      }
      const f = d.fade ?? 1;
      // Teardrop: point up, stretched by speed.
      const st = Math.min(d.r * 1.3, d.vy * 0.012);
      out.push({ x: d.x + ox, y: d.y - st + oy, r: d.r * 0.42, x2: d.x + ox, y2: d.y + oy, r2: d.r, w: f });
      if (d.sat) out.push({ x: d.sat.x + ox, y: d.sat.y + oy, r: d.sat.r, w: f * sm(d.ft / 0.12) });
      // What is left of the neck, retracting.
      const k = d.nL / d.nL0;
      if (k > 0.02)
        out.push({
          x: d.ax + ox, y: d.top - d.r * 0.5 + oy, r: d.r * 0.9 * (0.4 + 0.6 * k),
          x2: d.ax + (d.nx - d.ax) * k + ox, y2: d.top - d.r * 0.5 + d.nEnd * k + oy,
          r2: Math.max(0.6, d.neck0 + (d.r * 0.3 - d.neck0) * (1 - k)),
          w: sm(k * 3),
        });
    }
    return out;
  }

  get busy() {
    return this.list.length > 0;
  }
}
