/* Ball physics helpers: reflection, wall/point/segment/arc contacts and all-pairs collisions. */
import { TAU, clamp, wrap } from './math.js';
import { rnd } from './rng.js';

/** Reflects the velocity of b off a surface with normal (nx, ny); returns true if b was moving into it. */
export function reflect(b, nx, ny, e) {
  const vn = b.vx * nx + b.vy * ny;
  if (vn >= 0) return false;
  b.vx -= (1 + e) * vn * nx;
  b.vy -= (1 + e) * vn * ny;
  return true;
}

/** Keeps a ball moving at least `min` px/s (random direction if it stopped). */
export function kick(b, min) {
  if (!(min > 0)) return;
  const s = Math.hypot(b.vx, b.vy);
  if (s >= min) return;
  if (s < 1e-3) {
    const a = rnd() * TAU;
    b.vx = Math.cos(a) * min;
    b.vy = Math.sin(a) * min;
  } else {
    b.vx *= min / s;
    b.vy *= min / s;
  }
}

/** Keeps b inside the circle (cx, cy, R). */
export function wallIn(b, cx, cy, R, e) {
  const dx = b.x - cx;
  const dy = b.y - cy;
  const d = Math.hypot(dx, dy) || 1e-6;
  if (d + b.r <= R) return false;
  const ux = dx / d;
  const uy = dy / d;
  b.x = cx + ux * (R - b.r);
  b.y = cy + uy * (R - b.r);
  return reflect(b, -ux, -uy, e);
}

/** Collides b with a round point of radius `rad`. */
export function pointHit(b, px, py, rad, e) {
  const dx = b.x - px;
  const dy = b.y - py;
  const d = Math.hypot(dx, dy);
  const m = b.r + rad;
  if (d >= m || d < 1e-6) return false;
  const nx = dx / d;
  const ny = dy / d;
  b.x = px + nx * m;
  b.y = py + ny * m;
  return reflect(b, nx, ny, e);
}

/** Collides b with the segment (x1, y1)–(x2, y2). */
export function segHit(b, x1, y1, x2, y2, e) {
  const ex = x2 - x1;
  const ey = y2 - y1;
  const t = clamp(((b.x - x1) * ex + (b.y - y1) * ey) / (ex * ex + ey * ey), 0, 1);
  return pointHit(b, x1 + ex * t, y1 + ey * t, 0, e);
}

/** Collides b with a ring of radius R and thickness th, rotated by rot, with gaps [{c, h}] in ring-local angles. */
export function arcHit(b, cx, cy, R, th, rot, gaps, e) {
  const dx = b.x - cx;
  const dy = b.y - cy;
  const d = Math.hypot(dx, dy) || 1e-6;
  const ht = th / 2;
  if (Math.abs(d - R) > ht + b.r) return false;
  const a = Math.atan2(dy, dx) - rot;
  for (const g of gaps) {
    if (Math.abs(wrap(a - g.c)) >= g.h) continue;
    // inside a gap: only the two rounded gap ends can be hit
    const e1 = g.c - g.h + rot;
    const e2 = g.c + g.h + rot;
    const h1 = pointHit(b, cx + Math.cos(e1) * R, cy + Math.sin(e1) * R, ht, e);
    const h2 = pointHit(b, cx + Math.cos(e2) * R, cy + Math.sin(e2) * R, ht, e);
    return h1 || h2;
  }
  const inside = d < R;
  const ux = dx / d;
  const uy = dy / d;
  const td = inside ? R - ht - b.r : R + ht + b.r;
  b.x = cx + ux * td;
  b.y = cy + uy * td;
  return reflect(b, inside ? -ux : ux, inside ? -uy : uy, e);
}

/* All-pairs ball collisions on a uniform grid (typed-array linked lists, no allocation per frame). */
const GX0 = -200;
const GY0 = -400;
let gHead = new Int32Array(0);
let gNext = new Int32Array(0);

function collidePair(b, o, e) {
  const dx = o.x - b.x;
  const dy = o.y - b.y;
  const mm = b.r + o.r;
  const d2 = dx * dx + dy * dy;
  if (d2 >= mm * mm || d2 < 1e-12) return;
  const d = Math.sqrt(d2);
  const nx = dx / d;
  const ny = dy / d;
  const ov = (mm - d) / 2;
  b.x -= nx * ov;
  b.y -= ny * ov;
  o.x += nx * ov;
  o.y += ny * ov;
  const vn = (o.vx - b.vx) * nx + (o.vy - b.vy) * ny;
  if (vn >= 0) return;
  const j = (-(1 + e) * vn) / 2;
  b.vx -= j * nx;
  b.vy -= j * ny;
  o.vx += j * nx;
  o.vy += j * ny;
}

export function collideAll(B, e) {
  const n = B.length;
  if (n < 2) return;
  let mr = 2;
  for (const b of B) if (b.r > mr) mr = b.r;
  const cs = mr * 2 + 1;
  const gw = Math.ceil(1480 / cs) + 2;
  const gh = Math.ceil(2720 / cs) + 2;
  const nc = gw * gh;
  if (gHead.length < nc) gHead = new Int32Array(nc);
  if (gNext.length < n) gNext = new Int32Array(n * 2);
  gHead.fill(-1, 0, nc);
  const col = (b) => clamp(Math.floor((b.x - GX0) / cs), 0, gw - 1);
  const row = (b) => clamp(Math.floor((b.y - GY0) / cs), 0, gh - 1);
  for (let i = 0; i < n; i++) {
    const c = col(B[i]) + row(B[i]) * gw;
    gNext[i] = gHead[c];
    gHead[c] = i;
  }
  for (let i = 0; i < n; i++) {
    const cx = col(B[i]);
    const cy = row(B[i]);
    for (let yy = Math.max(0, cy - 1); yy <= Math.min(gh - 1, cy + 1); yy++) {
      for (let xx = Math.max(0, cx - 1); xx <= Math.min(gw - 1, cx + 1); xx++) {
        for (let j = gHead[xx + yy * gw]; j >= 0; j = gNext[j]) if (j > i) collidePair(B[i], B[j], e);
      }
    }
  }
}

/** A new ball at (x, y) moving in a random direction at speed sp. */
export function ball(x, y, r, c, sp) {
  const a = rnd() * TAU;
  return { x, y, r, c, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, tr: [] };
}
