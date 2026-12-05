/* smash: shared constants and geometry helpers. */
import { TAU, clamp, rnd } from '../../core/index.js';

export const SHAPES = [
  ['circle', 'Circle'],
  ['hex', 'Hexagon'],
  ['square', 'Square'],
  ['heart', 'Heart'],
  ['ring', 'Donut (ring)'],
];
export const PATTERNS = [
  ['spiral', 'Spiral'],
  ['stripes', 'Stripes'],
  ['waves', 'Waves'],
  ['rings', 'Rings'],
  ['sectors', 'Sectors'],
  ['radial', 'Radial gradient'],
  ['angle', 'Circular rainbow'],
  ['diag', 'Diagonal'],
  ['checker', 'Checkerboard'],
  ['random', 'Random|2'],
];
export const RACE_PAT = ['spiral', 'stripes', 'waves', 'rings', 'sectors', 'diag'];
export const FX = [
  ['shatter', 'Burst into sparks'],
  ['fall', 'Fall down'],
  ['pile', 'Pile up'],
  ['vanish', 'Pop'],
];
export const TEAM = [
  'hsl(355,92%,60%)',
  'hsl(205,95%,58%)',
  'hsl(50,100%,55%)',
  'hsl(130,78%,50%)',
  'hsl(285,85%,66%)',
  'hsl(25,100%,57%)',
];
// colour words carry a grammar context for the Russian translation ('red|m' = masculine singular)
export const cap1 = (s) => s.charAt(0).toUpperCase() + s.slice(1);
export const TEAM_NAME = ['red|m', 'blue|m', 'yellow|m', 'green|m', 'purple|m', 'orange|m'];
export const SPLITS = [0.1, 0.3, 0.55];
export const FLOOR = 1712,
  PILE_H = 140,
  PX0 = 60,
  PX1 = 1020,
  LY = 520,
  LH = 1210;
export const MAXV = 2800,
  MAXB = 16;
/* ---------- canvas helpers (guarded so Node tests run without a DOM) ---------- */
export function mkCanvas(w, h) {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h);
  if (typeof document !== 'undefined') {
    const e = document.createElement('canvas');
    e.width = w;
    e.height = h;
    return e;
  }
  return null;
}
export const SPR = new Map();
export function sprite(col, r) {
  const k = col + '|' + r.toFixed(2);
  let s = SPR.get(k);
  if (s !== undefined) return s;
  const sz = Math.ceil(r * 2 + 3),
    cv = mkCanvas(sz, sz);
  s = null;
  if (cv) {
    const g = cv.getContext('2d'),
      m = sz / 2;
    g.fillStyle = col;
    g.beginPath();
    g.arc(m, m, r, 0, TAU);
    g.fill();
    let gr = g.createRadialGradient(m, m, r * 0.45, m, m, r);
    gr.addColorStop(0, 'rgba(0,0,0,0)');
    gr.addColorStop(1, 'rgba(0,0,0,.38)');
    g.fillStyle = gr;
    g.beginPath();
    g.arc(m, m, r, 0, TAU);
    g.fill();
    gr = g.createRadialGradient(m - r * 0.35, m - r * 0.38, 0, m - r * 0.35, m - r * 0.38, r * 0.75);
    gr.addColorStop(0, 'rgba(255,255,255,.75)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr;
    g.beginPath();
    g.arc(m, m, r, 0, TAU);
    g.fill();
    s = { cv, sz };
  }
  SPR.set(k, s);
  return s;
}
/* ---------- field geometry ---------- */
export function inside(shape, x, y, lim) {
  const d = Math.hypot(x, y);
  if (d > lim) return false;
  switch (shape) {
    case 'hex':
      return Math.abs(y) <= lim * 0.866 && 1.732 * Math.abs(x) + Math.abs(y) <= 1.732 * lim;
    case 'square': {
      const a = lim * 0.72;
      return Math.abs(x) <= a && Math.abs(y) <= a;
    }
    case 'heart': {
      const s = lim / 1.2,
        X = x / s,
        Y = -y / s + 0.12,
        q = X * X + Y * Y - 1;
      return q * q * q - X * X * Y * Y * Y <= 0;
    }
    case 'ring':
      return d >= lim * 0.42;
    default:
      return true;
  }
}
export function colourIdx(pt, x, y, lim, n, c) {
  const d = Math.hypot(x, y),
    a = (Math.atan2(y, x) + Math.PI) / TAU,
    Q = (v) => Math.min(n - 1, Math.max(0, Math.floor(v * n)));
  const frac = (v) => v - Math.floor(v);
  switch (pt) {
    case 'spiral':
      return Q(frac(a + (d / lim) * 0.6));
    case 'sectors':
      return Q(frac(a + 0.25));
    case 'rings':
      return Q(d / (lim + 1));
    case 'diag':
      return Q((x + y) / (2.83 * lim) + 0.5);
    case 'waves':
      return Q((y + Math.sin((x / lim) * Math.PI * 1.5) * lim * 0.16 + lim) / (2 * lim));
    case 'checker': {
      const sq = Math.max(c * 4, (2 * lim) / Math.max(2, n)),
        i = Math.floor(x / sq) & 1,
        j = Math.floor(y / sq) & 1;
      return i * 2 + j;
    }
    case 'radial':
      return Math.min(31, Math.floor((d / (lim + 1)) * 32));
    case 'angle':
      return Math.min(31, Math.floor(a * 32));
    case 'random':
      return Math.floor(rnd() * n);
    default:
      return Q((y + lim) / (2 * lim));
  }
}
export const nColours = (pt, n) => (pt === 'radial' || pt === 'angle' ? 32 : pt === 'checker' ? 4 : n);
/* ---------- grid ---------- */
export function gkey(S, x, y) {
  return clamp(Math.floor(x / S.hs), 0, S.gw - 1) + clamp(Math.floor(y / S.hs), 0, S.gh - 1) * S.gw;
}
export function near(S, x, y, R, fn) {
  const x0 = clamp(Math.floor((x - R) / S.hs), 0, S.gw - 1),
    x1 = clamp(Math.floor((x + R) / S.hs), 0, S.gw - 1);
  const y0 = clamp(Math.floor((y - R) / S.hs), 0, S.gh - 1),
    y1 = clamp(Math.floor((y + R) / S.hs), 0, S.gh - 1),
    R2 = R * R;
  for (let gy = y0; gy <= y1; gy++)
    for (let gx = x0; gx <= x1; gx++) {
      const a = S.grid[gx + gy * S.gw];
      if (!a) continue;
      // backwards: pop() swap-removes the current entry with the last (already visited) one
      for (let i = a.length - 1; i >= 0; i--) {
        const q = a[i];
        if (!q) continue;
        const dx = q.x - x,
          dy = q.y - y;
        if (dx * dx + dy * dy < R2) fn(q);
      }
    }
}
