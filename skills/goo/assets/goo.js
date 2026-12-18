/*! goo.js v0.1.0 | MIT | github.com/sakrou/goo.js */

// src/core/ticker.js
var STEP = 1 / 120;
var MAX_STEPS = 10;
var sims = /* @__PURE__ */ new Set();
var raf = 0;
var last = 0;
var acc = 0;
var manual = false;
function frame(t) {
  raf = 0;
  const dt = last ? Math.min((t - last) / 1e3, 0.1) : STEP;
  last = t;
  tick(dt);
}
function tick(dt) {
  acc += dt;
  let n = 0;
  while (acc >= STEP && n < MAX_STEPS) {
    for (const s of sims) if (s.awake && s.visible !== false) s.step(STEP);
    acc -= STEP;
    n++;
  }
  if (n === MAX_STEPS) acc = 0;
  let busy = false;
  for (const s of sims) {
    if (!s.awake || s.visible === false) continue;
    s.render();
    if (s.settled()) s.awake = false;
    else busy = true;
  }
  if (busy) request();
  else last = 0;
}
function request() {
  if (manual || raf || typeof document === "undefined" || document.hidden) return;
  raf = requestAnimationFrame(frame);
}
var ticker = {
  STEP,
  add(sim) {
    sims.add(sim);
    this.wake(sim);
  },
  remove(sim) {
    sims.delete(sim);
  },
  /** Wake a simulation (after a pointer event, a resize, a new value). */
  wake(sim) {
    sim.awake = true;
    request();
  },
  /**
   * Manual clock, for tests and frame-perfect recordings:
   * ticker.manual(true); ticker.advance(1000 / 30);
   */
  manual(on = true) {
    manual = on;
    if (on && raf) cancelAnimationFrame(raf), raf = 0;
    if (!on) last = 0, request();
  },
  advance(ms) {
    tick(ms / 1e3);
  },
  get size() {
    return sims.size;
  }
};
if (typeof document !== "undefined") {
  document.addEventListener("visibilitychange", () => {
    last = 0;
    if (!document.hidden) {
      for (const s of sims) if (s.awake) return request();
    }
  });
}

// src/core/materials.js
var materials = {
  // Balanced jelly. The default.
  gel: { tension: 260, mass: 1, damping: 14, stick: 1, surface: 0.5 },
  // Wobbly, very sticky, long jiggle.
  slime: { tension: 140, mass: 1.3, damping: 7, stick: 1.6, surface: 0.8 },
  // Heavy and slow, no bounce, stretches a lot before letting go.
  honey: { tension: 70, mass: 1.8, damping: 22, stick: 2.4, surface: 1 },
  // Snappy and elastic, bounces back fast.
  gum: { tension: 420, mass: 0.8, damping: 9, stick: 0.7, surface: 0.35 }
};
var KEYS = ["tension", "mass", "damping", "stick", "surface"];
function defineMaterial(name, props) {
  materials[name] = { ...materials.gel, ...props };
  return materials[name];
}
var reduce = typeof matchMedia !== "undefined" ? matchMedia("(prefers-reduced-motion: reduce)") : { matches: false };
function prefersReducedMotion() {
  return reduce.matches;
}
function resolveMaterial(el) {
  const base = materials[el.getAttribute("material")] || materials.gel;
  const m = { ...base };
  for (const k of KEYS) {
    const v = parseFloat(el.getAttribute(k));
    if (Number.isFinite(v)) m[k] = v;
  }
  m.mass = Math.max(0.05, m.mass);
  m.tension = Math.max(1, m.tension);
  if (reduce.matches) {
    m.tension = 600;
    m.damping = 2 * Math.sqrt(600 * m.mass);
    m.stick = 0;
  }
  return m;
}
var MATERIAL_ATTRS = ["material", ...KEYS];

