// Colors come from CSS custom properties, so goo is themed with plain CSS:
//   --goo-color  the body of the goo
//   --goo-light  rim light and subsurface glow
//   --goo-deep   shadow side
//   --goo-ink    text on top of the goo

export const DEFAULTS = {
  color: '#FF168D',
  light: '#F5A5D1',
  deep: '#F50091',
  ink: '#09090B',
};

let probe;
const cache = new Map();

/** Any CSS color string to [r, g, b, a] (0-255, a 0-1). */
export function parseColor(str) {
  str = (str || '').trim();
  if (cache.has(str)) return cache.get(str);
  probe ||= document.createElement('canvas').getContext('2d');
  probe.fillStyle = '#000';
  probe.fillStyle = str;
  const s = probe.fillStyle;
  let out;
  if (s[0] === '#') {
    out = [parseInt(s.slice(1, 3), 16), parseInt(s.slice(3, 5), 16), parseInt(s.slice(5, 7), 16), 1];
  } else {
    const n = s.match(/[\d.]+/g).map(Number);
    out = [n[0], n[1], n[2], n[3] ?? 1];
  }
  cache.set(str, out);
  return out;
}

/** Read the palette of an element. The `color` attribute wins over --goo-color. */
export function readPalette(el) {
  const cs = getComputedStyle(el);
  const get = (name, def) => cs.getPropertyValue(`--goo-${name}`).trim() || def;
  const color = el.getAttribute('color') || get('color', DEFAULTS.color);
  return {
    color: parseColor(color),
    light: parseColor(get('light', DEFAULTS.light)),
    deep: parseColor(get('deep', DEFAULTS.deep)),
    ink: parseColor(get('ink', DEFAULTS.ink)),
    css: { color, light: get('light', DEFAULTS.light), deep: get('deep', DEFAULTS.deep) },
  };
}

export function mix(a, b, t) {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, 1];
}

export function rgba(c, a = 1) {
  return `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
}
