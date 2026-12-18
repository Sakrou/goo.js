// Base class for every goo element: material, palette, resize, visibility, shared loop.

import { ticker } from './ticker.js';
import { resolveMaterial, MATERIAL_ATTRS } from './materials.js';
import { readPalette } from './color.js';

export class GooElement extends HTMLElement {
  /** Extra attributes a component wants to observe. */
  static attrs = [];

  static get observedAttributes() {
    return [...MATERIAL_ATTRS, 'color', ...this.attrs];
  }

  constructor() {
    super();
    this.awake = false;
    this.visible = true;
    this.root = this.attachShadow({ mode: 'open' });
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
    if (name === 'color') this.pal = readPalette(this);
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
      const dt = (t - p.t) / 1000;
      const clamp = (v) => Math.max(-900, Math.min(900, v));
      p.vx = clamp((x - p.x) / dt);
      p.vy = clamp((y - p.y) / dt);
    }
    p.x = x;
    p.y = y;
    p.t = t;
  }

  setup() {}
  layout() {}
  step() {}
  render() {}
  settled() {
    return true;
  }
}

// Material and color attributes also work as JS properties: el.tension = 300.
for (const k of [...MATERIAL_ATTRS, 'color']) {
  Object.defineProperty(GooElement.prototype, k, {
    get() {
      return this.getAttribute(k);
    },
    set(v) {
      v == null ? this.removeAttribute(k) : this.setAttribute(k, v);
    },
  });
}

export function define(name, cls) {
  if (!customElements.get(name)) customElements.define(name, cls);
}

export function canvasCtx(canvas, w, h) {
  const dpr = Math.min(globalThis.devicePixelRatio || 1, 2);
  canvas.width = Math.ceil(w * dpr);
  canvas.height = Math.ceil(h * dpr);
  canvas.style.width = w + 'px';
  canvas.style.height = h + 'px';
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return ctx;
}
