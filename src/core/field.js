// Metaball field renderer, Canvas 2D, no WebGL.
//
// Each primitive (a ball or a capsule) adds r^2 / d^2 to a scalar field. Where the field
// passes 1, there is goo. Close primitives merge and pinch into necks on their own:
// that is the surface tension look, it comes from the maths, not from a keyframe.
//
// Shading: s = 1 / sqrt(f) is exactly d / r for one ball, so (1 - s) / |grad s| is a real
// distance to the edge, in pixels. A rounded bevel profile on that distance gives a normal
// per pixel, lit like a glossy 3D gel (diffuse, specular, pink rim).
// Only the bounding box of the goo is redrawn each frame.

import { jelly } from './jelly.js';

const LX = -0.45, LY = -0.62, LZ = 0.64;

export class Field {
  constructor(canvas, { quality = 1 } = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.quality = quality;
    this.w = this.h = 0;
    this.prev = null;
    this.buf = new Float32Array(0);
  }

  resize(w, h) {
    const s = Math.min(globalThis.devicePixelRatio || 1, 1.5) * this.quality;
    this.scale = s;
    this.w = w;
    this.h = h;
    this.W = Math.max(1, Math.ceil(w * s));
    this.H = Math.max(1, Math.ceil(h * s));
    this.canvas.width = this.W;
    this.canvas.height = this.H;
    this.canvas.style.width = w + 'px';
    this.canvas.style.height = h + 'px';
    this.img = this.ctx.createImageData(this.W, this.H);
    this.prev = null;
  }

  clear() {
    this.ctx.clearRect(0, 0, this.W, this.H);
    this.img.data.fill(0);
    this.prev = null;
  }