// src/core/color.js
var DEFAULTS = {
  color: "#FF168D",
  light: "#F5A5D1",
  deep: "#F50091",
  ink: "#09090B"
};
var probe;
var cache = /* @__PURE__ */ new Map();
function parseColor(str) {
  str = (str || "").trim();
  if (cache.has(str)) return cache.get(str);
  probe ||= document.createElement("canvas").getContext("2d");
  probe.fillStyle = "#000";
  probe.fillStyle = str;
  const s = probe.fillStyle;
  let out;
  if (s[0] === "#") {
    out = [parseInt(s.slice(1, 3), 16), parseInt(s.slice(3, 5), 16), parseInt(s.slice(5, 7), 16), 1];
  } else {
    const n = s.match(/[\d.]+/g).map(Number);
    out = [n[0], n[1], n[2], n[3] ?? 1];
  }
  cache.set(str, out);
  return out;
}
function readPalette(el) {
  const cs = getComputedStyle(el);
  const get = (name, def) => cs.getPropertyValue(`--goo-${name}`).trim() || def;
  const color = el.getAttribute("color") || get("color", DEFAULTS.color);
  return {
    color: parseColor(color),
    light: parseColor(get("light", DEFAULTS.light)),
    deep: parseColor(get("deep", DEFAULTS.deep)),
    ink: parseColor(get("ink", DEFAULTS.ink)),
    css: { color, light: get("light", DEFAULTS.light), deep: get("deep", DEFAULTS.deep) }
  };
}
function mix(a, b, t) {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, 1];
}
function rgba(c, a = 1) {
  return `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
}

// src/core/element.js
var GooElement = class extends HTMLElement {
  /** Extra attributes a component wants to observe. */
  static attrs = [];
  static get observedAttributes() {
    return [...MATERIAL_ATTRS, "color", ...this.attrs];
  }
  constructor() {
    super();
    this.awake = false;
    this.visible = true;
    this.root = this.attachShadow({ mode: "open" });
  }
  connectedCallback() {
    if (!this._ready) {
      this._ready = true;
      this.setup();
    }
    this.mat = resolveMaterial(this);
    this.pal = readPalette(this);
    this._ro = new ResizeObserver(() => {
      this.layout();
      this.wake();
    });
    this._ro.observe(this);
    this._io = new IntersectionObserver(([e]) => {
      this.visible = e.isIntersecting;
      if (this.visible) this.wake();
    });
    this._io.observe(this);
    ticker.add(this);
  }
  disconnectedCallback() {
    this._ro?.disconnect();
    this._io?.disconnect();
    ticker.remove(this);
  }
  attributeChangedCallback(name, old, val) {
    if (!this._ready || old === val) return;
    if (name === "color") this.pal = readPalette(this);
    else if (MATERIAL_ATTRS.includes(name)) this.mat = resolveMaterial(this);
    this.changed?.(name, val);
    this.wake();
  }
  /** Re-read CSS custom properties (--goo-color...) after a theme change. */
  refresh() {
    this.pal = readPalette(this);
    this.mat = resolveMaterial(this);
    this.layout();
    this.wake();
  }
  wake() {
    if (this._ready) ticker.wake(this);
  }
  /** Pointer position relative to the element, with velocity in px/s. */
  track(e, p, ox = 0, oy = 0) {
    const r = this.getBoundingClientRect();
    const x = e.clientX - r.left + ox, y = e.clientY - r.top + oy;
    const t = e.timeStamp || performance.now();
    if (p.t && t > p.t) {
      const dt = (t - p.t) / 1e3;
      const clamp = (v) => Math.max(-900, Math.min(900, v));
      p.vx = clamp((x - p.x) / dt);
      p.vy = clamp((y - p.y) / dt);
    }
    p.x = x;
    p.y = y;
    p.t = t;
  }
  setup() {
  }
  layout() {
  }
  step() {
  }
  render() {
  }
  settled() {
    return true;
  }
};
for (const k of [...MATERIAL_ATTRS, "color"]) {
  Object.defineProperty(GooElement.prototype, k, {
    get() {
      return this.getAttribute(k);
    },
    set(v) {
      v == null ? this.removeAttribute(k) : this.setAttribute(k, v);
    }
  });
}
function define(name, cls) {
  if (!customElements.get(name)) customElements.define(name, cls);
}
function canvasCtx(canvas, w, h) {
  const dpr = Math.min(globalThis.devicePixelRatio || 1, 2);
  canvas.width = Math.ceil(w * dpr);
  canvas.height = Math.ceil(h * dpr);
  canvas.style.width = w + "px";
  canvas.style.height = h + "px";
  const ctx = canvas.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return ctx;
}

// src/core/spring.js
var Spring = class {
  constructor(value = 0) {
    this.x = value;
    this.v = 0;
    this.target = value;
  }
  step(dt, m, k = m.tension, c = m.damping) {
    const f = -k * (this.x - this.target) - c * this.v;
    this.v += f / m.mass * dt;
    this.x += this.v * dt;
  }
  snap(v = this.target) {
    this.x = this.target = v;
    this.v = 0;
  }
  rest(eps = 0.01) {
    return Math.abs(this.v) < eps && Math.abs(this.x - this.target) < eps;
  }
};
var Spring2 = class {
  constructor(x = 0, y = 0) {
    this.x = x;
    this.y = y;
    this.vx = 0;
    this.vy = 0;
    this.tx = x;
    this.ty = y;
  }
  step(dt, m, k = m.tension, c = m.damping) {
    this.vx += (-k * (this.x - this.tx) - c * this.vx) / m.mass * dt;
    this.vy += (-k * (this.y - this.ty) - c * this.vy) / m.mass * dt;
    this.x += this.vx * dt;
    this.y += this.vy * dt;
  }
  set(x, y) {
    this.tx = x;
    this.ty = y;
  }
  snap(x = this.tx, y = this.ty) {
    this.x = this.tx = x;
    this.y = this.ty = y;
    this.vx = this.vy = 0;
  }
  rest(eps = 0.05) {
    return Math.abs(this.vx) < eps && Math.abs(this.vy) < eps && Math.abs(this.x - this.tx) < eps && Math.abs(this.y - this.ty) < eps;
  }
};

// src/core/softbody.js
var SoftBody = class {
  constructor(count = 48) {
    this.n = count;
    this.px = new Float32Array(count);
    this.py = new Float32Array(count);
    this.vx = new Float32Array(count);
    this.vy = new Float32Array(count);
    this.rx = new Float32Array(count);
    this.ry = new Float32Array(count);
    this.nx = new Float32Array(count);
    this.ny = new Float32Array(count);
    this.center = new Spring2();
    this.sx = new Spring(1);
    this.sy = new Spring(1);
    this.pointer = { x: 0, y: 0, vx: 0, vy: 0, inside: false, near: false, down: false };
    this.reach = 70;
    this.bulge = 9;
    this.dent = 7;
    this.squash = [1.035, 0.9];
    this.plop = 60;
  }
  /** Sample a rounded rectangle (w x h, radius r) evenly along its perimeter. */
  shape(w, h, r, cx = w / 2, cy = h / 2) {
    r = Math.min(r, w / 2, h / 2);
    const sw = w - 2 * r, sh = h - 2 * r, arc = Math.PI / 2 * r;
    const per = 2 * sw + 2 * sh + 4 * arc;
    const segs = [
      [sw, (t) => [-w / 2 + r + t, -h / 2, 0, -1]],
      [arc, (t) => corner(w / 2 - r, -h / 2 + r, -Math.PI / 2 + t / r)],
      [sh, (t) => [w / 2, -h / 2 + r + t, 1, 0]],
      [arc, (t) => corner(w / 2 - r, h / 2 - r, t / r)],
      [sw, (t) => [w / 2 - r - t, h / 2, 0, 1]],
      [arc, (t) => corner(-w / 2 + r, h / 2 - r, Math.PI / 2 + t / r)],
      [sh, (t) => [-w / 2, h / 2 - r - t, -1, 0]],
      [arc, (t) => corner(-w / 2 + r, -h / 2 + r, Math.PI + t / r)]
    ];
    function corner(ox, oy, a) {
      const c = Math.cos(a), s = Math.sin(a);
      return [ox + c * r, oy + s * r, c, s];
    }
    const first = !this.w;
    for (let i = 0; i < this.n; i++) {
      let t = i / this.n * per;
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
          const amp = p.down ? -this.dent : this.bulge * stick;
          tx += this.nx[i] * amp * w;
          ty += this.ny[i] * amp * w;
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
    p.vx *= 0.9;
    p.vy *= 0.9;
  }
  settled() {
    if (this.pointer.near && (Math.abs(this.pointer.vx) > 1 || Math.abs(this.pointer.vy) > 1)) return false;
    if (!this.center.rest() || !this.sx.rest(5e-4) || !this.sy.rest(5e-4)) return false;
    for (let i = 0; i < this.n; i++) if (Math.abs(this.vx[i]) > 0.5 || Math.abs(this.vy[i]) > 0.5) return false;
    return true;
  }
  /** Smooth closed path (Catmull-Rom to cubic Bezier) through the ring. */
  path(target, ox = 0, oy = 0) {
    const { px, py, n } = this;
    const svg = !target;
    let out = "";
    const P2 = (i) => [px[(i + n) % n] + ox, py[(i + n) % n] + oy];
    const [sx, sy] = P2(0);
    if (svg) out += `M${sx.toFixed(1)} ${sy.toFixed(1)}`;
    else target.moveTo(sx, sy);
    for (let i = 0; i < n; i++) {
      const [x0, y0] = P2(i - 1), [x1, y1] = P2(i), [x2, y2] = P2(i + 1), [x3, y3] = P2(i + 2);
      const c1x = x1 + (x2 - x0) / 6, c1y = y1 + (y2 - y0) / 6;
      const c2x = x2 - (x3 - x1) / 6, c2y = y2 - (y3 - y1) / 6;
      if (svg)
        out += `C${c1x.toFixed(1)} ${c1y.toFixed(1)} ${c2x.toFixed(1)} ${c2y.toFixed(1)} ${x2.toFixed(1)} ${y2.toFixed(1)}`;
      else target.bezierCurveTo(c1x, c1y, c2x, c2y, x2, y2);
    }
    if (svg) return out + "Z";
    target.closePath();
    return target;
  }
};

// src/core/texture.js
var cache2 = /* @__PURE__ */ new Map();
var textureDefaults = {
  width: 420,
  // tile size in CSS px
  height: 166,
  scale: 2,
  // noise cells across the tile: lower = bigger swirls
  warp: 1.4,
  // how much the noise bends itself: 0 = plain clouds, 3+ = marbled liquid
  octaves: 3,
  relief: 1.1,
  // bump strength: flat paint ... deep folds
  shine: 1,
  // specular streaks
  seed: 13,
  low: 0.25,
  // height under which it is all fold
  high: 0.85,
  // height over which it is all crest
  light: "#FFE6F3",
  // ridges
  color: "#FF7DC0",
  // body
  deep: "#B0005F"
  // folds
};
function liquidTexture(opts = {}) {
  const o = { ...textureDefaults, ...opts };
  const key = JSON.stringify(o);
  if (!cache2.has(key)) cache2.set(key, new Promise((res) => idle(() => res(render(o)))));
  return cache2.get(key);
}
function idle(fn) {
  (globalThis.requestIdleCallback || ((f) => setTimeout(f, 1)))(fn, { timeout: 400 });
}
function heightField(o, W, H) {
  const P2 = Math.max(1, Math.round(o.scale));
  const PY = Math.max(1, Math.round(o.scale * H / W));
  const perm = new Uint8Array(512);
  let s = o.seed * 9301 + 49297;
  for (let i = 0; i < 256; i++) perm[i] = i;
  for (let i = 255; i > 0; i--) {
    s = (s * 9301 + 49297) % 233280;
    const j = Math.floor(s / 233280 * (i + 1));
    [perm[i], perm[j]] = [perm[j], perm[i]];
  }
  for (let i = 0; i < 256; i++) perm[256 + i] = perm[i];
  const val = new Float32Array(256);
  for (let i = 0; i < 256; i++) val[i] = perm[i] / 255;
  const noise = (x, y, px, py) => {
    const xi = Math.floor(x), yi = Math.floor(y);
    const fx = x - xi, fy = y - yi;
    const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
    const x0 = (xi % px + px) % px, x1 = (x0 + 1) % px;
    const y0 = (yi % py + py) % py, y1 = (y0 + 1) % py;
    const a = val[perm[perm[x0] + y0]], b = val[perm[perm[x1] + y0]];
    const c = val[perm[perm[x0] + y1]], d = val[perm[perm[x1] + y1]];
    return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
  };
  const fbm = (x, y) => {
    let v = 0, amp = 0.5, f = 1, norm3 = 0;
    for (let i = 0; i < o.octaves; i++) {
      v += amp * noise(x * f, y * f, P2 * f, PY * f);
      norm3 += amp;
      amp *= 0.5;
      f *= 2;
    }
    return v / norm3;
  };
  const h = new Float32Array(W * H);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const u = x / W * P2, v = y / H * PY;
      const qx = fbm(u + 0, v + 0), qy = fbm(u + 5.2, v + 1.3);
      const rx = fbm(u + o.warp * qx + 1.7, v + o.warp * qy + 9.2);
      const ry = fbm(u + o.warp * qx + 8.3, v + o.warp * qy + 2.8);
      h[y * W + x] = fbm(u + o.warp * rx, v + o.warp * ry);
    }
  return h;
}
var skins = /* @__PURE__ */ new Map();
function skinMap({ size = 128, scale = 2, warp = 2.2, octaves = 3, seed = 5 } = {}) {
  const key = [size, scale, warp, octaves, seed].join();
  if (!skins.has(key)) {
    const h = heightField({ scale, warp, octaves, seed }, size, size);
    let lo = 1, hi = 0;
    for (const v of h) lo = v < lo ? v : lo, hi = v > hi ? v : hi;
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
  lx *= il;
  ly *= il;
  lz *= il;
  let hx = lx, hy = ly, hz = lz + 1;
  const ih = 1 / Math.hypot(hx, hy, hz);
  hx *= ih;
  hy *= ih;
  hz *= ih;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  const img = ctx.createImageData(W, H);
  const d = img.data;
  const k = o.relief * W * 0.06;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const at = (xx, yy) => h[(yy + H) % H * W + (xx + W) % W];
      const dx = (at(x + 1, y) - at(x - 1, y)) * k, dy = (at(x, y + 1) - at(x, y - 1)) * k;
      const inv = 1 / Math.sqrt(dx * dx + dy * dy + 1);
      const nx = -dx * inv, ny = -dy * inv, nz = inv;
      const diff = Math.max(0, nx * lx + ny * ly + nz * lz);
      let sp = Math.max(0, nx * hx + ny * hy + nz * hz);
      sp = sp ** 28 * o.shine;
      const hv = h[y * W + x];
      let ht = (hv - o.low) / (o.high - o.low);
      ht = ht < 0 ? 0 : ht > 1 ? 1 : ht * ht * (3 - 2 * ht);
      const t = Math.min(1, (0.35 + 0.65 * ht) * (0.45 + diff * 0.75));
      let r = D[0] + (C[0] - D[0]) * t, g = D[1] + (C[1] - D[1]) * t, b = D[2] + (C[2] - D[2]) * t;
      const rim = (1 - nz) * 0.5;
      r += (L[0] - r) * rim;
      g += (L[1] - g) * rim;
      b += (L[2] - b) * rim;
      r += (255 - r) * sp;
      g += (255 - g) * sp;
      b += (255 - b) * sp;
      const i = (y * W + x) * 4;
      d[i] = r;
      d[i + 1] = g;
      d[i + 2] = b;
      d[i + 3] = 255;
    }
  ctx.putImageData(img, 0, 0);
  return new Promise((res) => canvas.toBlob((bl) => res(URL.createObjectURL(bl)), "image/png"));
}

// src/core/jelly.js
var toLin = (c) => {
  c /= 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};
var lin3 = (c) => [toLin(c[0]), toLin(c[1]), toLin(c[2])];
var norm = (x, y, z) => {
  const l = Math.hypot(x, y, z);
  return [x / l, y / l, z / l];
};
var TOP = 8;
var TN = 4096;
var TONE = new Uint8ClampedArray(TN);
for (let i = 0; i < TN; i++) {
  const x = (i / (TN - 1)) ** 2 * TOP;
  let v = x * (2.51 * x + 0.03) / (x * (2.43 * x + 0.59) + 0.14);
  v = v < 0 ? 0 : v > 1 ? 1 : v;
  TONE[i] = 255 * (v <= 31308e-7 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055) + 0.5;
}
var TK = (TN - 1) / Math.sqrt(TOP);
var tone = (x) => x <= 0 ? TONE[0] : x >= TOP ? TONE[TN - 1] : TONE[Math.sqrt(x) * TK | 0];
var sstep = (a, b, x) => {
  const t = x <= a ? 0 : x >= b ? 1 : (x - a) / (b - a);
  return t * t * (3 - 2 * t);
};
var jellyDefaults = {
  rough: 0.2,
  // base roughness
  clear: 1,
  // clearcoat strength
  sheen: 0.7,
  iri: 0.22,
  // iridescence
  skin: 0.5,
  // how much the swirl ramp tints the body
  size: 60,
  // swirl size, CSS px
  x: 0,
  // skin offset, CSS px
  y: 0,
  wobble: 0,
  // surface ripples, 0..1
  t: 0,
  // time, s
  r: 40
  // ripple scale, CSS px
};
function jelly(pal, o, scale, light) {
  o = { ...jellyDefaults, ...o };
  const C = lin3(pal.color), Lt = lin3(pal.light), Dp = lin3(pal.deep);
  const Dk = [Dp[0] * 0.3, Dp[1] * 0.3, Dp[2] * 0.3];
  const lean = light || [0, 0];
  const K = norm(-3 + lean[0] * 3, -4 + lean[1] * 3, 4), KI = [2.2, 2.07, 2.12];
  const R = norm(3.5, -1.5, -4), RI = [C[0] * 5, C[1] * 5, C[2] * 5];
  const F = norm(2, 3, 3), FI = [Lt[0] * 0.8, Lt[1] * 0.8, Lt[2] * 0.8];
  const lights = [[K, KI], [R, RI], [F, FI]].map(([L, I]) => {
    const H = norm(L[0], L[1], L[2] + 1);
    const f = 1 - H[2], f2 = f * f;
    return { L, I, H, fr: 0.036 + 0.964 * f2 * f2 * f };
  });
  const KH = lights[0].H;
  const WIN = norm(-0.55 + lean[0] * 0.4, -0.75 + lean[1] * 0.4, 0.45);
  const map = skinMap(), MS = map.size, M = map.data;
  const tex = MS / 2 / (o.size * scale);
  const ox = o.x * scale, oy = o.y * scale;
  const wk = 5 / (o.r * scale), wt = o.t, wa = o.wobble * 0.55;
  const sheenN = (2 + 8.16) / (2 * Math.PI) * 0.35 * o.sheen;
  const clear = o.clear, skin = o.skin, iri = o.iri, rough0 = o.rough;
  const ccA2 = 0.0225 * 0.0225, ccK = 0.25 * 0.04 * clear * 2.2;
  const out = [0, 0, 0];
  const RAMP = new Float32Array(1024);
  for (let i = 0; i < 256; i++) {
    const lum = i / 255;
    const k1 = sstep(0.05, 0.35, lum), k2 = sstep(0.45, 0.9, lum);
    for (let c = 0; c < 3; c++) {
      let v = Dk[c] + (Dp[c] - Dk[c]) * k1;
      v += (Lt[c] - v) * k2;
      RAMP[i * 4 + c] = C[c] + (v - C[c]) * skin;
    }
    const r = rough0 + (0.35 - lum) * 0.22;
    RAMP[i * 4 + 3] = r < 0.06 ? 0.06 : r > 0.6 ? 0.6 : r;
  }
  const IRI = new Float32Array(768);
  for (let i = 0; i < 256; i++) {
    const ph = i / 255 * 10.05;
    IRI[i] = 1 + o.iri * Math.cos(ph);
    IRI[256 + i] = 1 + o.iri * Math.cos(ph - 2.1);
    IRI[512 + i] = 1 + o.iri * Math.cos(ph - 4.2);
  }
  function shade(X, Y, nx, ny, nz) {
    let u = (X - ox) * tex, v = (Y - oy) * tex;
    u -= Math.floor(u / MS) * MS;
    v -= Math.floor(v / MS) * MS;
    const iu = u | 0, iv = v | 0, fu = u - iu, fv = v - iv;
    const iu1 = iu + 1 === MS ? 0 : iu + 1, iv1 = iv + 1 === MS ? 0 : iv + 1;
    const a = M[iv * MS + iu], b = M[iv * MS + iu1], c = M[iv1 * MS + iu], d = M[iv1 * MS + iu1];
    const lum = 0.12 + 0.55 * (a + (b - a) * fu + (c - a) * fv + (a - b - c + d) * fu * fv);
    if (wa > 0.01) {
      const sx = Math.sin(X * wk + wt * 7) * Math.sin(Y * wk * 0.9 - wt * 6.1);
      const sy = Math.sin(X * wk * 1.7 - wt * 9) * Math.sin(Y * wk * 1.5 + wt * 8.3);
      const k = wa * (1 - nz * 0.5);
      nx += sx * k;
      ny += sy * k;
      const il = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz);
      nx *= il;
      ny *= il;
      nz *= il;
    }
    const li4 = (lum * 255 | 0) * 4;
    const ar = RAMP[li4], ag = RAMP[li4 + 1], ab = RAMP[li4 + 2], rough = RAMP[li4 + 3];
    const al = rough * rough, a2 = al * al, kv = al * 0.5;
    const nv = nz < 1e-3 ? 1e-3 : nz;
    const q = 1 - nv, q2 = q * q, fv5 = q2 * q2 * q;
    const ccF = (0.04 + 0.96 * fv5) * clear;
    const ed = (0.25 + 0.75 * sstep(-0.3, 1, -ny)) * 0.55;
    let r = ar * ed, g = ag * ed, bl = ab * ed;
    const rx = 2 * nz * nx, ry = 2 * nz * ny, rz = 2 * nz * nz - 1;
    const envR = 0.25 + 0.75 * sstep(-0.3, 1, -ry);
    const win = sstep(0.82, 0.96, rx * WIN[0] + ry * WIN[1] + rz * WIN[2]);
    const fEnv = 0.04 + (Math.max(1 - rough, 0.04) - 0.04) * fv5;
    const es = fEnv * (envR * 0.85 * (1 - rough * 0.7) + win * 2 * (1 - rough));
    r += es;
    g += es;
    bl += es;
    const gv = nv * (1 - kv) + kv;
    for (let i = 0; i < 3; i++) {
      const li = lights[i], L = li.L, H = li.H, I = li.I;
      const nl = nx * L[0] + ny * L[1] + nz * L[2];
      if (nl <= 0) continue;
      let nh = nx * H[0] + ny * H[1] + nz * H[2];
      nh = nh < 0 ? 0 : nh;
      const dd = nh * nh * (a2 - 1) + 1;
      const spec = a2 / (Math.PI * dd * dd) * li.fr * nl / (4 * (nl * (1 - kv) + kv) * gv);
      const s2 = 1 - nh * nh, s4 = s2 * s2;
      const sh = sheenN * s4 * s4 * nl / (4 * (nl + nv - nl * nv));
      const dif = nl * 0.3183;
      r += (ar * dif + spec + sh * Lt[0]) * I[0];
      g += (ag * dif + spec + sh * Lt[1]) * I[1];
      bl += (ab * dif + spec + sh * Lt[2]) * I[2];
    }
    const ccA = 1 - ccF;
    r *= ccA;
    g *= ccA;
    bl *= ccA;
    let cc = ccF * (envR * 0.6 + win * 3.2);
    const knl = nx * K[0] + ny * K[1] + nz * K[2];
    if (knl > 0) {
      const nh = nx * KH[0] + ny * KH[1] + nz * KH[2];
      if (nh > 0.9) {
        const dd = nh * nh * (ccA2 - 1) + 1;
        cc += Math.min(60, ccA2 / (Math.PI * dd * dd)) * ccK * knl;
      }
    }
    const ii = nv * 255 | 0;
    r += cc * IRI[ii];
    g += cc * IRI[256 + ii];
    bl += cc * IRI[512 + ii];
    out[0] = tone(r);
    out[1] = tone(g);
    out[2] = tone(bl);
    return out;
  }
  return shade;
}

// src/core/field.js
var LX = -0.45;
var LY = -0.62;
var LZ = 0.64;
var Field = class {
  constructor(canvas, { quality = 1 } = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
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
    this.canvas.style.width = w + "px";
    this.canvas.style.height = h + "px";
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
    if (prims.some((p) => p.r2 != null)) prims = prims.map((p) => p.r2 != null ? { ...p, r: (p.r + p.r2) / 2 } : p);
    const s = this.scale, W = this.W, H = this.H, d = this.img.data;
    const n = prims.length;
    if (this.buf.length < n * 6) this.buf = new Float32Array(n * 6);
    const P2 = this.buf;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, live = 0;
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
      P2[o] = ax;
      P2[o + 1] = ay;
      P2[o + 2] = ex;
      P2[o + 3] = ey;
      P2[o + 4] = r * r;
      P2[o + 5] = l2 > 1e-6 ? 1 / l2 : 0;
    }
    const cur = live ? [Math.max(0, x0 | 0), Math.max(0, y0 | 0), Math.min(W, Math.ceil(x1)), Math.min(H, Math.ceil(y1))] : null;
    const pr = this.prev;
    if (!cur && !pr) return;
    const ux0 = Math.min(cur ? cur[0] : W, pr ? pr[0] : W);
    const uy0 = Math.min(cur ? cur[1] : H, pr ? pr[1] : H);
    const ux1 = Math.max(cur ? cur[2] : 0, pr ? pr[2] : 0);
    const uy1 = Math.max(cur ? cur[3] : 0, pr ? pr[3] : 0);
    this.prev = cur;
    if (ux1 <= ux0 || uy1 <= uy0) return;
    const shade = opts.shade !== false;
    const opacity = opts.opacity ?? 1;
    const contrast = opts.contrast ?? 1, gloss = opts.gloss ?? 1;
    const B = Math.max(1, (opts.bevel ?? 14) * s);
    const C = pal.color, Lt = pal.light, Dp = pal.deep;
    let lx = LX, ly = LY, lz = LZ;
    if (opts.light) {
      lx += opts.light[0] * 0.35;
      ly += opts.light[1] * 0.35;
      const il = 1 / Math.hypot(lx, ly, lz);
      lx *= il;
      ly *= il;
      lz *= il;
    }
    let hx = lx, hy = ly, hz = lz + 1;
    const ih = 1 / Math.hypot(hx, hy, hz);
    hx *= ih;
    hy *= ih;
    hz *= ih;
    const fd = Math.min(1, Math.max(0, lz) * 1.2);
    const fk = (1 - contrast) * 0.85 + contrast * fd;
    const fh = Math.max(0, hz), f2 = fh * fh, f4 = f2 * f2, f16 = f4 * f4 * f4 * f4;
    const fs = (f16 * f16 * f16 * 0.95 + f4 * 0.1) * gloss;
    const FR = Dp[0] + (C[0] - Dp[0]) * fk, FG = Dp[1] + (C[1] - Dp[1]) * fk, FB = Dp[2] + (C[2] - Dp[2]) * fk;
    const flat = shade ? [FR + (255 - FR) * fs, FG + (255 - FG) * fs, FB + (255 - FB) * fs] : [C[0], C[1], C[2]];
    const flatA = opacity * 255;
    const J = shade && opts.jelly ? jelly(pal, opts.jelly, s, opts.light) : null;
    const TS = 8;
    const act = this.act && this.act.length >= live ? this.act : this.act = new Int32Array(Math.max(16, live));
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
            if (P2[o + 5]) {
              const dc = segDist(mx, my, P2, o);
              const dmin = dc > hd ? dc - hd : 0;
              dmin2 = dmin * dmin;
              dmax2 = Math.max(segDist2(tx, ty, P2, o), segDist2(tx1, ty, P2, o), segDist2(tx, ty1, P2, o), segDist2(tx1, ty1, P2, o));
            } else {
              const ax = P2[o], ay = P2[o + 1];
              const ex = ax < tx ? tx - ax : ax > tx1 ? ax - tx1 : 0;
              const ey = ay < ty ? ty - ay : ay > ty1 ? ay - ty1 : 0;
              dmin2 = ex * ex + ey * ey;
              const fx = Math.max(Math.abs(ax - tx), Math.abs(ax - tx1));
              const fy = Math.max(Math.abs(ay - ty), Math.abs(ay - ty1));
              dmax2 = fx * fx + fy * fy;
            }
            const up = P2[o + 4] / (dmin2 + 0.01);
            hi += up;
            lo += P2[o + 4] / (dmax2 + 0.01);
            if (up > 4e-3) act[na++] = o;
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
              d[i] = c[0];
              d[i + 1] = c[1];
              d[i + 2] = c[2];
              d[i + 3] = flatA;
            }
          continue;
        }
        if (!J && (lo >= 3.5 || !shade && lo >= 1.2)) {
          for (let y = ty; y < ty1; y++)
            for (let i = (y * W + tx) * 4, e = (y * W + tx1) * 4; i < e; i += 4) {
              d[i] = flat[0];
              d[i + 1] = flat[1];
              d[i + 2] = flat[2];
              d[i + 3] = flatA;
            }
          continue;
        }
        for (let y = ty; y < ty1; y++) {
          const Y = y + 0.5;
          for (let x = tx, i = (y * W + tx) * 4; x < tx1; x++, i += 4) {
            const X = x + 0.5;
            let f = 0, gx = 0, gy = 0;
            for (let k2 = 0; k2 < na; k2++) {
              const o = act[k2];
              let dx = X - P2[o], dy = Y - P2[o + 1];
              if (P2[o + 5]) {
                let t2 = (dx * P2[o + 2] + dy * P2[o + 3]) * P2[o + 5];
                t2 = t2 < 0 ? 0 : t2 > 1 ? 1 : t2;
                dx -= t2 * P2[o + 2];
                dy -= t2 * P2[o + 3];
              }
              const d2 = dx * dx + dy * dy + 0.01;
              const fi = P2[o + 4] / d2;
              f += fi;
              const q = -2 * fi / d2;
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
              d[i] = C[0];
              d[i + 1] = C[1];
              d[i + 2] = C[2];
              d[i + 3] = a * opacity * 255;
              continue;
            }
            let t = e / B;
            const tf = (f - 1) * 0.4;
            if (tf > t) t = tf;
            if (t >= 1 && J) {
              const c = J(X, Y, 0, 0, 1);
              d[i] = c[0];
              d[i + 1] = c[1];
              d[i + 2] = c[2];
              d[i + 3] = a * flatA;
              continue;
            }
            if (t >= 1) {
              d[i] = flat[0];
              d[i + 1] = flat[1];
              d[i + 2] = flat[2];
              d[i + 3] = a * flatA;
              continue;
            }
            if (t < 0) t = 0;
            const u = 1 - t;
            const slope = u / Math.sqrt(Math.max(1 - u * u, 4e-4));
            const ox = -gx / g, oy = -gy / g;
            let nx = ox * slope, ny = oy * slope;
            const inv = 1 / Math.sqrt(nx * nx + ny * ny + 1);
            nx *= inv;
            ny *= inv;
            const nz = inv;
            if (J) {
              const c = J(X, Y, nx, ny, nz);
              d[i] = c[0];
              d[i + 1] = c[1];
              d[i + 2] = c[2];
              d[i + 3] = a * flatA;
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
            r += (Lt[0] - r) * rl;
            gg += (Lt[1] - gg) * rl;
            b += (Lt[2] - b) * rl;
            r += (255 - r) * spec;
            gg += (255 - gg) * spec;
            b += (255 - b) * spec;
            d[i] = r;
            d[i + 1] = gg;
            d[i + 2] = b;
            d[i + 3] = a * opacity * 255;
          }
        }
      }
    }
    this.ctx.putImageData(this.img, 0, 0, ux0, uy0, ux1 - ux0, uy1 - uy0);
  }
};
function segDist2(x, y, P2, o) {
  let dx = x - P2[o], dy = y - P2[o + 1];
  let t = (dx * P2[o + 2] + dy * P2[o + 3]) * P2[o + 5];
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  dx -= t * P2[o + 2];
  dy -= t * P2[o + 3];
  return dx * dx + dy * dy;
}
function segDist(x, y, P2, o) {
  return Math.sqrt(segDist2(x, y, P2, o));
}

// src/core/drips.js
var rnd = (a, b) => a + Math.random() * (b - a);
var Drips = class {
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
      u,
      x: A.cx + u * A.w * 0.8,
      vx: 0,
      L: 0,
      vL: 0,
      y: A.bottom,
      vy: 0,
      r: 2 * s,
      rMax: rnd(5.5, 8) * s,
      fall: false,
      neckL: 0,
      a: 1,
      age: 0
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
        if (d.r >= d.rMax && d.L > Lt - 0.6 * s && Math.random() < dt * 2.5 || Math.abs(d.x - ax) > 16 * s) {
          d.fall = true;
          d.vy = Math.max(d.vL, 20);
          d.vx = d.vx * 0.6 + (A.vx || 0) * 0.15;
          d.neckL = d.L;
          d.nx2 = d.x;
        }
      } else {
        d.vy += 1500 * dt;
        d.y += d.vy * dt;
        d.vx *= 1 - 2 * dt;
        d.x += d.vx * dt;
        d.neckL += (0 - d.neckL) * Math.min(1, dt * 18);
        if (A) d.ax = A.cx + d.u * A.w * 0.8, d.top = A.bottom;
        d.a = Math.max(0, 1 - (d.y - (d.top ?? d.y)) / (95 * Math.sqrt(s)));
        if (d.a <= 0) this.list.splice(i, 1);
      }
    }
  }
  /** Push metaball primitives (drop + neck) into out, offset by (ox, oy). */
  prims(out, ox = 0, oy = 0) {
    for (const d of this.list) {
      const r = d.r * (d.fall ? 0.35 + 0.65 * d.a : 1);
      const w = Math.min(1, d.age / 0.3) * (d.fall ? d.a * d.a : 1);
      if (r < 0.3 || w < 5e-3) continue;
      out.push({ x: d.x + ox, y: d.y + oy, r, w });
      const len = d.fall ? d.neckL : d.L;
      const nr = Math.max(1, d.r * 0.75 * (1 - len / (26 * this.scale)));
      const nx = d.ax ?? d.x, top = d.top ?? d.y;
      const nw = Math.min(1, len / (4 * this.scale)) * Math.min(1, d.age / 0.3);
      if (len > 0.2 && nw > 5e-3)
        out.push({ x: nx + ox, y: top - 3 * this.scale + oy, x2: (d.fall ? d.nx2 ?? nx : d.x) + ox, y2: top + len + oy, r: nr, w: nw * nw * (3 - 2 * nw) });
    }
    return out;
  }
  get busy() {
    return this.list.length > 0;
  }
};
var Trail = class {
  /** sizes: radius of each droplet relative to the head. */
  constructor(sizes = [0.78, 0.6, 0.44]) {
    this.sizes = sizes;
    this.pts = sizes.map(() => ({ x: 0, y: 0, vx: 0, vy: 0 }));
    this.k = [240, 160, 110];
    this.c = [19, 16, 13];
  }
  snap(x, y) {
    for (const p of this.pts) p.x = x, p.y = y, p.vx = p.vy = 0;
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
};

// src/core/edgedrips.js
var FALL = 120;
var EdgeDrips = class {
  constructor(root, { every = [0.9, 2.2], max = 2 } = {}) {
    this.canvas = document.createElement("canvas");
    this.canvas.setAttribute("part", "drips");
    this.canvas.style.cssText = "position:absolute;pointer-events:none;z-index:-2";
    root.prepend(this.canvas);
    this.field = new Field(this.canvas);
    this.drips = new Drips({ every, max });
    this.on = false;
  }
  /** Element size, and the margin the body may move into. */
  resize(w, h, pad) {
    this.pad = pad;
    this.field.resize(w + pad * 2, h + pad + FALL);
    this.canvas.style.left = this.canvas.style.top = -pad + "px";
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
};

// src/core/puffy.js
function drawPuffy(ctx, path, pal, box, light = [0, 0], scale = 1) {
  const { x, y, w, h } = box;
  const C = pal.color, L = pal.light, D = pal.deep;
  const body = ctx.createLinearGradient(0, y, 0, y + h);
  body.addColorStop(0, rgba(mix(C, L, 0.22)));
  body.addColorStop(0.55, rgba(C));
  body.addColorStop(1, rgba(D));
  ctx.fillStyle = body;
  ctx.fill(path);
  ctx.save();
  ctx.clip(path);
  const hole = new Path2D();
  hole.rect(x - 400, y - 400, w + 800, h + 800);
  hole.addPath(path);
  const r = Math.min(w, h);
  ctx.shadowColor = rgba(mix(D, [20, 0, 10], 0.45), 0.85);
  ctx.shadowBlur = r * 0.28 * scale;
  ctx.shadowOffsetX = -r * 0.06 * scale;
  ctx.shadowOffsetY = -r * 0.14 * scale;
  ctx.fillStyle = "#000";
  ctx.fill(hole, "evenodd");
  ctx.shadowColor = rgba(L, 0.9);
  ctx.shadowBlur = r * 0.16 * scale;
  ctx.shadowOffsetX = r * 0.03 * scale;
  ctx.shadowOffsetY = r * 0.07 * scale;
  ctx.fill(hole, "evenodd");
  ctx.shadowColor = "transparent";
  const sx = x + w * (0.3 + light[0] * 0.2), sy = y + h * (0.24 + light[1] * 0.12);
  const rad = Math.max(w, h) * 0.32;
  const g = ctx.createRadialGradient(sx, sy, 0, sx, sy, rad);
  g.addColorStop(0, "rgba(255,255,255,0.55)");
  g.addColorStop(0.35, "rgba(255,255,255,0.14)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.ellipse(sx, sy, rad, rad * Math.min(0.55, h / w + 0.15), 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

// src/components/button.js
var PAD = 26;
var GooButton = class extends GooElement {
  static attrs = ["radius", "disabled", "href"];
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
    this.canvas = this.root.querySelector("canvas");
    this.label = this.root.querySelector(".label");
    this.body = new SoftBody(56);
    this.edge = new EdgeDrips(this.root);
    this.light = [0, 0];
    if (!this.hasAttribute("tabindex")) this.tabIndex = 0;
    if (!this.hasAttribute("role")) this.setAttribute("role", this.hasAttribute("href") ? "link" : "button");
    const p = this.body.pointer;
    this.addEventListener("pointerenter", (e) => {
      p.t = 0;
      this.track(e, p, PAD, PAD);
      p.near = true;
      this.wake();
    });
    this.addEventListener("pointermove", (e) => {
      this.track(e, p, PAD, PAD);
      this.light = [(p.x - PAD) / this.w - 0.5, (p.y - PAD) / this.h - 0.5];
      this.wake();
    });
    this.addEventListener("pointerleave", () => {
      p.near = false;
      this.light = [0, 0];
      this.wake();
    });
    this.addEventListener("pointerdown", (e) => {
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
    this.addEventListener("pointerup", up);
    this.addEventListener("pointercancel", up);
    this.addEventListener("keydown", (e) => {
      if (e.repeat || e.key !== "Enter" && e.key !== " ") return;
      e.preventDefault();
      this.body.press(true);
      this.wake();
    });
    this.addEventListener("keyup", (e) => {
      if (e.key !== "Enter" && e.key !== " ") return;
      up();
      this.click();
    });
    this.addEventListener("focus", () => this.wake());
    this.addEventListener("blur", () => this.wake());
    this.addEventListener("click", () => {
      if (this.hasAttribute("disabled")) return;
      const href = this.getAttribute("href");
      if (href) return void (location.href = href);
      const form = this.internals?.form;
      if (!form) return;
      const type = this.getAttribute("type") || "submit";
      if (type === "submit") form.requestSubmit();
      else if (type === "reset") form.reset();
    });
  }
  changed(name) {
    if (name === "radius") this.layout();
    if (name === "disabled") this.setAttribute("aria-disabled", this.hasAttribute("disabled"));
  }
  layout() {
    const w = this.offsetWidth, h = this.offsetHeight;
    if (!w || !h) return;
    this.w = w;
    this.h = h;
    this.ctx = canvasCtx(this.canvas, w + PAD * 2, h + PAD * 2);
    const r = parseFloat(this.getAttribute("radius"));
    this.body.reach = Math.max(60, Math.min(w, h) * 1.6);
    this.body.bulge = Math.min(10, h * 0.2);
    this.body.shape(w, h, Number.isFinite(r) ? r : h * 0.42, PAD + w / 2, PAD + h / 2);
    this.edge.resize(w, h, PAD);
  }
  step(dt) {
    const b = this.body;
    b.step(dt, this.mat);
    this.edge.step(dt, b.pointer.near, { cx: b.center.x - PAD, bottom: b.center.y - PAD + this.h / 2 * b.sy.x, w: this.w * 0.8, vx: b.center.vx });
  }
  render() {
    const ctx = this.ctx;
    if (!ctx) return;
    const b = this.body;
    ctx.clearRect(0, 0, this.w + PAD * 2, this.h + PAD * 2);
    const path = b.path(new Path2D());
    if (this.matches(":focus-visible")) {
      ctx.lineWidth = 7;
      ctx.lineJoin = "round";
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
};
define("goo-button", GooButton);

// src/components/cursor.js
var SELECTOR = "a,button,input,select,textarea,label,[role=button],[data-goo-magnet],goo-button,goo-slider,goo-toggle,goo-card,goo-nav a";
var GooCursor = class extends GooElement {
  static attrs = ["size", "hide-native", "magnet"];
  setup() {
    this.root.innerHTML = `<style>
:host{position:fixed;inset:0;pointer-events:none;z-index:2147483000;contain:strict}
canvas{position:absolute;left:0;top:0}
</style><canvas part="goo"></canvas>`;
    this.field = new Field(this.root.querySelector("canvas"));
    this.balls = Array.from({ length: 5 }, () => ({ s: new Spring2(-100, -100), r: new Spring(0) }));
    this.ptr = { x: -100, y: -100, in: false, down: false };
    this.coarse = matchMedia("(pointer: coarse)");
    const move = (e) => {
      if (e.pointerType === "touch") return;
      const first = !this.ptr.in;
      this.ptr.x = e.clientX;
      this.ptr.y = e.clientY;
      this.ptr.in = true;
      if (first) for (const b of this.balls) b.s.snap(e.clientX, e.clientY);
      this.aim();
    };
    this._on = [
      ["pointermove", move],
      ["pointerdown", (e) => (this.ptr.down = true, move(e))],
      ["pointerup", (e) => (this.ptr.down = false, move(e))],
      ["pointerover", (e) => (this.over = e.target.closest?.(this.getAttribute("magnet") || SELECTOR), this.aim())],
      ["pointerout", (e) => !e.relatedTarget && (this.ptr.in = false, this.aim())],
      ["scroll", () => this.aim()]
    ];
  }
  connectedCallback() {
    super.connectedCallback();
    for (const [t, f] of this._on) addEventListener(t, f, { passive: true, capture: true });
    this.changed("hide-native");
  }
  disconnectedCallback() {
    super.disconnectedCallback();
    for (const [t, f] of this._on) removeEventListener(t, f, { capture: true });
    this._style?.remove();
  }
  changed(name) {
    if (name !== "hide-native") return;
    const on = this.hasAttribute("hide-native") && !this.coarse.matches;
    if (on && !this._style) {
      this._style = document.createElement("style");
      this._style.textContent = "*,*::before,*::after{cursor:none!important}";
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
    const p = this.ptr, R = parseFloat(this.getAttribute("size")) || 11;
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
      b.s.set(prev.s.x, prev.s.y + Math.min(Math.abs(b.s.vx) / 160, 7) * 0.6);
      const k = m.tension * 4.5 / (1 + i * 0.25);
      b.s.step(dt, m, k, 2 * Math.sqrt(k * m.mass) * (0.55 + m.damping / 60));
    }
    for (const b of this.balls) b.r.step(dt, m, m.tension * 1.5, m.damping * 1.1);
  }
  render() {
    const B = this.balls;
    const prims = B.map((b) => ({ x: b.s.x, y: b.s.y, r: Math.max(0, b.r.x) }));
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
};
define("goo-cursor", GooCursor);

// src/components/slider.js
var PX = 30;
var PT = 64;
var PB = 110;
var GooSlider = class extends GooElement {
  static attrs = ["min", "max", "step", "value", "show-value", "disabled"];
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
    this.field = new Field(this.root.querySelector("canvas"));
    this.out = this.root.querySelector(".val");
    this.hx = new Spring(0);
    this.trail = new Trail([0.7, 0.52, 0.36]);
    this.drips = new Drips({ max: 2, every: [1.1, 2.4] });
    this.hr = new Spring(12);
    this.by = new Spring(0);
    this.ready = false;
    this.setAttribute("role", "slider");
    if (!this.hasAttribute("tabindex")) this.tabIndex = 0;
    this._v = parseFloat(this.getAttribute("value"));
    this.hovered = false;
    this.dragging = false;
    this.addEventListener("pointerenter", () => (this.hovered = true, this.aim()));
    this.addEventListener("pointerleave", () => (this.hovered = false, this.aim()));
    this.addEventListener("pointerdown", (e) => {
      if (e.button) return;
      this.setPointerCapture(e.pointerId);
      this.dragging = true;
      this.focus({ preventScroll: true });
      this.fromPointer(e);
    });
    this.addEventListener("pointermove", (e) => this.dragging && this.fromPointer(e));
    const end = () => {
      if (!this.dragging) return;
      this.dragging = false;
      this.aim();
      this.emit("change");
    };
    this.addEventListener("focus", () => this.aim());
    this.addEventListener("blur", () => this.aim());
    this.addEventListener("pointerup", end);
    this.addEventListener("pointercancel", end);
    this.addEventListener("keydown", (e) => {
      const st = this.stepSize || (this.max - this.min) / 100;
      const big = (this.max - this.min) / 10;
      const map = { ArrowRight: st, ArrowUp: st, ArrowLeft: -st, ArrowDown: -st, PageUp: big, PageDown: -big };
      let v = this.value;
      if (e.key in map) v += map[e.key];
      else if (e.key === "Home") v = this.min;
      else if (e.key === "End") v = this.max;
      else return;
      e.preventDefault();
      this.value = v;
      this.emit("input");
      this.emit("change");
    });
  }
  get min() {
    return parseFloat(this.getAttribute("min")) || 0;
  }
  get max() {
    const v = parseFloat(this.getAttribute("max"));
    return Number.isFinite(v) ? v : 100;
  }
  get stepSize() {
    return parseFloat(this.getAttribute("step")) || 0;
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
    if (name === "value") {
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
    if (this.value !== before) this.emit("input");
  }
  sync() {
    const v = this.value;
    this.setAttribute("aria-valuemin", this.min);
    this.setAttribute("aria-valuemax", this.max);
    this.setAttribute("aria-valuenow", v);
    this.internals?.setFormValue?.(String(v));
    const dec = Math.max(0, -Math.floor(Math.log10(this.stepSize || 1)));
    this.out.textContent = this.getAttribute("format") ? this.getAttribute("format").replace("{v}", v.toFixed(dec)) : v.toFixed(dec);
    this.aim();
  }
  aim() {
    if (!this.w) return;
    const t = (this.value - this.min) / (this.max - this.min || 1);
    this.hx.target = this.r0 + t * (this.w - 2 * this.r0);
    this.hr.target = this.dragging ? 15 : this.hovered || this.matches(":focus-visible") ? 13.5 : 12;
    this.by.target = this.hasAttribute("show-value") && (this.dragging || this.matches(":focus-visible")) ? -36 : 0;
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
      { x, y: cy, r: this.hr.x }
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
};
define("goo-slider", GooSlider);

// src/components/toggle.js
var P = 14;
var GooToggle = class extends GooElement {
  static attrs = ["checked", "disabled"];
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
    const [a, b] = this.root.querySelectorAll("canvas");
    this.track = new Field(a);
    this.knob = new Field(b);
    this.head = new Spring(0);
    this.tail = new Spring(0);
    this.kr = new Spring(0);
    this.trail = new Trail([0.75, 0.55, 0.4]);
    this.setAttribute("role", "switch");
    if (!this.hasAttribute("tabindex")) this.tabIndex = 0;
    this.addEventListener("click", () => this.toggle());
    this.addEventListener("keydown", (e) => {
      if (e.key !== " " && e.key !== "Enter") return;
      e.preventDefault();
      this.toggle();
    });
    this.addEventListener("pointerdown", () => (this.pressed = true, this.aim()));
    const up = () => (this.pressed = false, this.aim());
    this.addEventListener("pointerup", up);
    this.addEventListener("pointerleave", up);
  }
  get checked() {
    return this.hasAttribute("checked");
  }
  set checked(v) {
    this.toggleAttribute("checked", !!v);
  }
  toggle() {
    if (this.hasAttribute("disabled")) return;
    this.checked = !this.checked;
    this.dispatchEvent(new Event("input", { bubbles: true }));
    this.dispatchEvent(new Event("change", { bubbles: true }));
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
    this.setAttribute("aria-checked", this.checked);
    this.internals?.setFormValue?.(this.checked ? this.getAttribute("value") || "on" : null);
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
    const cs = this._cs ||= getComputedStyle(this);
    const off = this._off ||= parseColor(cs.getPropertyValue("--goo-off").trim() || "#3A2732");
    const on = this.pal.color;
    const pal = this.pal;
    const tp = { color: mix(off, on, t), light: mix(off, pal.light, 0.3 + t * 0.7), deep: mix(off, pal.deep, t), ink: pal.ink };
    const stretch = Math.abs(this.head.x - this.tail.x);
    this.track.draw(
      [
        { x: P + r, y: cy, x2: P + this.w - r, y2: cy, r },
        { x: P + (this.head.x + this.tail.x) / 2, y: cy, r: r * 0.55 + stretch * 0.08 }
      ],
      tp,
      { bevel: 9 }
    );
    const knob = this._knob ||= parseColor(cs.getPropertyValue("--goo-knob").trim() || "#F2EAF0");
    const kp = { color: knob, light: [255, 255, 255, 1], deep: mix(knob, pal.deep, 0.35), ink: pal.ink };
    const kr = this.kr.x;
    this.knob.draw(this.trail.prims([{ x: P + this.head.x, y: cy, r: kr }], kr, P, P), kp, { bevel: 7 });
  }
  settled() {
    return this.head.rest() && this.tail.rest() && this.kr.rest() && this.trail.rest(this.head.x, this.h / 2);
  }
};
define("goo-toggle", GooToggle);

// src/core/glfield.js
var MAX = 40;
var VS = `attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}`;
var FS = `precision highp float;
uniform vec2 uRes; uniform float uDpr; uniform int uN;
uniform vec4 uP[${MAX}]; uniform float uR[${MAX}]; uniform float uR2[${MAX}]; uniform float uW[${MAX}];
uniform float uK, uT, uWob, uSize, uZ;
uniform vec3 uC, uL, uD, uK1, uWin;
uniform vec4 uMat; // rough, clear, sheen, skin
uniform vec3 uCen; uniform mat3 uRot;
uniform sampler2D uSkin;
uniform float uRipple;

