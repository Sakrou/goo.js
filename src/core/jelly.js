// Jelly shading: a physical-ish candy material for metaballs, in plain Canvas 2D.
//
// The look of a glossy 3D gel under a dark studio light, worked out per pixel:
// - three lights: a warm key from the top left, a neon rim from behind, a soft pink fill;
// - base layer: Lambert diffuse + GGX specular, roughness from the material;
// - clearcoat: a sharp varnish on top, with soft-box window reflections;
// - sheen: a velvet glow at grazing angles; a touch of thin-film iridescence;
// - skin: a tileable map of swirls tints the body (deep / mid / light ramp) and roughens
//   the hollows. It moves slower than the goo, so the goo seems to roll;
// - ripples on the surface when the goo is shaken;
// - ACES filmic tone mapping, then sRGB.

import { skinMap } from './texture.js';

const toLin = (c) => {
  c /= 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};
const lin3 = (c) => [toLin(c[0]), toLin(c[1]), toLin(c[2])];
const norm = (x, y, z) => {
  const l = Math.hypot(x, y, z);
  return [x / l, y / l, z / l];
};

// Linear light (0..TOP) to 8 bit sRGB through ACES filmic tone mapping, as one table.
// Indexed by sqrt(x / TOP), so dark tones keep their precision.
const TOP = 8, TN = 4096;
const TONE = new Uint8ClampedArray(TN);
for (let i = 0; i < TN; i++) {
  const x = (i / (TN - 1)) ** 2 * TOP;
  let v = (x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14);
  v = v < 0 ? 0 : v > 1 ? 1 : v;
  TONE[i] = 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055) + 0.5;
}
const TK = (TN - 1) / Math.sqrt(TOP);
const tone = (x) => (x <= 0 ? TONE[0] : x >= TOP ? TONE[TN - 1] : TONE[(Math.sqrt(x) * TK) | 0]);
const sstep = (a, b, x) => {
  const t = x <= a ? 0 : x >= b ? 1 : (x - a) / (b - a);
  return t * t * (3 - 2 * t);
};

export const jellyDefaults = {
  rough: 0.2, // base roughness
  clear: 1, // clearcoat strength
  sheen: 0.7,
  iri: 0.22, // iridescence
  skin: 0.5, // how much the swirl ramp tints the body
  size: 60, // swirl size, CSS px
  x: 0, // skin offset, CSS px
  y: 0,
  wobble: 0, // surface ripples, 0..1
  t: 0, // time, s
  r: 40, // ripple scale, CSS px
};