  /**
   * prims: [{ x, y, r }] balls or [{ x, y, x2, y2, r }] capsules, in CSS pixels.
   * pal: palette from readPalette(). opts: { bevel, shade, opacity, contrast, gloss, light: [x, y] }
   */
  draw(prims, pal, opts = {}) {
    if (!this.img) return;
    // A round cone (r at one end, r2 at the other) reads as a capsule of the mean radius here.
    if (prims.some((p) => p.r2 != null)) prims = prims.map((p) => (p.r2 != null ? { ...p, r: (p.r + p.r2) / 2 } : p));
    const s = this.scale, W = this.W, H = this.H, d = this.img.data;
    const n = prims.length;
    if (this.buf.length < n * 6) this.buf = new Float32Array(n * 6);
    const P = this.buf;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, live = 0;
    // Exact bound: past sqrt(sum r^2) from every primitive, the field is below 1.
    let sum = 0;
    for (const p of prims) if (p.r > 0) sum += p.r * p.r;
    const m = Math.sqrt(sum) * s + 2;
    for (const p of prims) {
      const r = p.r * s;
      if (!(r > 0.2)) continue;
      const ax = p.x * s, ay = p.y * s;
      const bx = (p.x2 ?? p.x) * s, by = (p.y2 ?? p.y) * s;
      x0 = Math.min(x0, ax - m, bx - m);
      y0 = Math.min(y0, ay - m, by - m);
      x1 = Math.max(x1, ax + m, bx + m);
      y1 = Math.max(y1, ay + m, by + m);
      const o = live++ * 6;
      const ex = bx - ax, ey = by - ay, l2 = ex * ex + ey * ey;
      P[o] = ax; P[o + 1] = ay; P[o + 2] = ex; P[o + 3] = ey;
      P[o + 4] = r * r; P[o + 5] = l2 > 1e-6 ? 1 / l2 : 0;
    }
    const cur = live
      ? [Math.max(0, x0 | 0), Math.max(0, y0 | 0), Math.min(W, Math.ceil(x1)), Math.min(H, Math.ceil(y1))]
      : null;
    const pr = this.prev;
    if (!cur && !pr) return;
    // Region to write: union of this frame and the last one, so old goo is erased.
    const ux0 = Math.min(cur ? cur[0] : W, pr ? pr[0] : W);
    const uy0 = Math.min(cur ? cur[1] : H, pr ? pr[1] : H);
    const ux1 = Math.max(cur ? cur[2] : 0, pr ? pr[2] : 0);
    const uy1 = Math.max(cur ? cur[3] : 0, pr ? pr[3] : 0);
    this.prev = cur;
    if (ux1 <= ux0 || uy1 <= uy0) return;

    const shade = opts.shade !== false;
    const opacity = opts.opacity ?? 1;
    // contrast 0 = flat color, 1 = full 3D. gloss scales the highlights.
    const contrast = opts.contrast ?? 1, gloss = opts.gloss ?? 1;
    const B = Math.max(1, (opts.bevel ?? 14) * s);
    const C = pal.color, Lt = pal.light, Dp = pal.deep;
    // Light direction, can lean toward the pointer.
    let lx = LX, ly = LY, lz = LZ;
    if (opts.light) {
      lx += opts.light[0] * 0.35;
      ly += opts.light[1] * 0.35;
      const il = 1 / Math.hypot(lx, ly, lz);
      lx *= il; ly *= il; lz *= il;
    }
    let hx = lx, hy = ly, hz = lz + 1;
    const ih = 1 / Math.hypot(hx, hy, hz);
    hx *= ih; hy *= ih; hz *= ih;

    // Flat color: what any pixel deep inside gets (normal straight up).
    const fd = Math.min(1, Math.max(0, lz) * 1.2);
    const fk = (1 - contrast) * 0.85 + contrast * fd;
    const fh = Math.max(0, hz), f2 = fh * fh, f4 = f2 * f2, f16 = f4 * f4 * f4 * f4;
    const fs = (f16 * f16 * f16 * 0.95 + f4 * 0.1) * gloss;
    const FR = Dp[0] + (C[0] - Dp[0]) * fk, FG = Dp[1] + (C[1] - Dp[1]) * fk, FB = Dp[2] + (C[2] - Dp[2]) * fk;
    const flat = shade
      ? [FR + (255 - FR) * fs, FG + (255 - FG) * fs, FB + (255 - FB) * fs]
      : [C[0], C[1], C[2]];
    const flatA = opacity * 255;
    // Jelly: a full candy material instead of the simple gel light (see jelly.js).
    const J = shade && opts.jelly ? jelly(pal, opts.jelly, s, opts.light) : null;

    // Tiles of 8 px: bound the field on each tile first. Empty tiles are cleared, tiles
    // surely deep inside get the flat color, only the edge tiles are computed per pixel,
    // with only the primitives that reach them.
    const TS = 8;
    const act = this.act && this.act.length >= live ? this.act : (this.act = new Int32Array(Math.max(16, live)));
    const cx0 = cur ? cur[0] : 0, cy0 = cur ? cur[1] : 0, cx1 = cur ? cur[2] : 0, cy1 = cur ? cur[3] : 0;
    for (let ty = uy0; ty < uy1; ty += TS) {
      const ty1 = Math.min(uy1, ty + TS);
      for (let tx = ux0; tx < ux1; tx += TS) {
        const tx1 = Math.min(ux1, tx + TS);
        let lo = 0, hi = 0, na = 0;
        if (cur && tx1 > cx0 && tx < cx1 && ty1 > cy0 && ty < cy1) {
          const mx = (tx + tx1) * 0.5, my = (ty + ty1) * 0.5;
          const hd = Math.hypot(tx1 - tx, ty1 - ty) * 0.5;
          for (let k = 0, o = 0; k < live; k++, o += 6) {
            let dmin2, dmax2;
            if (P[o + 5]) {
              const dc = segDist(mx, my, P, o);
              const dmin = dc > hd ? dc - hd : 0;
              dmin2 = dmin * dmin;
              dmax2 = Math.max(segDist2(tx, ty, P, o), segDist2(tx1, ty, P, o), segDist2(tx, ty1, P, o), segDist2(tx1, ty1, P, o));
            } else {
              const ax = P[o], ay = P[o + 1];
              const ex = ax < tx ? tx - ax : ax > tx1 ? ax - tx1 : 0;
              const ey = ay < ty ? ty - ay : ay > ty1 ? ay - ty1 : 0;
              dmin2 = ex * ex + ey * ey;
              const fx = Math.max(Math.abs(ax - tx), Math.abs(ax - tx1));
              const fy = Math.max(Math.abs(ay - ty), Math.abs(ay - ty1));
              dmax2 = fx * fx + fy * fy;
            }
            const up = P[o + 4] / (dmin2 + 0.01);
            hi += up;
            lo += P[o + 4] / (dmax2 + 0.01);
            if (up > 0.004) act[na++] = o;
          }
        }
        if (hi < 0.4) {
          for (let y = ty; y < ty1; y++) for (let i = (y * W + tx) * 4 + 3, e = (y * W + tx1) * 4; i < e; i += 4) d[i] = 0;
          continue;
        }
        if (J && lo >= 3.5) {
          for (let y = ty; y < ty1; y++)
            for (let x = tx, i = (y * W + tx) * 4; x < tx1; x++, i += 4) {
              const c = J(x + 0.5, y + 0.5, 0, 0, 1);
              d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = flatA;
            }
          continue;
        }
        if (!J && (lo >= 3.5 || (!shade && lo >= 1.2))) {
          for (let y = ty; y < ty1; y++)
            for (let i = (y * W + tx) * 4, e = (y * W + tx1) * 4; i < e; i += 4) {
              d[i] = flat[0]; d[i + 1] = flat[1]; d[i + 2] = flat[2]; d[i + 3] = flatA;
            }
          continue;
        }
        for (let y = ty; y < ty1; y++) {
          const Y = y + 0.5;
          for (let x = tx, i = (y * W + tx) * 4; x < tx1; x++, i += 4) {
            const X = x + 0.5;
            let f = 0, gx = 0, gy = 0;
            for (let k = 0; k < na; k++) {
              const o = act[k];
              let dx = X - P[o], dy = Y - P[o + 1];
              if (P[o + 5]) {
                let t = (dx * P[o + 2] + dy * P[o + 3]) * P[o + 5];
                t = t < 0 ? 0 : t > 1 ? 1 : t;
                dx -= t * P[o + 2];
                dy -= t * P[o + 3];
              }
              const d2 = dx * dx + dy * dy + 0.01;
              const fi = P[o + 4] / d2;
              f += fi;
              const q = (-2 * fi) / d2;
              gx += q * dx;
              gy += q * dy;
            }
            if (f < 0.4) {
              d[i + 3] = 0;
              continue;
            }
            const si = 1 / Math.sqrt(f);
            const g = Math.sqrt(gx * gx + gy * gy) + 1e-9;
            const e = (1 - si) / (0.5 * si * si * si * g + 1e-9);
            let a = e + 0.5;
            if (a <= 0) {
              d[i + 3] = 0;
              continue;
            }
            if (a > 1) a = 1;
            if (!shade) {
              d[i] = C[0]; d[i + 1] = C[1]; d[i + 2] = C[2];
              d[i + 3] = a * opacity * 255;
              continue;
            }
            // Bevel profile: a quarter circle of radius B from the edge inward.
            // Deep inside (high field) is flat, whatever the local ball says.
            let t = e / B;
            const tf = (f - 1) * 0.4;
            if (tf > t) t = tf;
            if (t >= 1 && J) {
              const c = J(X, Y, 0, 0, 1);
              d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = a * flatA;
              continue;
            }
            if (t >= 1) {
              d[i] = flat[0]; d[i + 1] = flat[1]; d[i + 2] = flat[2]; d[i + 3] = a * flatA;
              continue;
            }
            if (t < 0) t = 0;
            const u = 1 - t;
            const slope = u / Math.sqrt(Math.max(1 - u * u, 0.0004));
            const ox = -gx / g, oy = -gy / g;
            let nx = ox * slope, ny = oy * slope;
            const inv = 1 / Math.sqrt(nx * nx + ny * ny + 1);
            nx *= inv; ny *= inv;
            const nz = inv;
            if (J) {
              const c = J(X, Y, nx, ny, nz);
              d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = a * flatA;
              continue;
            }
            let diff = nx * lx + ny * ly + nz * lz;
            diff = diff < 0 ? 0 : diff;
            let nh = nx * hx + ny * hy + nz * hz;
            nh = nh < 0 ? 0 : nh;
            const n2 = nh * nh, n4 = n2 * n2, n8 = n4 * n4, n16 = n8 * n8, n32 = n16 * n16;
            const spec = (n32 * n16 * 0.95 + n4 * 0.1) * gloss;
            const rim = (1 - nz) * (1 - nz) * contrast;
            let k = diff * 1.2;
            k = k > 1 ? 1 : k;
            k = (1 - contrast) * 0.85 + contrast * k;
            let r = Dp[0] + (C[0] - Dp[0]) * k;
            let gg = Dp[1] + (C[1] - Dp[1]) * k;
            let b = Dp[2] + (C[2] - Dp[2]) * k;
            const rl = rim * 0.6;
            r += (Lt[0] - r) * rl; gg += (Lt[1] - gg) * rl; b += (Lt[2] - b) * rl;
            r += (255 - r) * spec; gg += (255 - gg) * spec; b += (255 - b) * spec;
            d[i] = r; d[i + 1] = gg; d[i + 2] = b;
            d[i + 3] = a * opacity * 255;
          }
        }
      }
    }
    this.ctx.putImageData(this.img, 0, 0, ux0, uy0, ux1 - ux0, uy1 - uy0);
  }
}

// Distance from (x, y) to the capsule segment stored at P[o].
function segDist2(x, y, P, o) {
  let dx = x - P[o], dy = y - P[o + 1];
  let t = (dx * P[o + 2] + dy * P[o + 3]) * P[o + 5];
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  dx -= t * P[o + 2];
  dy -= t * P[o + 3];
  return dx * dx + dy * dy;
}
function segDist(x, y, P, o) {
  return Math.sqrt(segDist2(x, y, P, o));
}