// Round cone (Inigo Quilez): radius r1 at a, r2 at b, in the z = 0 plane.
float sdCone(vec3 p, vec4 s, float r1, float r2){
  vec3 a = vec3(s.xy, 0.), b = vec3(s.zw, 0.);
  vec3 ba = b - a, pa = p - a;
  float l2 = dot(ba, ba), rr = r1 - r2, a2 = l2 - rr * rr;
  if (a2 <= 1e-4) return min(length(pa) - r1, length(p - b) - r2); // one end swallows the other
  float il2 = 1. / l2;
  float y = dot(pa, ba), z = y - l2;
  vec3 xv = pa * l2 - ba * y;
  float x2 = dot(xv, xv), y2 = y * y * l2, z2 = z * z * l2;
  float k = sign(rr) * rr * rr * x2;
  if (sign(z) * a2 * z2 > k) return sqrt(x2 + z2) * il2 - r2;
  if (sign(y) * a2 * y2 < k) return sqrt(x2 + y2) * il2 - r1;
  return (sqrt(x2 * a2 * il2) + y * rr) * il2 - r1;
}
float sdCap(vec3 p, vec4 s, float r){
  vec2 pa = p.xy - s.xy, ba = s.zw - s.xy;
  float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-6), 0., 1.);
  return length(vec3(pa - ba * h, p.z)) - r;
}
// Exponential smooth union: every shape blends with all its neighbours at once, with the
// same softness, in any order. A pairwise smin with varying radii leaves sharp creases.
float body(vec3 p){
  float s = 0.;
  for (int i = 0; i < ${MAX}; i++) { if (i >= uN) break;
    float d = abs(uR2[i] - uR[i]) < .01 ? sdCap(p, uP[i], uR[i]) : sdCone(p, uP[i], uR[i], uR2[i]);
    s += uW[i] * exp(-d / uK);
  }
  return -uK * log(max(s, 1e-30));
}
float map(vec3 p){
  float d = body(p);
  vec3 q = p / uRipple;
  // Always a faint living ripple, much more when shaken.
  d += uRipple * (.008 + .028 * uWob) * sin(q.x * 3.6 + uT * 6.) * sin(q.y * 3.2 - uT * 5.1) * sin(q.z * 3.9 + uT * 4.3);
  d += uRipple * .008 * uWob * sin(q.x * 6.5 - uT * 8.) * sin(q.y * 6. + uT * 7.3);
  return d;
}
vec3 grad(vec3 p){
  vec2 e = vec2(.6, -.6);
  return normalize(e.xyy * map(p + e.xyy) + e.yyx * map(p + e.yyx) + e.yxy * map(p + e.yxy) + e.xxx * map(p + e.xxx));
}
float skin(vec3 p, vec3 n){
  vec3 lp = uRot * (p - uCen) / uSize, ln = uRot * n;
  vec3 k = pow(abs(ln), vec3(4.)); k /= k.x + k.y + k.z;
  return texture2D(uSkin, lp.zy).r * k.x + texture2D(uSkin, lp.xz + .37).r * k.y + texture2D(uSkin, lp.xy + .71).r * k.z;
}
vec3 aces(vec3 x){ return clamp((x * (2.51 * x + .03)) / (x * (2.43 * x + .59) + .14), 0., 1.); }
vec3 srgb(vec3 c){ return mix(c * 12.92, 1.055 * pow(c, vec3(1. / 2.4)) - .055, step(.0031308, c)); }
float D_GGX(float nh, float a2){ float d = nh * nh * (a2 - 1.) + 1.; return a2 / (3.14159 * d * d); }

