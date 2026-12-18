// WebGL jelly renderer: the goo as a real 3D surface, ray marched on the GPU.
//
// Every primitive (ball or capsule) is a 3D signed distance. They are merged with a smooth
// minimum, so the goo is ONE surface: no ball shows through, necks and bridges come from
// the blend itself. Each pixel casts a ray straight down, finds the surface, takes the true
// normal there and lights it like a varnished candy (see jelly.js for the same model on
// the CPU): three lights, GGX base, clearcoat, velvet sheen, a soft box reflection, thin-film
// iridescence, and a swirl skin wrapped around the goo in 3D (triplanar) that rolls as it
// moves. Shaking it ripples the surface. ACES filmic, then sRGB.
//
// Same draw(prims, palette, opts) as Field. Full device resolution, a fraction of a ms.

import { skinMap } from './texture.js';

const MAX = 40;

const VS = `attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}`;

const FS = `precision highp float;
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

const toLin = (c) => {
  c /= 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};
const lin3 = (c) => [toLin(c[0]), toLin(c[1]), toLin(c[2])];
const norm = (x, y, z) => {
  const l = Math.hypot(x, y, z);
  return [x / l, y / l, z / l];
};

export class GLField {
  /** Returns null when WebGL is not available. */
  static create(canvas) {
    let gl = null;
    try {
      gl = canvas.getContext('webgl', { premultipliedAlpha: true, alpha: true, antialias: false });
    } catch {}
    if (!gl) return null;
    const f = new GLField(canvas, gl);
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
        console.warn('goo.js: shader', gl.getShaderInfoLog(s));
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
    const loc = gl.getAttribLocation(p, 'p');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    this.u = {};
    for (const n of ['uRes', 'uDpr', 'uN', 'uP', 'uR', 'uR2', 'uW', 'uK', 'uT', 'uWob', 'uSize', 'uZ', 'uC', 'uL', 'uD', 'uK1', 'uWin', 'uMat', 'uCen', 'uRot', 'uSkin', 'uRipple'])
      this.u[n] = gl.getUniformLocation(p, n);
    // Swirl skin as a repeating luminance texture.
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
    canvas.addEventListener('webglcontextlost', (e) => e.preventDefault());
  }

  resize(w, h) {
    const s = Math.min(globalThis.devicePixelRatio || 1, 2) * this.quality;
    this.scale = s;
    this.w = w;
    this.h = h;
    this.canvas.width = Math.max(1, Math.ceil(w * s));
    this.canvas.height = Math.max(1, Math.ceil(h * s));
    this.canvas.style.width = w + 'px';
    this.canvas.style.height = h + 'px';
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
    const gl = this.gl, u = this.u, P = this.P, R = this.R, Wt = this.W, j = opts.jelly || {};
    if (gl.isContextLost()) return;
    let n = 0, top = 0;
    for (const p of prims) {
      if (n >= MAX || !(p.r > 0.2)) continue;
      P[n * 4] = p.x; P[n * 4 + 1] = p.y; P[n * 4 + 2] = p.x2 ?? p.x; P[n * 4 + 3] = p.y2 ?? p.y;
      R[n] = p.r;
      this.R2[n] = p.r2 ?? p.r;
      Wt[n] = p.w ?? 1; // 0..1: fade a shape in or out of the goo without a pop
      top = Math.max(top, p.r, p.r2 || 0);
      n++;
    }
    gl.clear(gl.COLOR_BUFFER_BIT);
    if (!n) return;
    const lean = opts.light || [0, 0];
    const K = norm(-3 + lean[0] * 3, -4 + lean[1] * 3, 4);
    const WIN = norm(-0.55 + lean[0] * 0.4, -0.75 + lean[1] * 0.4, 0.45);
    const ax = (j.roll && j.roll[0]) || 0, ay = (j.roll && j.roll[1]) || 0;
    const cx = Math.cos(ax), sx = Math.sin(ax), cy = Math.cos(ay), sy = Math.sin(ay);
    // Rotation about x then y (column major for GLSL).
    const rot = [cy, sx * sy, -cx * sy, 0, cx, sx, sy, -sx * cy, cx * cy];
    const blend = j.blend ?? top * 0.35;
    gl.uniform2f(u.uRes, this.w, this.h);
    gl.uniform1f(u.uDpr, this.scale);
    gl.uniform1i(u.uN, n);
    gl.uniform4fv(u.uP, P);
    gl.uniform1fv(u.uR, R);
    gl.uniform1fv(u.uW, Wt);
    gl.uniform1fv(u.uR2, this.R2);
    gl.uniform1f(u.uK, blend);
    gl.uniform1f(u.uT, j.t || 0);
    gl.uniform1f(u.uWob, j.wobble || 0);
    gl.uniform1f(u.uSize, j.size || 60);
    gl.uniform1f(u.uRipple, j.r || 40);
    gl.uniform1f(u.uZ, top * 2 + blend);
    gl.uniform3fv(u.uC, lin3(pal.color));
    gl.uniform3fv(u.uL, lin3(pal.light));
    gl.uniform3fv(u.uD, lin3(pal.deep));
    gl.uniform3fv(u.uK1, K);
    gl.uniform3fv(u.uWin, WIN);
    gl.uniform4f(u.uMat, j.rough ?? 0.2, j.clear ?? 1, j.sheen ?? 0.7, j.skin ?? 0.5);
    gl.uniform3f(u.uCen, j.cx || 0, j.cy || 0, 0);
    gl.uniformMatrix3fv(u.uRot, false, rot);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}
