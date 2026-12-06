/* Marble race traps: the silhouette pieces from web/assets/race (a bowl, a funnel, a water wheel, a bear trap …),
   each turning around its pivot (swinging ones swing). Their collision shape is the outline from traps-data.js, a
   ring of small points. With "Death traps" on, the deadly-looking ones (drawn red) join in and catch any ball that
   touches them, unless it is the last one still racing. */
import { TAU, rnd, rr } from '../../core/index.js';
import { POINT_R, SPRITE, TRAPS } from './traps-data.js';

const ALL = TRAPS.map((t) => ({ ...t, pts: t.pts.split(',').map(Number) }));
const SAFE = ALL.filter((t) => !t.death);
const DEADLY = ALL.filter((t) => t.death);

/** One trap of sprite t at (x, y), `size` px across. */
function trap(t, x, y, size) {
  const k = size / SPRITE;
  const pts = t.pts.map((v) => v * k);
  let br = 0;
  for (let i = 0; i < pts.length; i += 2) br = Math.max(br, Math.hypot(pts[i], pts[i + 1]));
  const turn = t.swing
    ? { rock: rr(0.5, 0.9), w: rr(1, 1.6) * (rnd() < 0.5 ? -1 : 1), ph: rnd() * TAU }
    : { spin: rr(0.5, 1.1) * (rnd() < 0.5 ? -1 : 1) };
  return { kind: 't', x0: x, y0: y, t, k, pts, br, pr: POINT_R * k + 2, a0: rnd() * TAU, ...turn };
}

/** A section of traps: rows of one or two, turning; deadly ones mixed in when `death` is on. */
export function traps(top, h, r, lvl, death) {
  const out = [];
  const size = 260 + lvl * 6;
  const gap = size + 2 * r + 150 - lvl * 6;
  for (let y = top + size / 2, row = 0; y < top + h - size / 2; y += gap, row++) {
    const xs = row % 2 ? [300 + rr(-30, 30), 780 + rr(-30, 30)] : [540 + rr(-60, 60)];
    for (const x of xs) {
      const pool = death && rnd() < 0.35 ? DEADLY : SAFE;
      out.push(trap(pool[Math.floor(rnd() * pool.length)], x, y, size));
    }
  }
  return out;
}

/** Ball b against trap o (placed: o.P holds the world points). Returns true on contact. */
export function trapHit(b, o, hit) {
  if (Math.abs(b.y - o.y) > o.br + b.r || Math.abs(b.x - o.x) > o.br + b.r) return false;
  const P = o.P;
  let touched = false;
  for (let i = 0; i < P.length; i += 2) {
    const dx = b.x - P[i];
    const dy = b.y - P[i + 1];
    if (dx * dx + dy * dy < (b.r + o.pr) ** 2 && hit(P[i], P[i + 1], o.pr)) touched = true;
  }
  return touched;
}
