// Drips and trails, shared by every element.
//
// Drip: a drop beads under an edge, swells, its neck stretches on a spring, pinches and
// lets go; then it falls under gravity and shrinks away while the neck retracts.
// A brusque move rips a hanging drop off early.
//
// Trail: a few droplets that follow a point on softer and softer springs and sag a little
// under gravity, so the goo leaves a merged tail behind it when it moves.

const rnd = (a, b) => a + Math.random() * (b - a);

export class Drips {
  /**
   * scale   1 = drops of ~6 px (nav size), 3 = blob size
   * max     drops alive at once
   * every   [min, max] seconds between spontaneous drops, when auto is on
   */
  constructor({ scale = 1, max = 3, every = [1.6, 3.8] } = {}) {
    this.scale = scale;
    this.max = max;
    this.every = every;
    this.list = [];
    this.wait = rnd(0.6, 1.4);
    this.auto = false;
  }

  /** u: where along the anchor, -0.5 (left) to 0.5 (right). */
  spawn(A, u = rnd(-0.32, 0.32)) {
    if (this.list.length >= this.max || !A) return;
    const s = this.scale;
    this.list.push({
      u, x: A.cx + u * A.w * 0.8, vx: 0, L: 0, vL: 0, y: A.bottom, vy: 0,
      r: 2 * s, rMax: rnd(5.5, 8) * s, fall: false, neckL: 0, a: 1, age: 0,
    });
  }

  /** A = { cx, bottom, w, vx }: the edge the drops hang from, this frame. */
  step(dt, A) {
    const s = this.scale;
    if (this.auto && A) {
      this.wait -= dt;
      if (this.wait <= 0) {
        this.wait = rnd(this.every[0], this.every[1]);
        this.spawn(A);
      }
    }
    for (let i = this.list.length - 1; i >= 0; i--) {
      const d = this.list[i];
      d.age += dt;
      if (!d.fall) {
        if (!A) {
          d.fall = true;
          continue;
        }
        // Hanging: the anchor follows the edge, the drop lags behind it (soft inertia).
        const ax = A.cx + d.u * A.w * 0.8;
        d.vx += (95 * (ax - d.x) - 8 * d.vx) * dt;
        d.x += d.vx * dt;
        d.r = Math.min(d.rMax, d.r + dt * 3.2 * s);
        const Lt = d.r * 0.9 + (d.r / d.rMax) ** 3 * 13 * s;
        d.vL += (60 * (Lt - d.L) - 5 * d.vL) * dt;
        d.L += d.vL * dt;
        d.ax = ax;
        d.top = A.bottom;
        d.y = A.bottom + d.L - d.r * 0.6;
        // Too heavy, or ripped off by a brusque move: it lets go.
        if ((d.r >= d.rMax && d.L > Lt - 0.6 * s && Math.random() < dt * 2.5) || Math.abs(d.x - ax) > 16 * s) {
          d.fall = true;
          d.vy = Math.max(d.vL, 20);
          d.vx = d.vx * 0.6 + (A.vx || 0) * 0.15;
          d.neckL = d.L;
          d.nx2 = d.x; // the neck keeps its foot where it let go, and retracts from there
        }
      } else {
        d.vy += 1500 * dt;
        d.y += d.vy * dt;
        d.vx *= 1 - 2 * dt;
        d.x += d.vx * dt;
        d.neckL += (0 - d.neckL) * Math.min(1, dt * 18);
        if (A) (d.ax = A.cx + d.u * A.w * 0.8), (d.top = A.bottom);
        d.a = Math.max(0, 1 - (d.y - (d.top ?? d.y)) / (95 * Math.sqrt(s)));
        if (d.a <= 0) this.list.splice(i, 1);
      }
    }
  }

  /** Push metaball primitives (drop + neck) into out, offset by (ox, oy). */
  prims(out, ox = 0, oy = 0) {
    for (const d of this.list) {
      // Weights fade every shape in and out: nothing pops into or out of the goo.
      const r = d.r * (d.fall ? 0.35 + 0.65 * d.a : 1);
      const w = Math.min(1, d.age / 0.3) * (d.fall ? d.a * d.a : 1);
      if (r < 0.3 || w < 0.005) continue;
      out.push({ x: d.x + ox, y: d.y + oy, r, w });
      // The neck: thin when the drop hangs far, it pulls back into the edge after the fall.
      const len = d.fall ? d.neckL : d.L;
      const nr = Math.max(1, d.r * 0.75 * (1 - len / (26 * this.scale)));
      const nx = d.ax ?? d.x, top = d.top ?? d.y;
      const nw = Math.min(1, len / (4 * this.scale)) * Math.min(1, d.age / 0.3);
      if (len > 0.2 && nw > 0.005)
        out.push({ x: nx + ox, y: top - 3 * this.scale + oy, x2: (d.fall ? d.nx2 ?? nx : d.x) + ox, y2: top + len + oy, r: nr, w: nw * nw * (3 - 2 * nw) });
    }
    return out;
  }

  get busy() {
    return this.list.length > 0;
  }
}

export class Trail {
  /** sizes: radius of each droplet relative to the head. */
  constructor(sizes = [0.78, 0.6, 0.44]) {
    this.sizes = sizes;
    this.pts = sizes.map(() => ({ x: 0, y: 0, vx: 0, vy: 0 }));
    this.k = [240, 160, 110];
    this.c = [19, 16, 13];
  }
  snap(x, y) {
    for (const p of this.pts) (p.x = x), (p.y = y), (p.vx = p.vy = 0);
  }
  /** Follow (x, y). m: material, scales the springs (gel = the reference). */
  step(dt, x, y, m) {
    const kk = m ? m.tension / 260 : 1, cc = m ? m.damping / 14 : 1;
    this.hx = x;
    this.hy = y;
    this.pts.forEach((t, i) => {
      const droop = Math.min(Math.abs(t.vx) / 160, 7);
      const k = this.k[i] * kk, c = this.c[i] * cc;
      t.vx += (k * (x - t.x) - c * t.vx) * dt;
      t.x += t.vx * dt;
      t.vy += (k * (y + droop - t.y) - c * t.vy) * dt;
      t.y += t.vy * dt;
    });
  }
  // A droplet only shows once it leaves the head: at rest the trail adds nothing, so the
  // head keeps its own shape and size.
  prims(out, r, ox = 0, oy = 0) {
    this.pts.forEach((t, i) => {
      const d = Math.hypot(t.x - (this.hx ?? t.x), t.y - (this.hy ?? t.y));
      const k = Math.min(1, d / (r * 0.9));
      if (k > 0.02) out.push({ x: t.x + ox, y: t.y + oy, r: r * this.sizes[i] * Math.sqrt(k) });
    });
    return out;
  }
  rest(x, y) {
    return this.pts.every((t) => Math.abs(t.vx) < 2 && Math.abs(t.vy) < 2 && Math.abs(t.x - x) < 0.6 && Math.abs(t.y - y) < 1.5);
  }
}