void main(){
  vec2 xy = vec2(gl_FragCoord.x, uRes.y * uDpr - gl_FragCoord.y) / uDpr;
  // Coverage from the distance at the equator plane: crisp, anti-aliased silhouette.
  float near = 1e5;
  for (int i = 0; i < ${MAX}; i++) { if (i >= uN) break;
    vec2 pa = xy - uP[i].xy, ba = uP[i].zw - uP[i].xy;
    float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-6), 0., 1.);
    if (uW[i] > .01) near = min(near, length(pa - ba * h) - max(uR[i], uR2[i]));
  }
  if (near > uK * 3. + uRipple * .05 + 4.) discard;
  float d0 = map(vec3(xy, 0.));
  float px = 1. / uDpr;
  float alpha = clamp(.5 - d0 / px, 0., 1.);
  if (alpha <= 0.) discard;
  // March down from above the goo.
  vec3 ro = vec3(xy, uZ), rd = vec3(0., 0., -1.);
  float t = 0.; vec3 pos = vec3(xy, 0.); bool hit = false;
  for (int s = 0; s < 64; s++) {
    float d = map(ro + rd * t);
    if (d < .05) { hit = true; break; }
    t += d * .85;
    if (t > uZ) break;
  }
  if (hit) pos = ro + rd * t;
  vec3 n = grad(pos);
  if (n.z < 0.) n.z = 0.;
  n = normalize(n + vec3(0., 0., 1e-3));

  // Skin ramp: deep folds, body, light crests. Mostly mid tones.
  float lum = .12 + .55 * skin(pos, n);
  vec3 dk = uD * .3;
  vec3 ramp = mix(dk, uD, smoothstep(.05, .35, lum));
  ramp = mix(ramp, uL, smoothstep(.45, .9, lum));
  vec3 alb = mix(uC, ramp, uMat.w);
  float rough = clamp(uMat.x + (.35 - lum) * .22, .05, .6);
  float a2 = rough * rough * rough * rough, kv = rough * rough * .5;
  float nv = max(n.z, 1e-3);
  float fv5 = pow(1. - nv, 5.);
  float ccF = (.04 + .96 * fv5) * uMat.y;

  // Room light, brighter above; soft box up left.
  vec3 col = alb * (.25 + .75 * smoothstep(-.3, 1., -n.y)) * .55;
  vec3 r = reflect(vec3(0., 0., -1.), n);
  float envR = .25 + .75 * smoothstep(-.3, 1., -r.y);
  float win = smoothstep(.82, .96, dot(r, uWin));
  float fEnv = .04 + (max(1. - rough, .04) - .04) * fv5;
  col += fEnv * (envR * .85 * (1. - rough * .7) + win * 2. * (1. - rough));

  vec3 Ls[3]; vec3 Is[3];
  Ls[0] = uK1; Is[0] = vec3(2.2, 2.07, 2.12);
  Ls[1] = normalize(vec3(3.5, -1.5, -4.)); Is[1] = uC * 5.;
  Ls[2] = normalize(vec3(2., 3., 3.)); Is[2] = uL * .8;
  float gv = nv * (1. - kv) + kv;
  for (int i = 0; i < 3; i++) {
    vec3 L = Ls[i];
    float nl = dot(n, L);
    if (nl <= 0.) continue;
    vec3 H = normalize(L + vec3(0., 0., 1.));
    float nh = max(dot(n, H), 0.);
    float fr = .036 + .964 * pow(1. - H.z, 5.);
    float spec = D_GGX(nh, a2) * fr * nl / (4. * (nl * (1. - kv) + kv) * gv);
    float s2 = 1. - nh * nh, s4 = s2 * s2;
    float sh = 1.62 * .35 * uMat.z * s4 * s4 * nl / (4. * (nl + nv - nl * nv));
    col += (alb * nl * .3183 + spec + sh * uL) * Is[i];
  }
  col *= 1. - ccF;
  // Clearcoat: a sharp highlight from the key and the soft box, tinted by a thin film.
  float cc = ccF * (envR * .6 + win * 3.2);
  float knl = dot(n, uK1);
  if (knl > 0.) {
    vec3 H = normalize(uK1 + vec3(0., 0., 1.));
    cc += min(60., D_GGX(max(dot(n, H), 0.), .0225 * .0225)) * .022 * uMat.y * knl;
  }
  float ph = nv * 10.05;
  col += cc * (1. + .22 * cos(ph - vec3(0., 2.1, 4.2)));
  col = srgb(aces(col));
  gl_FragColor = vec4(col * alpha, alpha);
}`;
var toLin2 = (c) => {
  c /= 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};
var lin32 = (c) => [toLin2(c[0]), toLin2(c[1]), toLin2(c[2])];
var norm2 = (x, y, z) => {
  const l = Math.hypot(x, y, z);
  return [x / l, y / l, z / l];
};
var GLField = class _GLField {
  /** Returns null when WebGL is not available. */
  static create(canvas) {
    let gl = null;
    try {
      gl = canvas.getContext("webgl", { premultipliedAlpha: true, alpha: true, antialias: false });
    } catch {
    }
    if (!gl) return null;
    const f = new _GLField(canvas, gl);
    return f.prog ? f : null;
  }
  constructor(canvas, gl) {
    this.canvas = canvas;
    this.gl = gl;
    this.quality = 1;
    const sh = (type, src) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
        console.warn("goo.js: shader", gl.getShaderInfoLog(s));
        return null;
      }
      return s;
    };
    const v = sh(gl.VERTEX_SHADER, VS), f = sh(gl.FRAGMENT_SHADER, FS);
    if (!v || !f) return;
    const p = gl.createProgram();
    gl.attachShader(p, v);
    gl.attachShader(p, f);
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) return;
    this.prog = p;
    gl.useProgram(p);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(p, "p");
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    this.u = {};
    for (const n of ["uRes", "uDpr", "uN", "uP", "uR", "uR2", "uW", "uK", "uT", "uWob", "uSize", "uZ", "uC", "uL", "uD", "uK1", "uWin", "uMat", "uCen", "uRot", "uSkin", "uRipple"])
      this.u[n] = gl.getUniformLocation(p, n);
    const m = skinMap({ size: 256 });
    const px = new Uint8Array(m.size * m.size);
    for (let i = 0; i < px.length; i++) px[i] = m.data[i] * 255;
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, m.size, m.size, 0, gl.LUMINANCE, gl.UNSIGNED_BYTE, px);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.uniform1i(this.u.uSkin, 0);
    this.P = new Float32Array(MAX * 4);
    this.R = new Float32Array(MAX);
    this.W = new Float32Array(MAX);
    this.R2 = new Float32Array(MAX);
    gl.clearColor(0, 0, 0, 0);
    canvas.addEventListener("webglcontextlost", (e) => e.preventDefault());
  }
  resize(w, h) {
    const s = Math.min(globalThis.devicePixelRatio || 1, 2) * this.quality;
    this.scale = s;
    this.w = w;
    this.h = h;
    this.canvas.width = Math.max(1, Math.ceil(w * s));
    this.canvas.height = Math.max(1, Math.ceil(h * s));
    this.canvas.style.width = w + "px";
    this.canvas.style.height = h + "px";
    this.gl.viewport(0, 0, this.canvas.width, this.canvas.height);
  }
  clear() {
    this.gl.clear(this.gl.COLOR_BUFFER_BIT);
  }
  /**
   * prims: [{ x, y, r, w }] or capsules [{ x, y, x2, y2, r, w }], CSS px. w (0..1, default 1)
   * is the weight in the blend: fade it to make a shape appear or vanish smoothly.
   * opts.jelly: { rough, clear, sheen, skin, size, wobble, t, r (ripple scale), blend,
   *               cx, cy (center), roll: [ax, ay] (skin rotation, rad) }; opts.light: [x, y] lean.
   */
  draw(prims, pal, opts = {}) {
    const gl = this.gl, u = this.u, P2 = this.P, R = this.R, Wt = this.W, j = opts.jelly || {};
    if (gl.isContextLost()) return;
    let n = 0, top = 0;
    for (const p of prims) {
      if (n >= MAX || !(p.r > 0.2)) continue;
      P2[n * 4] = p.x;
      P2[n * 4 + 1] = p.y;
      P2[n * 4 + 2] = p.x2 ?? p.x;
      P2[n * 4 + 3] = p.y2 ?? p.y;
      R[n] = p.r;
      this.R2[n] = p.r2 ?? p.r;
      Wt[n] = p.w ?? 1;
      top = Math.max(top, p.r, p.r2 || 0);
      n++;
    }
    gl.clear(gl.COLOR_BUFFER_BIT);
    if (!n) return;
    const lean = opts.light || [0, 0];
    const K = norm2(-3 + lean[0] * 3, -4 + lean[1] * 3, 4);
    const WIN = norm2(-0.55 + lean[0] * 0.4, -0.75 + lean[1] * 0.4, 0.45);
    const ax = j.roll && j.roll[0] || 0, ay = j.roll && j.roll[1] || 0;
    const cx = Math.cos(ax), sx = Math.sin(ax), cy = Math.cos(ay), sy = Math.sin(ay);
    const rot = [cy, sx * sy, -cx * sy, 0, cx, sx, sy, -sx * cy, cx * cy];
    const blend = j.blend ?? top * 0.35;
    gl.uniform2f(u.uRes, this.w, this.h);
    gl.uniform1f(u.uDpr, this.scale);
    gl.uniform1i(u.uN, n);
    gl.uniform4fv(u.uP, P2);
    gl.uniform1fv(u.uR, R);
    gl.uniform1fv(u.uW, Wt);
    gl.uniform1fv(u.uR2, this.R2);
    gl.uniform1f(u.uK, blend);
    gl.uniform1f(u.uT, j.t || 0);
    gl.uniform1f(u.uWob, j.wobble || 0);
    gl.uniform1f(u.uSize, j.size || 60);
    gl.uniform1f(u.uRipple, j.r || 40);
    gl.uniform1f(u.uZ, top * 2 + blend);
    gl.uniform3fv(u.uC, lin32(pal.color));
    gl.uniform3fv(u.uL, lin32(pal.light));
    gl.uniform3fv(u.uD, lin32(pal.deep));
    gl.uniform3fv(u.uK1, K);
    gl.uniform3fv(u.uWin, WIN);
    gl.uniform4f(u.uMat, j.rough ?? 0.2, j.clear ?? 1, j.sheen ?? 0.7, j.skin ?? 0.5);
    gl.uniform3f(u.uCen, j.cx || 0, j.cy || 0, 0);
    gl.uniformMatrix3fv(u.uRot, false, rot);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
};

// src/core/droplets.js
var rnd2 = (a, b) => a + Math.random() * (b - a);
var sm = (x) => x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x);
var Droplets = class {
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
    this.wait = rnd2(0.8, 1.6);
    this.auto = false;
  }
  /** u: where under the goo, -0.5 (left) to 0.5 (right). */
  spawn(A, u = rnd2(-0.3, 0.3)) {
    if (!A || this.list.filter((d) => !d.fall).length >= this.max) return;
    const rMax = this.size * rnd2(0.85, 1.15);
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
        this.wait = rnd2(this.every[0], this.every[1]);
        this.spawn(A);
      }
    }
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
        d.vx += (60 * (ax - d.x) - 7 * d.vx) * dt;
        d.x += d.vx * dt;
        d.r += (d.rMax - d.r) * Math.min(1, dt * 1.4 * slow);
        const mass = (d.r / d.rMax) ** 3;
        const Lb = d.rMax * 2.6, G = 900 * slow * slow;
        const k = 2.2 * G / Lb * Math.max(0.04, 1 - d.L / Lb);
        const g = G * mass;
        d.vL += (g - k * d.L - 4 * m.damping / 7 * d.vL) * dt;
        d.L += d.vL * dt;
        if (d.L < 0) d.L = 0, d.vL = 0;
        d.neck = d.r * 0.55 * Math.max(0, 1 - d.L / (d.rMax * 2.4)) ** 0.8;
        if (d.neck < d.r * 0.09 || Math.abs(d.x - ax) > d.rMax * 2.4) this.snap(d, A);
      } else {
        d.ft += dt;
        d.vy += 1800 * dt;
        d.y += d.vy * dt;
        d.vx *= 1 - 2 * dt;
        d.x += d.vx * dt;
        d.nL += (0 - d.nL) * Math.min(1, dt * 9);
        if (A) d.ax = A.cx + d.u * A.w, d.top = A.bottom;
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
    d.vx = d.vx * 0.6 + (A && A.vx || 0) * 0.15;
    d.nL0 = d.nL = Math.max(1, d.L);
    d.ax ??= d.x;
    d.ft = 0;
    d.nx = d.x;
    d.nEnd = d.L - d.r * 0.45;
    d.neck0 = Math.max(0.6, d.neck || 0);
    d.sat = { x: d.x, y: y - d.r * 1.15, r: d.r * 0.26, vy: d.vy * 0.5 };
  }
  /** Push shapes into out, offset by (ox, oy). */
  prims(out, ox = 0, oy = 0) {
    for (const d of this.list) {
      const born = sm(d.age / 0.35);
      if (!d.fall) {
        const top = d.top ?? 0, y = top - d.r * 0.4 + d.L;
        out.push({ x: d.x + ox, y: y + oy, r: d.r, w: born });
        if (d.L > 0.5)
          out.push({
            x: d.ax + ox,
            y: top - d.r * 0.5 + oy,
            r: d.r * 0.9,
            x2: d.x + ox,
            y2: y - d.r * 0.55 + oy,
            r2: Math.max(0.6, d.neck),
            w: born * sm(d.L / (d.r * 0.6))
          });
        continue;
      }
      const f = d.fade ?? 1;
      const st = Math.min(d.r * 1.3, d.vy * 0.012);
      out.push({ x: d.x + ox, y: d.y - st + oy, r: d.r * 0.42, x2: d.x + ox, y2: d.y + oy, r2: d.r, w: f });
      if (d.sat) out.push({ x: d.sat.x + ox, y: d.sat.y + oy, r: d.sat.r, w: f * sm(d.ft / 0.12) });
      const k = d.nL / d.nL0;
      if (k > 0.02)
        out.push({
          x: d.ax + ox,
          y: d.top - d.r * 0.5 + oy,
          r: d.r * 0.9 * (0.4 + 0.6 * k),
          x2: d.ax + (d.nx - d.ax) * k + ox,
          y2: d.top - d.r * 0.5 + d.nEnd * k + oy,
          r2: Math.max(0.6, d.neck0 + (d.r * 0.3 - d.neck0) * (1 - k)),
          w: sm(k * 3)
        });
    }
    return out;
  }
  get busy() {
    return this.list.length > 0;
  }
};

// src/components/blob.js
var sm2 = (x) => x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x);
var GooBlob = class extends GooElement {
  static attrs = ["count", "idle", "shading"];
  setup() {
    this.root.innerHTML = `<style>
