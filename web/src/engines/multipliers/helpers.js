/* multipliers: shared constants and geometry helpers. */
import { CX, CY, clamp } from '../../core/index.js';

export const NEON = '#4fd8ea',
  RIM = '#e9c84f',
  INK = '#26202c';
export const COIN_FILL = {
  2: '#bdf0c8',
  3: '#bfe0ff',
  4: '#9fe2d6',
  5: '#e6dfcf',
  6: '#ffd39b',
  7: '#f2a7c9',
  8: '#d5b9ff',
  9: '#ffb3a6',
  10: '#fff09a',
};
export const BALL_COL = { red: '#f2271c', white: '#f4f1ea', gold: '#ffc83a', mint: '#5df2b0' };
export const RA = 505,
  AR = RA - 4; // arena radius (bigger than core's ARENA, like the reference) and its inner wall

/* reflection off a moving wall (wall velocity wx, wy) */
export function bounceV(b, nx, ny, e, wx, wy) {
  const vn = (b.vx - wx) * nx + (b.vy - wy) * ny;
  if (vn < 0) {
    b.vx -= (1 + e) * vn * nx;
    b.vy -= (1 + e) * vn * ny;
    return -vn;
  }
  return 0;
}
export function capSpeed(b, m) {
  const s = Math.hypot(b.vx, b.vy);
  if (s > m) {
    b.vx *= m / s;
    b.vy *= m / s;
  }
}
export function arenaIn(b, e) {
  const dx = b.x - CX,
    dy = b.y - CY,
    d = Math.hypot(dx, dy) || 1e-6,
    m = AR - b.r;
  if (d <= m) return 0;
  const ux = dx / d,
    uy = dy / d;
  b.x = CX + ux * m;
  b.y = CY + uy * m;
  return bounceV(b, -ux, -uy, e, 0, 0);
}
/* Allocation-free uniform-grid ball collisions (same response as collideAll, several times faster for dense piles). */
export let gHead = new Int32Array(0),
  gNext = new Int32Array(0);
export function collideGrid(B, e) {
  const n = B.length;
  if (n < 2) return;
  let mr = 2;
  for (let i = 0; i < n; i++) if (B[i].r > mr) mr = B[i].r;
  const cs = mr * 2 + 1,
    gx0 = -200,
    gy0 = -400,
    gw = Math.ceil(1480 / cs) + 2,
    gh = Math.ceil(2720 / cs) + 2,
    nc = gw * gh;
  if (gHead.length < nc) gHead = new Int32Array(nc);
  if (gNext.length < n) gNext = new Int32Array(n * 2);
  gHead.fill(-1, 0, nc);
  for (let i = 0; i < n; i++) {
    const b = B[i],
      c = clamp(Math.floor((b.x - gx0) / cs), 0, gw - 1) + clamp(Math.floor((b.y - gy0) / cs), 0, gh - 1) * gw;
    gNext[i] = gHead[c];
    gHead[c] = i;
  }
  for (let i = 0; i < n; i++) {
    const b = B[i],
      cx = clamp(Math.floor((b.x - gx0) / cs), 0, gw - 1),
      cy = clamp(Math.floor((b.y - gy0) / cs), 0, gh - 1);
    for (let oy = -1; oy <= 1; oy++) {
      const yy = cy + oy;
      if (yy < 0 || yy >= gh) continue;
      for (let ox = -1; ox <= 1; ox++) {
        const xx = cx + ox;
        if (xx < 0 || xx >= gw) continue;
        for (let j = gHead[xx + yy * gw]; j >= 0; j = gNext[j]) {
          if (j <= i) continue;
          const o = B[j],
            dx = o.x - b.x,
            dy = o.y - b.y,
            mm = b.r + o.r,
            d2 = dx * dx + dy * dy;
          if (d2 >= mm * mm || d2 < 1e-12) continue;
          const d = Math.sqrt(d2),
            nx = dx / d,
            ny = dy / d,
            ov = (mm - d) / 2;
          b.x -= nx * ov;
          b.y -= ny * ov;
          o.x += nx * ov;
          o.y += ny * ov;
          const vn = (o.vx - b.vx) * nx + (o.vy - b.vy) * ny;
          if (vn < 0) {
            const j2 = (-(1 + e) * vn) / 2;
            b.vx -= j2 * nx;
            b.vy -= j2 * ny;
            o.vx += j2 * nx;
            o.vy += j2 * ny;
          }
        }
      }
    }
  }
}
