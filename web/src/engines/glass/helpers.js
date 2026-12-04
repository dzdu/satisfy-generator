/* glass: shared constants and geometry helpers. */
import { H, TAU, W, rnd, rr } from '../../core/index.js';

/* ---------- constants ---------- */
export const CELL = 4,
  GW = W / CELL,
  GH = H / CELL,
  BW = Math.ceil(GW / 8),
  BH = Math.ceil(GH / 8);
export const AR = 490,
  ATH = 6,
  COIN = 44,
  VMAX = 1300,
  CHIPV = 110,
  MAXT = 35,
  IDLE = 1.5,
  COOL = 0.25,
  PACE = 24;
export const COINC = {
  2: '#b9f2c6',
  3: '#cbbaf4',
  4: '#86ddd0',
  5: '#e9e1cf',
  7: '#f4a4ca',
  10: '#ffc48e',
  15: '#ffe07a',
  20: '#ff9f8e',
};
export const VALS = {
  low: [
    [2, 3],
    [4, 5, 7],
  ],
  mid: [
    [2, 3, 4],
    [5, 7, 10],
  ],
  high: [
    [3, 4, 5],
    [7, 10, 15],
  ],
};
export const NEON = [
  ['#4fd9ea', 'Turquoise'],
  ['#b38bff', 'Purple'],
  ['#7dff9a', 'Lime|2'],
  ['#ffcf5a', 'Gold'],
  ['#ff6fb5', 'Pink|2'],
];
export const BALLS = [
  ['#ff2a2a', 'Red'],
  ['#ffd23a', 'Yellow'],
  ['#ffffff', 'White|2'],
  ['#6dff6a', 'Green'],
  ['#ff5ad1', 'Pink'],
  ['#3fb6ff', 'Blue'],
];
/* ---------- jagged outlines ---------- */
export function zig(pts, x0, y0, x1, y1, step, amp) {
  // jagged polyline from (x0,y0) to (x1,y1), endpoints excluded
  const L = Math.hypot(x1 - x0, y1 - y0),
    n = Math.max(2, Math.round(L / step)),
    nx = -(y1 - y0) / L,
    ny = (x1 - x0) / L;
  for (let i = 1; i < n; i++) {
    const t = (i + rr(-0.3, 0.3)) / n,
      o = rr(-amp, amp) * (rnd() < 0.12 ? 2.6 : 1);
    pts.push([x0 + (x1 - x0) * t + nx * o, y0 + (y1 - y0) * t + ny * o]);
  }
}
export function jagCircle(cx, cy, R, amp) {
  const pts = [],
    n = Math.max(24, Math.round((TAU * R) / 22));
  for (let i = 0; i < n; i++) {
    const a = ((i + rr(-0.3, 0.3)) * TAU) / n,
      r = R + rr(-amp, amp) * (rnd() < 0.12 ? 2.4 : 1);
    pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
  }
  return pts;
}
export function inPolys(x, y, polys) {
  // even-odd over several polygons
  let inside = false;
  for (const P of polys)
    for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
      const a = P[i],
        b = P[j];
      if (a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside;
    }
  return inside;
}
export function polyArea(P) {
  let s = 0;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) s += (P[j][0] + P[i][0]) * (P[j][1] - P[i][1]);
  return Math.abs(s) / 2;
}
export function crack(x, y, a, L) {
  // a thin, slightly kinked crack line with an optional branch
  const out = [],
    pts = [[x, y]];
  let d = 0,
    px = x,
    py = y;
  while (d < L) {
    const s = rr(10, 26);
    a += rr(-0.25, 0.25);
    px += Math.cos(a) * s;
    py += Math.sin(a) * s;
    d += s;
    pts.push([px, py]);
  }
  out.push(pts);
  if (rnd() < 0.45 && pts.length > 2) {
    const k = 1 + ((rnd() * (pts.length - 2)) | 0),
      b = a + rr(-1, 1);
    out.push([pts[k], [pts[k][0] + Math.cos(b) * L * 0.4, pts[k][1] + Math.sin(b) * L * 0.4]]);
  }
  return out;
}