:host{position:relative;display:block;width:320px;height:320px;touch-action:none;cursor:grab;-webkit-tap-highlight-color:transparent}
:host(:active){cursor:grabbing}
canvas{position:absolute;left:0;top:0;pointer-events:none}
</style><canvas part="goo"></canvas>`;
    const cv = this.root.querySelector("canvas");
    this.gl = this.getAttribute("shading") === "gel" ? null : GLField.create(cv);
    this.field = this.gl || new Field(cv);
    this.balls = [];
    this.probe = { s: new Spring2(), r: new Spring(0) };
    this.ptr = { x: 0, y: 0, in: false };
    this.t = Math.random() * 100;
    this.drips = new Droplets({ max: 2, every: [2.2, 4.5] });
    this._move = (e) => this.move(e);
    this._out = (e) => !e.relatedTarget && (this.ptr.in = false, this.wake());
    this.addEventListener("pointerdown", (e) => {
      if (e.button) return;
      this.move(e);
      this.setPointerCapture(e.pointerId);
      this.down = { x: this.ptr.x, y: this.ptr.y, t: performance.now() };
      let best = null, bd = Infinity;
      for (const b of this.balls) {
        const d = Math.hypot(b.s.x - this.ptr.x, b.s.y - this.ptr.y) - b.r;
        if (d < bd) bd = d, best = b;
      }
      if (best && bd < this.R * 0.3) this.grab = best;
      this.wake();
    });
    const up = () => {
      if (!this.down) return;
      const moved = Math.hypot(this.ptr.x - this.down.x, this.ptr.y - this.down.y);
      if (moved < 6 && performance.now() - this.down.t < 350) this.splash(this.ptr.x, this.ptr.y);
      else if (this.grab) this.drip(1);
      this.grab = null;
      this.down = null;
      this.wake();
    };
    this.addEventListener("pointerup", up);
    this.addEventListener("pointercancel", up);
  }
  connectedCallback() {
    super.connectedCallback();
    addEventListener("pointermove", this._move, { passive: true });
    document.addEventListener("pointerout", this._out);
  }
  disconnectedCallback() {
    super.disconnectedCallback();
    removeEventListener("pointermove", this._move);
    document.removeEventListener("pointerout", this._out);
  }
  changed(name) {
    if (name === "count") this.layout();
  }
  move(e) {
    if (!this.w || e.pointerType === "touch" && !this.down) return;
    const r = this.getBoundingClientRect();
    const x = e.clientX - r.left, y = e.clientY - r.top;
    const near = Math.hypot(x - this.w / 2, y - this.h / 2) < this.R * 3.4;
    if (!near && !this.ptr.in) return;
    this.ptr.x = x;
    this.ptr.y = y;
    this.ptr.in = near || !!this.down;
    this.wake();
  }
  /** Make n drops bead under the goo now. */
  drip(n = 1) {
    if (prefersReducedMotion()) return;
    for (let i = 0; i < n; i++) this.drips.spawn(this.anchor());
    this.wake();
  }
  // The lowest point of the goo: drops hang from there.
  anchor() {
    let low = null;
    for (const b of this.balls) if (!low || b.s.y + b.r > low.s.y + low.r) low = b;
    return low && { cx: low.s.x, bottom: low.s.y + low.r * (this.gl ? 0.95 : 0.85), w: low.r * 1.1, vx: low.s.vx };
  }
  /** Throw the goo outward from a point. */
  splash(x = this.w / 2, y = this.h / 2, force = 1) {
    for (const b of this.balls) {
      const dx = b.s.x - x, dy = b.s.y - y, d = Math.hypot(dx, dy) || 1;
      const k = force * 520 / (1 + d / this.R) / Math.sqrt(this.mat.mass);
      b.s.vx += dx / d * k;
      b.s.vy += dy / d * k;
    }
    this.drip(1);
    this.wake();
  }
  layout() {
    const w = this.offsetWidth, h = this.offsetHeight;
    if (!w || !h) return;
    this.w = w;
    this.h = h;
    const R = this.R = Math.min(w, h) * 0.3;
    this.P = Math.ceil(Math.min(w, h) * 0.5);
    if (!this.gl) this.field.quality = Math.min(1, Math.sqrt(3e4 / (w * h)) / Math.min(globalThis.devicePixelRatio || 1, 1.5));
    const PB2 = this.PB = this.P + Math.ceil(R * 1.4);
    this.field.resize(w + this.P * 2, h + this.P + PB2);
    this.field.canvas.style.left = this.field.canvas.style.top = -this.P + "px";
    this.drips.size = R * 0.24;
    const n = Math.max(2, Math.min(16, parseInt(this.getAttribute("count")) || 7));
    const cx = w / 2, cy = h / 2;
    const old = this.balls;
    this.balls = [];
    for (let i = 0; i < n; i++) {
      const a = i / (n - 1) * Math.PI * 2 + 0.4;
      const ring = i === 0 ? 0 : R * (0.56 + 0.2 * Math.sin(i * 2.3));
      const b = {
        ax: cx + Math.cos(a) * ring,
        ay: cy + Math.sin(a) * ring * 0.85,
        r: i === 0 ? R * 0.6 : R * (0.3 + 0.11 * Math.cos(i * 1.7)),
        s: old[i]?.s || new Spring2(cx, cy),
        f: [0.6 + Math.random() * 0.5, 0.5 + Math.random() * 0.5, Math.random() * 6, Math.random() * 6]
      };
      this.balls.push(b);
    }
    this.wake();
  }
  step(dt) {
    const m = this.mat, R = this.R, p = this.ptr;
    this.t += dt;
    const idle2 = this.hasAttribute("idle") ? R * 0.1 : 0;
    const cx = this.w / 2, cy = this.h / 2;
    const dist = Math.hypot(p.x - cx, p.y - cy);
    const near = p.in ? Math.max(0, 1 - (dist - R) / (R * 1.6)) : 0;
    for (const b of this.balls) {
      let tx = b.ax, ty = b.ay;
      if (idle2) {
        tx += Math.sin(this.t * b.f[0] + b.f[2]) * idle2;
        ty += Math.cos(this.t * b.f[1] + b.f[3]) * idle2;
      }
      if (near > 0 && m.stick > 0) {
        const bd = Math.hypot(p.x - b.ax, p.y - b.ay) || 1;
        const w = near * Math.max(0, 1 - bd / (R * 2.6));
        tx += (p.x - b.ax) * w * 0.22 * m.stick;
        ty += (p.y - b.ay) * w * 0.22 * m.stick;
      }
      let k = m.tension * 0.55, c = m.damping * 0.8;
      if (b === this.grab) {
        tx = p.x;
        ty = p.y;
        k = m.tension * 0.35;
        c = m.damping * 1.6;
        if (Math.hypot(p.x - b.ax, p.y - b.ay) > R * 1.9 / Math.sqrt(m.stick)) this.grab = null, this.drip(1);
      }
      b.s.set(tx, ty);
      b.s.step(dt, m, k, c);
    }
    const reach = Math.min(dist, R * 1.08) / (dist || 1);
    const qx = cx + (p.x - cx) * reach, qy = cy + (p.y - cy) * reach;
    this.probe.s.set(qx, qy);
    if (this.probe.r.x < 0.5) this.probe.s.snap(qx, qy);
    this.probe.s.step(dt, m, m.tension * 3, m.damping * 1.5);
    this.probe.r.target = p.in && !this.grab ? R * 0.34 * near * Math.min(1.4, m.stick) : 0;
    this.probe.r.step(dt, m, m.tension * 0.3, m.damping * 1.3);
    let sp = Math.hypot(this.probe.s.vx, this.probe.s.vy) * 0.5;
    for (const b of this.balls) sp = Math.max(sp, Math.hypot(b.s.vx, b.s.vy));
    const wt = prefersReducedMotion() ? 0 : Math.min(1, sp / 700);
    this.wob = (this.wob || 0) + (wt - (this.wob || 0)) * Math.min(1, dt * (wt > (this.wob || 0) ? 10 : m.damping * 0.2));
    const lt = p.in ? [Math.max(-1, Math.min(1, (p.x / this.w - 0.5) * 1.2)), Math.max(-1, Math.min(1, (p.y / this.h - 0.5) * 1.2))] : [0, 0];
    const L = this.lean ||= [0, 0], lk = Math.min(1, dt * 4);
    L[0] += (lt[0] - L[0]) * lk;
    L[1] += (lt[1] - L[1]) * lk;
    this.drips.auto = this.hasAttribute("idle") && !prefersReducedMotion();
    this.drips.step(dt, this.anchor(), m, this.h + this.PB);
  }
  render() {
    if (!this.w) return;
    if (this.hasAttribute("idle") && !this.ptr.in && !this.grab && !this.drips.busy && (this._skip = !this._skip)) return;
    const P2 = this.P;
    const prims = this.balls.map((b) => ({ x: b.s.x + P2, y: b.s.y + P2, r: b.r }));
    if (this.probe.r.x > 0.5) prims.push({ x: this.probe.s.x + P2, y: this.probe.s.y + P2, r: this.probe.r.x });
    this.drips.prims(prims, P2, P2);
    const light = this.lean;
    if (!this.gl) return this.field.draw(prims, this.pal, { bevel: this.R * 0.45, light });
    let gx = 0, gy = 0;
    for (const b of this.balls) gx += b.s.x, gy += b.s.y;
    gx = gx / this.balls.length + P2;
    gy = gy / this.balls.length + P2;
    const nb = this.balls.length;
    for (let i = 0; i < nb; i++) {
      const b = this.balls[i], q = prims[i];
      q.r *= 1.12;
      const d = Math.hypot(q.x - gx, q.y - gy), rest = this.R * 0.62;
      const k = Math.max(0, 1 - (d - rest) / (this.R * 2.2 / Math.sqrt(this.mat.stick)));
      const w = sm2((d - rest) / (this.R * 0.35)) * sm2(k / 0.3);
      if (w > 5e-3) prims.push({ x: gx, y: gy, x2: q.x, y2: q.y, r: b.r * (0.2 + 0.45 * k), w });
    }
    if (this.probe.r.x > 0.5) {
      const q = prims[nb];
      const k = Math.min(1, Math.max(0, (q.r - this.R * 0.05) / (this.R * 0.15)));
      q.r *= 1.12;
      q.w = k * k * (3 - 2 * k);
      if (q.w > 5e-3) prims.push({ x: gx, y: gy, x2: q.x, y2: q.y, r: q.r * 0.6, w: q.w });
    }
    const m = this.mat, sf = m.surface, R = this.R;
    const cx = gx, cy = gy;
    const roll = 0.6 / m.mass / R;
    this.field.draw(prims, this.pal, {
      light,
      jelly: {
        rough: Math.min(0.55, Math.max(0.06, 0.62 - sf * 0.54)),
        sheen: Math.min(1, Math.max(0.15, 1.25 - sf * 1.05)),
        clear: Math.min(1, 0.1 + sf * sf),
        size: R * (0.9 + 0.5 * m.mass),
        blend: R * 0.13,
        cx,
        cy,
        roll: [cy * roll + this.t * 0.04, cx * roll + this.t * 0.03],
        wobble: this.wob || 0,
        t: this.t,
        r: R
      }
    });
  }
  settled() {
    if (this.hasAttribute("idle") || this.grab) return false;
    const L = this.lean || [0, 0];
    return !this.drips.busy && this.balls.every((b) => b.s.rest(0.05)) && this.probe.r.rest(0.05) && Math.abs(L[0]) + Math.abs(L[1]) < 4e-3;
  }
};
define("goo-blob", GooBlob);

// src/components/card.js
var INSET = 9;
var PAD2 = 28;
var GooCard = class extends GooElement {
  static attrs = ["radius", "tilt"];
  setup() {
    this.root.innerHTML = `<style>