/** Returns a per-pixel shader for Field.draw. scale = device px per CSS px. */
export function jelly(pal, o, scale, light) {
  o = { ...jellyDefaults, ...o };
  const C = lin3(pal.color), Lt = lin3(pal.light), Dp = lin3(pal.deep);
  const Dk = [Dp[0] * 0.3, Dp[1] * 0.3, Dp[2] * 0.3]; // the deepest folds
  const lean = light || [0, 0];
  const K = norm(-3 + lean[0] * 3, -4 + lean[1] * 3, 4), KI = [2.2, 2.07, 2.12];
  const R = norm(3.5, -1.5, -4), RI = [C[0] * 5, C[1] * 5, C[2] * 5];
  const F = norm(2, 3, 3), FI = [Lt[0] * 0.8, Lt[1] * 0.8, Lt[2] * 0.8];
  // Per light: direction, intensity, half vector (the view is straight on, so it is fixed)
  // and the Fresnel term on it.
  const lights = [[K, KI], [R, RI], [F, FI]].map(([L, I]) => {
    const H = norm(L[0], L[1], L[2] + 1);
    const f = 1 - H[2], f2 = f * f;
    return { L, I, H, fr: 0.036 + 0.964 * f2 * f2 * f };
  });
  const KH = lights[0].H;
  // Soft box reflected by the varnish, up and to the left.
  const WIN = norm(-0.55 + lean[0] * 0.4, -0.75 + lean[1] * 0.4, 0.45);
  const map = skinMap(), MS = map.size, M = map.data;
  const tex = MS / 2 / (o.size * scale); // texels per device px
  const ox = o.x * scale, oy = o.y * scale;
  const wk = 5 / (o.r * scale), wt = o.t, wa = o.wobble * 0.55;
  // Sheen (Charlie distribution, roughness 0.35): (2 + 1/a) / 2pi * sin^(1/a), with 1/a ~ 8.
  const sheenN = ((2 + 8.16) / (2 * Math.PI)) * 0.35 * o.sheen;
  const clear = o.clear, skin = o.skin, iri = o.iri, rough0 = o.rough;
  const ccA2 = 0.0225 * 0.0225, ccK = 0.25 * 0.04 * clear * 2.2;
  const out = [0, 0, 0];
  // Swirl ramp: deep folds, mid body, light crests; hollows are a bit rougher.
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
    const ph = (i / 255) * 10.05;
    IRI[i] = 1 + o.iri * Math.cos(ph);
    IRI[256 + i] = 1 + o.iri * Math.cos(ph - 2.1);
    IRI[512 + i] = 1 + o.iri * Math.cos(ph - 4.2);
  }

  function shade(X, Y, nx, ny, nz) {
    // Skin: bilinear lookup in the swirl map.
    let u = (X - ox) * tex, v = (Y - oy) * tex;
    u -= Math.floor(u / MS) * MS;
    v -= Math.floor(v / MS) * MS;
    const iu = u | 0, iv = v | 0, fu = u - iu, fv = v - iv;
    const iu1 = iu + 1 === MS ? 0 : iu + 1, iv1 = iv + 1 === MS ? 0 : iv + 1;
    const a = M[iv * MS + iu], b = M[iv * MS + iu1], c = M[iv1 * MS + iu], d = M[iv1 * MS + iu1];
    // Mostly mid tones: the swirls tint, they do not marble.
    const lum = 0.12 + 0.55 * (a + (b - a) * fu + (c - a) * fv + (a - b - c + d) * fu * fv);
    // Ripples, only while shaken: the normal sways with a few crossed waves.
    if (wa > 0.01) {
      const sx = Math.sin(X * wk + wt * 7) * Math.sin(Y * wk * 0.9 - wt * 6.1);
      const sy = Math.sin(X * wk * 1.7 - wt * 9) * Math.sin(Y * wk * 1.5 + wt * 8.3);
      const k = wa * (1 - nz * 0.5);
      nx += sx * k;
      ny += sy * k;
      const il = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz);
      nx *= il; ny *= il; nz *= il;
    }

    // Albedo and roughness from the swirl ramp.
    const li4 = ((lum * 255) | 0) * 4;
    const ar = RAMP[li4], ag = RAMP[li4 + 1], ab = RAMP[li4 + 2], rough = RAMP[li4 + 3];
    const al = rough * rough, a2 = al * al, kv = al * 0.5;
    const nv = nz < 1e-3 ? 1e-3 : nz;
    const q = 1 - nv, q2 = q * q, fv5 = q2 * q2 * q;
    // Varnish: lets less light through at grazing angles.
    const ccF = (0.04 + 0.96 * fv5) * clear;

    // Image based light: a room, brighter above.
    const ed = (0.25 + 0.75 * sstep(-0.3, 1, -ny)) * 0.55;
    let r = ar * ed, g = ag * ed, bl = ab * ed;
    const rx = 2 * nz * nx, ry = 2 * nz * ny, rz = 2 * nz * nz - 1;
    const envR = 0.25 + 0.75 * sstep(-0.3, 1, -ry);
    const win = sstep(0.82, 0.96, rx * WIN[0] + ry * WIN[1] + rz * WIN[2]);
    const fEnv = 0.04 + (Math.max(1 - rough, 0.04) - 0.04) * fv5;
    const es = fEnv * (envR * 0.85 * (1 - rough * 0.7) + win * 2 * (1 - rough));
    r += es; g += es; bl += es;

    const gv = nv * (1 - kv) + kv;
    for (let i = 0; i < 3; i++) {
      const li = lights[i], L = li.L, H = li.H, I = li.I;
      const nl = nx * L[0] + ny * L[1] + nz * L[2];
      if (nl <= 0) continue;
      let nh = nx * H[0] + ny * H[1] + nz * H[2];
      nh = nh < 0 ? 0 : nh;
      const dd = nh * nh * (a2 - 1) + 1;
      const spec = ((a2 / (Math.PI * dd * dd)) * li.fr * nl) / (4 * (nl * (1 - kv) + kv) * gv);
      const s2 = 1 - nh * nh, s4 = s2 * s2;
      const sh = (sheenN * s4 * s4 * nl) / (4 * (nl + nv - nl * nv));
      const dif = nl * 0.3183;
      r += (ar * dif + spec + sh * Lt[0]) * I[0];
      g += (ag * dif + spec + sh * Lt[1]) * I[1];
      bl += (ab * dif + spec + sh * Lt[2]) * I[2];
    }
    const ccA = 1 - ccF;
    r *= ccA; g *= ccA; bl *= ccA;

    // Clearcoat: a sharp highlight from the key, and the soft box.
    let cc = ccF * (envR * 0.6 + win * 3.2);
    const knl = nx * K[0] + ny * K[1] + nz * K[2];
    if (knl > 0) {
      const nh = nx * KH[0] + ny * KH[1] + nz * KH[2];
      if (nh > 0.9) {
        const dd = nh * nh * (ccA2 - 1) + 1;
        cc += Math.min(60, ccA2 / (Math.PI * dd * dd)) * ccK * knl;
      }
    }
    // Thin film: the fresnel edge shifts hue a little (only where the varnish shows).
    const ii = (nv * 255) | 0;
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
