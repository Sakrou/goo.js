// Puffy 3D shading for a soft-body outline, with plain Canvas 2D:
// a vertical body gradient, an inner shadow on the far side, an inner light on the near
// side and a soft specular spot that leans toward the pointer.

import { rgba, mix } from './color.js';

export function drawPuffy(ctx, path, pal, box, light = [0, 0], scale = 1) {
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
  // A frame with the body as a hole: its shadow only falls inside the body.
  const hole = new Path2D();
  hole.rect(x - 400, y - 400, w + 800, h + 800);
  hole.addPath(path);
  const r = Math.min(w, h);

  ctx.shadowColor = rgba(mix(D, [20, 0, 10], 0.45), 0.85);
  ctx.shadowBlur = r * 0.28 * scale;
  ctx.shadowOffsetX = -r * 0.06 * scale;
  ctx.shadowOffsetY = -r * 0.14 * scale;
  ctx.fillStyle = '#000';
  ctx.fill(hole, 'evenodd');

  ctx.shadowColor = rgba(L, 0.9);
  ctx.shadowBlur = r * 0.16 * scale;
  ctx.shadowOffsetX = r * 0.03 * scale;
  ctx.shadowOffsetY = r * 0.07 * scale;
  ctx.fill(hole, 'evenodd');
  ctx.shadowColor = 'transparent';

  // Specular spot.
  const sx = x + w * (0.3 + light[0] * 0.2), sy = y + h * (0.24 + light[1] * 0.12);
  const rad = Math.max(w, h) * 0.32;
  const g = ctx.createRadialGradient(sx, sy, 0, sx, sy, rad);
  g.addColorStop(0, 'rgba(255,255,255,0.55)');
  g.addColorStop(0.35, 'rgba(255,255,255,0.14)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.ellipse(sx, sy, rad, rad * Math.min(0.55, h / w + 0.15), 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}