:host{position:relative;display:flow-root;perspective:900px;isolation:isolate;-webkit-tap-highlight-color:transparent}
.body{position:relative;height:calc(100% + ${PAD2 * 2}px);margin:-${PAD2}px;box-sizing:border-box;padding:calc(1.3em + ${INSET + PAD2}px);
  background:var(--goo-surface,var(--goo-color,#FF168D));color:var(--goo-ink,#09090B);will-change:transform,clip-path;
  transform-origin:50% 50%}
.gloss{position:absolute;inset:0;pointer-events:none;
  background:radial-gradient(150px 115px at var(--gx,30%) var(--gy,18%),rgba(255,226,241,.24),rgba(255,214,236,.1) 45%,rgba(255,214,236,0)),
  radial-gradient(90% 70% at 70% 110%,rgba(0,0,0,.18),rgba(0,0,0,0) 60%)}
</style><div class="body" part="body"><slot></slot><span class="gloss" part="gloss"></span></div>`;
    this.el = this.root.querySelector(".body");
    this.body = new SoftBody(72);
    this.edge = new EdgeDrips(this.root, { every: [1.4, 3], max: 2 });
    this.body.squash = [1.012, 0.975];
    this.body.dent = 10;
    this.body.plop = 35;
    this.rx = new Spring(0);
    this.ry = new Spring(0);
    this.light = [0.3, 0.18];
    this.glow = [0.3, 0.18];
    const p = this.body.pointer;
    this.addEventListener("pointerenter", (e) => {
      p.t = 0;
      this.track(e, p, PAD2, PAD2);
      p.near = true;
      this.wake();
    });
    this.addEventListener("pointermove", (e) => {
      this.track(e, p, PAD2, PAD2);
      const tilt = parseFloat(this.getAttribute("tilt"));
      const deg = Number.isFinite(tilt) ? tilt : 7;
      const u = (p.x - PAD2) / this.w - 0.5, v = (p.y - PAD2) / this.h - 0.5;
      this.ry.target = u * deg * Math.min(1.5, this.mat.stick);
      this.rx.target = -v * deg * Math.min(1.5, this.mat.stick);
      this.light = [u + 0.5, v + 0.5];
      this.wake();
    });
    this.addEventListener("pointerleave", () => {
      p.near = false;
      this.rx.target = this.ry.target = 0;
      this.light = [0.3, 0.18];
      this.wake();
    });
    this.addEventListener("pointerdown", (e) => {
      if (e.button) return;
      this.body.press(true);
      this.wake();
    });
    const up = () => p.down && (this.body.press(false), this.wake());
    this.addEventListener("pointerup", up);
    this.addEventListener("pointercancel", up);
  }
  changed() {
    this.layout();
  }
  layout() {
    const w = this.offsetWidth, h = this.offsetHeight;
    if (!w || !h) return;
    this.w = w;
    this.h = h;
    const r = parseFloat(this.getAttribute("radius"));
    this.body.reach = Math.max(90, Math.min(w, h) * 0.6);
    this.body.bulge = INSET - 1;
    this.body.shape(w - INSET * 2, h - INSET * 2, Number.isFinite(r) ? r : 26, w / 2 + PAD2, h / 2 + PAD2);
    this.edge.resize(w, h, 0);
  }
  step(dt) {
    const m = this.mat;
    const b = this.body;
    b.step(dt, m);
    this.edge.step(dt, b.pointer.near, { cx: b.center.x - PAD2, bottom: b.center.y - PAD2 + (this.h - INSET * 2) / 2 * b.sy.x, w: (this.w - INSET * 2) * 0.8, vx: b.center.vx });
    this.rx.step(dt, m, m.tension * 0.5, m.damping * 0.9);
    this.ry.step(dt, m, m.tension * 0.5, m.damping * 0.9);
    const k = 1 - Math.exp(-dt * 9);
    this.glow[0] += (this.light[0] - this.glow[0]) * k;
    this.glow[1] += (this.light[1] - this.glow[1]) * k;
  }
  render() {
    if (!this.w) return;
    const b = this.body;
    this.edge.render(this.pal);
    this.el.style.clipPath = `path('${b.path()}')`;
    this.el.style.transform = `rotateX(${this.rx.x.toFixed(3)}deg) rotateY(${this.ry.x.toFixed(3)}deg) scale(${b.sx.x.toFixed(4)},${b.sy.x.toFixed(4)})`;
    this.el.style.setProperty("--gx", (PAD2 + this.glow[0] * this.w).toFixed(1) + "px");
    this.el.style.setProperty("--gy", (PAD2 + this.glow[1] * this.h).toFixed(1) + "px");
  }
  settled() {
    return this.body.settled() && !this.edge.busy && this.rx.rest() && this.ry.rest() && Math.abs(this.light[0] - this.glow[0]) + Math.abs(this.light[1] - this.glow[1]) < 2e-3;
  }
};
define("goo-card", GooCard);

// src/components/nav.js
var rnd3 = (a, b) => a + Math.random() * (b - a);
var uid = 0;
var GooNav = class extends GooElement {
  static attrs = ["no-hover", "no-drip", "still", "texture"];
  setup() {
    const id = "goo-nav-f" + uid++;
    this.root.innerHTML = `<style>
:host{position:relative;display:inline-flex;align-items:center;gap:2px;padding:5px;isolation:isolate;
  --goo-veil:rgba(255,128,196,.8)}
svg{position:absolute;width:0;height:0}
.goo{position:absolute;inset:0;filter:url(#${id});pointer-events:none;z-index:-1}
.goo i{position:absolute;left:0;top:0;display:block;will-change:transform;
  background:linear-gradient(var(--goo-veil),var(--goo-veil)),var(--goo-texture,var(--goo-color,#FF168D)) center/420px auto}
.goo .blob,.goo .tail{border-radius:999px}
.goo .tail{background-position:0 0,40% 50%}
.goo .drip{border-radius:50% 50% 50% 50%/42% 42% 58% 58%;transform-origin:50% 30%}
.goo .neck{border-radius:40% 40% 999px 999px}
::slotted(*){position:relative;padding:.62em 1.15em;border-radius:99px;color:inherit;text-decoration:none;
  white-space:nowrap;transition:color .15s;outline:none}
::slotted([data-goo-on]){color:var(--goo-ink,#09090B)}
::slotted(:focus-visible){box-shadow:0 0 0 2px var(--goo-light,#F5A5D1)}
</style><svg aria-hidden="true" focusable="false"><filter id="${id}" x="-20%" y="-50%" width="140%" height="420%" color-interpolation-filters="sRGB">
<feGaussianBlur in="SourceGraphic" stdDeviation="6.5" result="b"/>
<feColorMatrix in="b" mode="matrix" values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 19 -8" result="g"/>
<feBlend in="SourceGraphic" in2="g"/></filter></svg>
<div class="goo" part="goo" aria-hidden="true"><i class="tail"></i><i class="tail"></i><i class="tail"></i><i class="blob"></i></div><slot></slot>`;
    this.layer = this.root.querySelector(".goo");
    this.P = this.layer.querySelector(".blob");
    this.tails = [...this.layer.querySelectorAll(".tail")];
    this.s = { x: 0, vx: 0, w: 0, vw: 0, sy: 1, vsy: 0 };
    this.tl = this.tails.map(() => ({ x: 0, y: 0, vx: 0, vy: 0 }));
    this.drops = [];
    this.B = { cx: 0, cy: 0, w: 0, h: 0, vx: 0 };
    this.t = Math.random() * 100;
    this.wait = 0.9;
    this.T = null;
    this.addEventListener("pointerover", (e) => {
      if (this.hasAttribute("no-hover")) return;
      const a = this.item(e.target);
      if (a) this.moveTo(a);
    });
    this.addEventListener("pointerleave", () => this.moveTo(this.active()));
    this.addEventListener("focusin", (e) => {
      const a = this.item(e.target);
      if (a) this.moveTo(a);
    });
    this.addEventListener("focusout", (e) => !this.contains(e.relatedTarget) && this.moveTo(this.active()));
    this.addEventListener("click", (e) => {
      const a = this.item(e.target);
      if (a) this.select(a);
    });
    this.root.querySelector("slot").addEventListener("slotchange", () => this.layout());
    this._store = () => this.store();
  }
  connectedCallback() {
    super.connectedCallback();
    addEventListener("pagehide", this._store);
    this.texture();
  }
  disconnectedCallback() {
    super.disconnectedCallback();
    removeEventListener("pagehide", this._store);
  }
  changed(name) {
    if (name === "texture") this.texture();
  }
  /** texture="none": plain color. A --goo-texture set in CSS wins over the generated one. */
  texture() {
    if (this.getAttribute("texture") === "none") return this.layer.style.setProperty("--goo-texture", "none");
    this.layer.style.removeProperty("--goo-texture");
    if (getComputedStyle(this).getPropertyValue("--goo-texture").trim()) return;
    liquidTexture().then((url) => this.getAttribute("texture") !== "none" && this.layer.style.setProperty("--goo-texture", `url(${url})`));
  }
  get key() {
    return "goo-nav:" + (this.id || "default");
  }
  store() {
    try {
      sessionStorage.setItem(this.key, JSON.stringify({ x: this.s.x, w: this.s.w }));
    } catch {
    }
  }
  item(t) {
    while (t && t.parentElement !== this) t = t.parentElement;
    return t || null;
  }
  items() {
    return [...this.children].filter((c) => c.offsetWidth);
  }
  active() {
    const it = this.items();
    return it.find((a) => a.matches("[data-goo-active],[aria-current=page],.active")) || it[0];
  }
  /** Make an item the current one. */
  select(a) {
    for (const c of this.children) c.removeAttribute("data-goo-active");
    a.setAttribute("data-goo-active", "");
    this.moveTo(a);
    this.store();
    this.dispatchEvent(new CustomEvent("goo-select", { detail: { item: a, index: this.items().indexOf(a) }, bubbles: true }));
  }
  moveTo(a) {
    if (!a || !this.w) return;
    this.target = a;
    this.T = { x: a.offsetLeft, y: a.offsetTop, w: a.offsetWidth, h: a.offsetHeight };
    this.wake();
  }
  layout() {
    const w = this.offsetWidth, h = this.offsetHeight;
    if (!w || !h) return;
    const first = !this.w;
    this.w = w;
    this.h = h;
    this.centers = this.items().map((l) => [l, l.offsetLeft + l.offsetWidth / 2]);
    this.moveTo(this.target?.isConnected ? this.target : this.active());
    if (first && this.T) {
      const s = this.s, T = this.T;
      let from = null;
      try {
        from = JSON.parse(sessionStorage.getItem(this.key) || "null");
      } catch {
      }
      if (prefersReducedMotion()) from = null;
      s.x = from ? from.x : T.x;
      s.w = from ? from.w : T.w;
      s.sy = 1;
      for (const t of this.tl) t.x = s.x + s.w / 2, t.y = T.y + T.h / 2, t.vx = t.vy = 0;
    }
  }
  // ---- Physics ---------------------------------------------------------------------------
  step(dt) {
    const T = this.T;
    if (!T) return;
    const m = this.mat, s = this.s;
    const kk = m.tension / 260, cc = m.damping / 14, im = 1 / m.mass;
    this.t += dt;
    if (prefersReducedMotion()) {
      s.x = T.x;
      s.w = T.w;
      s.sy = 1;
      s.vx = s.vw = s.vsy = 0;
      for (const t of this.tl) t.x = s.x + s.w / 2, t.y = T.y + T.h / 2, t.vx = t.vy = 0;
      for (const d of this.drops) d.el.remove(), d.neck.remove();
      this.drops.length = 0;
      return;
    }
    s.vx += (150 * kk * (T.x - s.x) - 15 * cc * s.vx) * im * dt;
    s.x += s.vx * dt;
    s.vw += (190 * kk * (T.w - s.w) - 18 * cc * s.vw) * im * dt;
    s.w += s.vw * dt;
    const speed = Math.min(Math.abs(s.vx) / 1900, 0.55);
    s.vsy += (320 * kk * (1 - speed * 0.6 - s.sy) - 6.5 * cc * s.vsy) * im * dt;
    s.sy += s.vsy * dt;
    const cx = s.x + s.w / 2, cy = T.y + T.h / 2;
    const kT = [240, 160, 110], cT = [19, 16, 13];
    this.tl.forEach((t, i) => {
      const droop = Math.min(Math.abs(t.vx) / 160, 7);
      t.vx += (kT[i] * kk * (cx - t.x) - cT[i] * cc * t.vx) * dt;
      t.x += t.vx * dt;
      t.vy += (kT[i] * kk * (cy + droop - t.y) - cT[i] * cc * t.vy) * dt;
      t.y += t.vy * dt;
    });
    this.stepDrops(dt);
  }
  addDrop() {
    const B = this.B;
    if (this.drops.length > 2) return;
    const el = document.createElement("i"), neck = document.createElement("i");
    el.className = "drip";
    neck.className = "neck";
    this.layer.append(neck, el);
    el.style.borderRadius = `${rnd3(42, 58)}% ${rnd3(42, 58)}% ${rnd3(44, 56)}% ${rnd3(44, 56)}% / ${rnd3(36, 48)}% ${rnd3(36, 48)}% ${rnd3(52, 64)}% ${rnd3(52, 64)}%`;
    const u = rnd3(-0.32, 0.32);
    this.drops.push({ el, neck, u, x: B.cx + u * B.w, vx: 0, L: 0, vL: 0, y: 0, vy: 0, r: 2, rMax: rnd3(5.5, 8), neckL: 0, fall: false, a: 1, tw: rnd3(-0.25, 0.25) });
  }
  stepDrops(dt) {
    const B = this.B;
    if (!this.hasAttribute("no-drip") && !this.hasAttribute("still")) {
      this.wait -= dt;
      if (this.wait <= 0) {
        this.wait = rnd3(1.6, 3.8);
        if (B.w) this.addDrop();
      }
    }
    const bottom = B.cy + B.h / 2;
    for (let i = this.drops.length - 1; i >= 0; i--) {
      const d = this.drops[i];
      if (!d.fall) {
        const ax = B.cx + d.u * B.w * 0.8;
        d.vx += (95 * (ax - d.x) - 8 * d.vx) * dt;
        d.x += d.vx * dt;
        d.r = Math.min(d.rMax, d.r + dt * 3.2);
        const Lt = d.r * 0.9 + (d.r / d.rMax) ** 3 * 13;
        d.vL += (60 * (Lt - d.L) - 5 * d.vL) * dt;
        d.L += d.vL * dt;
        d.y = bottom + d.L - d.r * 0.6;
        if (d.r >= d.rMax && d.L > Lt - 0.6 && Math.random() < dt * 2.5 || Math.abs(d.x - ax) > 16) {
          d.fall = true;
          d.vy = Math.max(d.vL, 20);
          d.vx = d.vx * 0.6 + B.vx * 0.15;
          d.neckL = d.L;
        }
      } else {
        d.vy += 1500 * dt;
        d.y += d.vy * dt;
        d.vx *= 1 - 2 * dt;
        d.x += d.vx * dt;
        d.neckL += (0 - d.neckL) * Math.min(1, dt * 18);
        d.a = Math.max(0, 1 - (d.y - bottom) / 95);
        if (d.a <= 0) {
          d.el.remove();
          d.neck.remove();
          this.drops.splice(i, 1);
        }
      }
    }
  }
  // ---- Paint -----------------------------------------------------------------------------
  render() {
    const T = this.T;
    if (!T) return;
    if (this.lazy && (this._skip = !this._skip)) return;
    const s = this.s, B = this.B, P2 = this.P;
    const stretch = 1 + (1 - s.sy) * 1.3;
    const w = s.w * stretch, h = T.h * s.sy;
    const cx = s.x + s.w / 2, cy = T.y + T.h / 2;
    B.cx = cx;
    B.cy = cy;
    B.w = w;
    B.h = h;
    B.vx = s.vx;
    this.paintDrops();
    P2.style.width = w + "px";
    P2.style.height = h + "px";
    P2.style.transform = `translate(${cx - w / 2}px, ${cy - h / 2}px)`;
    const v = Math.max(-1, Math.min(1, s.vx / 1300)), av = Math.abs(v);
    const r0 = h / 2, wob = Math.max(-0.35, Math.min(0.35, (s.sy - 1) * 3.5 + s.vsy * 0.012));
    const lead = r0 * (1 + 1.1 * av), trail = r0 * (1 - 0.35 * av);
    const rL = Math.min(w / 2, v > 0 ? trail : lead), rR = Math.min(w / 2, v > 0 ? lead : trail);
    const still = this.hasAttribute("still");
    const n = (i) => still ? 0 : 0.13 * (Math.sin(this.t * (0.9 + i * 0.37) + i * 1.7) * 0.6 + Math.sin(this.t * (1.6 + i * 0.23) + i * 4.1) * 0.4);
    P2.style.borderRadius = `${rL * (1 + wob + n(0))}px ${rR * (1 - wob + n(1))}px ${rR * (1 + wob + n(2))}px ${rL * (1 - wob + n(3))}px / ${r0 * (1 - wob * 0.6 + n(4))}px ${r0 * (1 + wob * 0.6 + n(5))}px ${r0 * (1 - wob * 0.6 + n(6))}px ${r0 * (1 + wob * 0.6 + n(7))}px`;
    for (const [l, c] of this.centers || []) l.toggleAttribute("data-goo-on", Math.abs(c - cx) < w / 2 - 6);
    const dT = [0.78, 0.6, 0.44];
    this.tails.forEach((el, i) => {
      const d = T.h * dT[i], t = this.tl[i];
      el.style.width = el.style.height = d + "px";
      el.style.transform = `translate(${t.x - d / 2}px, ${t.y - d / 2}px)`;
    });
  }
  paintDrops() {
    const B = this.B, bottom = B.cy + B.h / 2;
    for (const d of this.drops) {
      const sy = d.fall ? 1 + Math.min(d.vy / 900, 0.7) : 1 + d.L / 40, sx = 1 / Math.sqrt(sy);
      const D = d.r * 2;
      d.el.style.width = d.el.style.height = D + "px";
      d.el.style.opacity = d.a;
      d.el.style.transform = `translate(${d.x - d.r}px, ${d.y - d.r}px) rotate(${(d.tw + d.vx / 400).toFixed(3)}rad) scale(${sx}, ${sy})`;
      const len = d.fall ? d.neckL : d.L, nw = Math.max(2, d.r * 1.5 * (1 - len / 26));
      const nx = d.fall ? B.cx + d.u * B.w * 0.8 : d.x;
      d.neck.style.width = nw + "px";
      d.neck.style.height = Math.max(0, len + 4) + "px";
      d.neck.style.transform = `translate(${nx - nw / 2}px, ${bottom - 6}px)`;
    }
  }
  // Alive by default: it breathes and drips like a real drop. `still` lets it sleep.
  settled() {
    if (!this.T) return true;
    const s = this.s, T = this.T;
    const rest = !this.drops.length && Math.abs(T.x - s.x) < 0.3 && Math.abs(s.vx) < 2 && Math.abs(T.w - s.w) < 0.3 && Math.abs(s.vsy) < 0.02 && Math.abs(1 - s.sy) < 4e-3 && this.tl.every((t) => Math.abs(t.vx) < 2 && Math.abs(s.x + s.w / 2 - t.x) < 0.6);
    if (rest && !this.lazy) this.store();
    this.lazy = rest;
    if (this.hasAttribute("still") || prefersReducedMotion()) return rest;
    return false;
  }
};
define("goo-nav", GooNav);

// src/transition.js
var KEY = "goo-transition";
function transition(opts = {}) {
  return run({ ...opts, phase: "cover" });
}
function reveal(opts = {}) {
  return run({ ...opts, phase: "reveal" });
}
transition.links = function links(selector = "a[data-goo-transition]", opts = {}) {
  const stored = sessionStorage.getItem(KEY);
  if (stored) {
    sessionStorage.removeItem(KEY);
    reveal({ ...opts, color: opts.color || stored });
  }
  document.addEventListener("click", (e) => {
    const a = e.target.closest?.(selector);
    if (!a || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    if (a.target && a.target !== "_self") return;
    const url = new URL(a.href, location.href);
    if (url.origin !== location.origin) return;
    e.preventDefault();
    transition({
      ...opts,
      onCover: () => {
        sessionStorage.setItem(KEY, opts.color || readPalette(document.documentElement).css.color);
        location.href = url.href;
        return new Promise(() => {
        });
      }
    });
  });
};
transition.reveal = reveal;
function run({ phase, onCover, color, viscosity = 1, zIndex = 2147483600 }) {
  return new Promise((resolve) => {
    const pal = readPalette(document.documentElement);
    if (color) pal.color = parseColor(color);
    const W = innerWidth, H = innerHeight;
    if (prefersReducedMotion()) {
      const veil = document.createElement("div");
      veil.style.cssText = `position:fixed;inset:0;z-index:${zIndex};background:${rgba(pal.color)}`;
      document.body.append(veil);
      Promise.resolve(phase === "cover" ? onCover?.() : 0).then(() => (veil.remove(), resolve()));
      return;
    }
    const canvas = document.createElement("canvas");
    const dpr = Math.min(devicePixelRatio || 1, 2);
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    canvas.style.cssText = `position:fixed;inset:0;width:100vw;height:100vh;z-index:${zIndex};pointer-events:auto;touch-action:none`;
    document.body.append(canvas);
    const ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const n = Math.max(6, Math.ceil(W / 54) + 1);
    const cw = W / (n - 1);
    const cols = Array.from({ length: n }, (_, i) => ({
      x: i * cw,
      tip: phase === "reveal" ? H + 90 : -40,
      tv: 0,
      top: 0,
      pv: 0,
      mass: 0.7 + Math.random() * 0.8,
      visc: (1.6 + Math.random() * 1.8) * viscosity,
      delay: Math.random() * 0.16 + Math.abs(i - n / 2) / n * 0.08,
      bulb: 0.5 + Math.random() * 0.5
    }));
    let stage = phase === "reveal" ? "drain" : "pour";
    let t = 0;
    const sim = {
      visible: true,
      step(dt) {
        t += dt;
        const g = 5200;
        for (let i = 0; i < n; i++) {
          const c = cols[i];
          if (t < c.delay) continue;
          const l = cols[Math.max(0, i - 1)], r = cols[Math.min(n - 1, i + 1)];
          if (stage === "pour") {
            const tension = ((l.tip + r.tip) / 2 - c.tip) * 26;
            c.tv += ((g + tension) / c.mass - c.visc * c.tv) * dt;
            c.tip += c.tv * dt;
          } else if (stage === "drain") {
            const tension = ((l.top + r.top) / 2 - c.top) * 26;
            c.pv += ((g * 1.1 + tension) / c.mass - c.visc * 0.8 * c.pv) * dt;
            c.top += c.pv * dt;
            c.tip = Math.max(c.tip, c.top + 40) + c.pv * dt * 0.6;
          }
        }
        if (stage === "pour" && cols.every((c) => c.tip > H + 60)) {
          stage = "hold";
          Promise.resolve(onCover?.()).then(() => {
            stage = "drain";
            t = 0;
            for (const c of cols) c.delay = Math.random() * 0.12;
            ticker.wake(sim);
          });
        }
      },
      render() {
        ctx.clearRect(0, 0, W, H);
        const body = ctx.createLinearGradient(0, 0, 0, H);
        body.addColorStop(0, rgba(mix(pal.color, pal.light, 0.15)));
        body.addColorStop(1, rgba(pal.deep));
        const tips = cols.map((c) => [c.x, c.tip]);
        const tops = cols.map((c) => [c.x, c.top]);
        const p = new Path2D();
        p.moveTo(-10, tops[0][1]);
        curve(p, [[-10, tops[0][1]], ...tops, [W + 10, tops[n - 1][1]]], false);
        p.lineTo(W + 10, tips[n - 1][1]);
        curve(p, [[W + 10, tips[n - 1][1]], ...tips.slice().reverse(), [-10, tips[0][1]]], false);
        p.closePath();
        ctx.fillStyle = body;
        ctx.fill(p);
        for (let i = 0; i < n; i++) {
          const c = cols[i], l = cols[Math.max(0, i - 1)], rr = cols[Math.min(n - 1, i + 1)];
          if (c.tip < 0 || c.tip - c.top < 30 || c.tip < (l.tip + rr.tip) / 2 + 8) continue;
          const r = cw * 0.36 * c.bulb;
          ctx.beginPath();
          ctx.arc(c.x, c.tip - r * 0.4, r, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.save();
        ctx.clip(p);
        ctx.strokeStyle = rgba(pal.light, 0.55);
        ctx.lineWidth = 5;
        ctx.filter = "blur(3px)";
        const gl = new Path2D();
        gl.moveTo(-10, tips[0][1] - 16);
        curve(gl, [[-10, tips[0][1] - 16], ...tips.map(([x, y]) => [x, y - 16]), [W + 10, tips[n - 1][1] - 16]], false);
        ctx.stroke(gl);
        ctx.restore();
      },
      settled() {
        if (stage === "drain" && cols.every((c) => c.top > H + 120)) {
          ticker.remove(sim);
          canvas.remove();
          resolve();
          return true;
        }
        return stage === "hold";
      }
    };
    ticker.add(sim);
  });
}
function curve(p, pts) {
  for (let i = 0; i < pts.length - 1; i++) {
    const [x0, y0] = pts[Math.max(0, i - 1)], [x1, y1] = pts[i], [x2, y2] = pts[i + 1];
    const [x3, y3] = pts[Math.min(pts.length - 1, i + 2)];
    p.bezierCurveTo(x1 + (x2 - x0) / 6, y1 + (y2 - y0) / 6, x2 - (x3 - x1) / 6, y2 - (y3 - y1) / 6, x2, y2);
  }
}

// src/index.js
var version = "0.1.0";
export {
  Field,
  GLField,
  GooBlob,
  GooButton,
  GooCard,
  GooCursor,
  GooElement,
  GooNav,
  GooSlider,
  GooToggle,
  SoftBody,
  Spring,
  Spring2,
  defineMaterial,
  liquidTexture,
  materials,
  prefersReducedMotion,
  reveal,
  textureDefaults,
  ticker,
  transition,
  version
};
