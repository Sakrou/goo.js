// Liquid chrome texture, generated once in the browser, tileable.
//
// A height field made of domain-warped fractal noise (noise fed its own output, twice),
// lit like embossed metal: deep folds go dark, ridges catch a white specular streak.
// By default a smooth pink satin; raise warp, octaves and relief for crumpled marble.
// Every number is a parameter, so you can recreate a look or invent one.

const cache = new Map();

export const textureDefaults = {
  width: 420, // tile size in CSS px
  height: 166,
  scale: 2, // noise cells across the tile: lower = bigger swirls
  warp: 1.4, // how much the noise bends itself: 0 = plain clouds, 3+ = marbled liquid
  octaves: 3,
  relief: 1.1, // bump strength: flat paint ... deep folds
  shine: 1, // specular streaks
  seed: 13,
  low: 0.25, // height under which it is all fold
  high: 0.85, // height over which it is all crest
  light: '#FFE6F3', // ridges
  color: '#FF7DC0', // body
  deep: '#B0005F', // folds
};

/** Returns a promise of an object URL (image/png) for CSS backgrounds. */
export function liquidTexture(opts = {}) {
  const o = { ...textureDefaults, ...opts };
  const key = JSON.stringify(o);
  if (!cache.has(key)) cache.set(key, new Promise((res) => idle(() => res(render(o)))));
  return cache.get(key);
}

function idle(fn) {
  (globalThis.requestIdleCallback || ((f) => setTimeout(f, 1)))(fn, { timeout: 400 });
}

// Tileable height field (0..1): domain-warped fractal noise, noise fed its own output twice.
export function heightField(o, W, H) {
  const P = Math.max(1, Math.round(o.scale)); // lattice period across x
  const PY = Math.max(1, Math.round((o.scale * H) / W));
  const perm = new Uint8Array(512);
  let s = o.seed * 9301 + 49297;
  for (let i = 0; i < 256; i++) perm[i] = i;
  for (let i = 255; i > 0; i--) {
    s = (s * 9301 + 49297) % 233280;
    const j = Math.floor((s / 233280) * (i + 1));
    [perm[i], perm[j]] = [perm[j], perm[i]];
  }
  for (let i = 0; i < 256; i++) perm[256 + i] = perm[i];
  const val = new Float32Array(256);
  for (let i = 0; i < 256; i++) val[i] = perm[i] / 255;

  // Periodic value noise: lattice wraps every px cells in x and py cells in y.
  const noise = (x, y, px, py) => {
    const xi = Math.floor(x), yi = Math.floor(y);
    const fx = x - xi, fy = y - yi;
    const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
    const x0 = ((xi % px) + px) % px, x1 = (x0 + 1) % px;
    const y0 = ((yi % py) + py) % py, y1 = (y0 + 1) % py;
    const a = val[perm[perm[x0] + y0]], b = val[perm[perm[x1] + y0]];
    const c = val[perm[perm[x0] + y1]], d = val[perm[perm[x1] + y1]];
    return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
  };
  const fbm = (x, y) => {
    let v = 0, amp = 0.5, f = 1, norm = 0;
    for (let i = 0; i < o.octaves; i++) {
      v += amp * noise(x * f, y * f, P * f, PY * f);
      norm += amp;
      amp *= 0.5;
      f *= 2;
    }
    return v / norm;
  };

  const h = new Float32Array(W * H);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const u = (x / W) * P, v = (y / H) * PY;
      const qx = fbm(u + 0.0, v + 0.0), qy = fbm(u + 5.2, v + 1.3);
      const rx = fbm(u + o.warp * qx + 1.7, v + o.warp * qy + 9.2);
      const ry = fbm(u + o.warp * qx + 8.3, v + o.warp * qy + 2.8);
      h[y * W + x] = fbm(u + o.warp * rx, v + o.warp * ry);
    }
  return h;
}

const skins = new Map();
/**
 * Skin for the jelly shading: a square tileable map of swirls, stretched to 0..1.
 * Sync and cached (about 20 ms the first time).
 */
export function skinMap({ size = 128, scale = 2, warp = 2.2, octaves = 3, seed = 5 } = {}) {
  const key = [size, scale, warp, octaves, seed].join();
  if (!skins.has(key)) {
    const h = heightField({ scale, warp, octaves, seed }, size, size);
    let lo = 1, hi = 0;
    for (const v of h) (lo = v < lo ? v : lo), (hi = v > hi ? v : hi);
    for (let i = 0; i < h.length; i++) h[i] = (h[i] - lo) / (hi - lo || 1);
    skins.set(key, { data: h, size });
  }
  return skins.get(key);
}

function render(o) {
  const W = Math.round(o.width), H = Math.round(o.height);
  const h = heightField(o, W, H);

  const hex = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
  const L = hex(o.light), C = hex(o.color), D = hex(o.deep);
  let lx = -0.5, ly = -0.6, lz = 0.62;
  const il = 1 / Math.hypot(lx, ly, lz);
  lx *= il; ly *= il; lz *= il;
  let hx = lx, hy = ly, hz = lz + 1;
  const ih = 1 / Math.hypot(hx, hy, hz);
  hx *= ih; hy *= ih; hz *= ih;

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(W, H);
  const d = img.data;
  const k = o.relief * W * 0.06;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const at = (xx, yy) => h[((yy + H) % H) * W + ((xx + W) % W)];
      const dx = (at(x + 1, y) - at(x - 1, y)) * k, dy = (at(x, y + 1) - at(x, y - 1)) * k;
      const inv = 1 / Math.sqrt(dx * dx + dy * dy + 1);
      const nx = -dx * inv, ny = -dy * inv, nz = inv;
      const diff = Math.max(0, nx * lx + ny * ly + nz * lz);
      let sp = Math.max(0, nx * hx + ny * hy + nz * hz);
      sp = sp ** 28 * o.shine;
      // Folds (low height) sink toward the deep color.
      // Height sets the tone (folds dark, crests light), light sets the relief on top.
      const hv = h[y * W + x];
      let ht = (hv - o.low) / (o.high - o.low);
      ht = ht < 0 ? 0 : ht > 1 ? 1 : ht * ht * (3 - 2 * ht);
      const t = Math.min(1, (0.35 + 0.65 * ht) * (0.45 + diff * 0.75));
      let r = D[0] + (C[0] - D[0]) * t, g = D[1] + (C[1] - D[1]) * t, b = D[2] + (C[2] - D[2]) * t;
      const rim = (1 - nz) * 0.5;
      r += (L[0] - r) * rim; g += (L[1] - g) * rim; b += (L[2] - b) * rim;
      r += (255 - r) * sp; g += (255 - g) * sp; b += (255 - b) * sp;
      const i = (y * W + x) * 4;
      d[i] = r; d[i + 1] = g; d[i + 2] = b; d[i + 3] = 255;
    }
  ctx.putImageData(img, 0, 0);
  return new Promise((res) => canvas.toBlob((bl) => res(URL.createObjectURL(bl)), 'image/png'));
}
