/* cascade: shared constants and geometry helpers. */
import { CX, CY, pointHit, reflect, rr, wrap } from '../../core/index.js';

export const RW = 480; // outer wall radius (y ≈ 530…1490)
export const VMAX = 2200; // speed clamp: < ring band per 1/240 s step, so nothing tunnels
// No text on the canvas: a gate shows its strength by colour, by the size of its end caps and by pips
// (one dot per ball that comes out: 2 dots = ×2, 3 dots = ×3, 6 dots = +5).
export const GATE = {
  x2: { add: 1, col: '#62ff9a', cap: 2.5 },
  x3: { add: 2, col: '#ffb54a', cap: 4 },
  p5: { add: 5, col: '#5fd8ff', cap: 5.5 },
};
export const MODES = [
  ['x2', '×2 per ring'],
  ['x3', '×3 per ring'],
  ['gates', 'Gates: ×2 / ×3 / +5 / empty'],
];
// After a wall bounce make sure the ball leaves the wall at ≥ ~25°, so nothing skates around an annulus forever.
// Also jitter the bounce a little: reflections off concentric circles conserve angular momentum, and without
// this a ball can co-rotate with its ring for many seconds, never meeting a gap.
export function unskate(b, nx, ny) {
  const j = rr(-0.2, 0.2),
    cj = Math.cos(j),
    sj = Math.sin(j),
    vx = b.vx * cj - b.vy * sj;
  b.vy = b.vx * sj + b.vy * cj;
  b.vx = vx;
  const s = Math.hypot(b.vx, b.vy),
    vn = b.vx * nx + b.vy * ny,
    m = 0.42 * s;
  if (vn >= m || s < 1) return;
  const tx = -ny,
    ty = nx,
    vt = b.vx * tx + b.vy * ty,
    st = Math.sqrt(s * s - m * m) * (vt < 0 ? -1 : 1);
  b.vx = nx * m + tx * st;
  b.vy = ny * m + ty * st;
}
export function pushOut(b, R, e) {
  // one-way wall: ball centre must stay at distance ≥ R
  const dx = b.x - CX,
    dy = b.y - CY,
    d = Math.hypot(dx, dy) || 1e-6;
  if (d >= R) return false;
  const ux = dx / d,
    uy = dy / d;
  b.x = CX + ux * R;
  b.y = CY + uy * R;
  const hit = reflect(b, ux, uy, e);
  if (hit) unskate(b, ux, uy);
  return hit;
}
// Ball inside a gapped ring. Returns 1 on a hit.
export function ringIn(b, R, ht, rot, gaps, e, pull) {
  const dx = b.x - CX,
    dy = b.y - CY,
    d = Math.hypot(dx, dy) || 1e-6;
  if (Math.abs(d - R) > ht + b.r) return 0;
  const a = Math.atan2(dy, dx) - rot;
  for (const g of gaps)
    if (Math.abs(wrap(a - g.c)) < g.h) {
      let hit = 0;
      b.vx += (dx / d) * pull;
      b.vy += (dy / d) * pull; // gentle suction through the gap: no ball can skim past it forever
      let ea = g.c - g.h + rot;
      if (pointHit(b, CX + Math.cos(ea) * R, CY + Math.sin(ea) * R, ht, e)) hit = 1;
      ea = g.c + g.h + rot;
      if (pointHit(b, CX + Math.cos(ea) * R, CY + Math.sin(ea) * R, ht, e)) hit = 1;
      return hit;
    }
  const ux = dx / d,
    uy = dy / d;
  if (d < R) {
    const td = R - ht - b.r;
    b.x = CX + ux * td;
    b.y = CY + uy * td;
    if (reflect(b, -ux, -uy, e)) {
      unskate(b, -ux, -uy);
      return 1;
    }
    return 0;
  }
  const td = R + ht + b.r;
  b.x = CX + ux * td;
  b.y = CY + uy * td; // centre already past the middle (came through the gap): let it out
  return reflect(b, ux, uy, e) ? 1 : 0;
}
export function sepGroup(B) {
  // pairwise elastic push-apart for a handful of balls
  for (let i = 0; i < B.length; i++)
    for (let j = i + 1; j < B.length; j++) {
      const b = B[i],
        o = B[j],
        dx = o.x - b.x,
        dy = o.y - b.y,
        d = Math.hypot(dx, dy),
        mm = (b.r + o.r) * 1.15;
      if (d >= mm || d < 1e-6) continue;
      const nx = dx / d,
        ny = dy / d,
        ov = (mm - d) / 2;
      b.x -= nx * ov;
      b.y -= ny * ov;
      o.x += nx * ov;
      o.y += ny * ov;
      const vn = (o.vx - b.vx) * nx + (o.vy - b.vy) * ny;
      if (vn < 0) {
        b.vx += vn * nx;
        b.vy += vn * ny;
        o.vx -= vn * nx;
        o.vy -= vn * ny;
      }
    }
}
