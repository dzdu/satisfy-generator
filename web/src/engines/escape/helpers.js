/* escape: shared constants and geometry helpers. */
import { D, TAU, wrap } from '../../core/index.js';

export const MARGIN = 7 * D; // extra angular clearance between gaps of neighbouring rings
export const MAX_PARTS = 2600,
  MAX_SHARDS = 260;
export const ANIM = { fade: 0.5, flash: 0.32 };
/* Angular distance between the gap sets of two rings (in their own frames, rotation offsets equal). */
export function gapSep(a, b) {
  let m = Math.PI;
  for (const g of a.gaps) for (const q of b.gaps) m = Math.min(m, Math.abs(wrap(g.c - q.c)));
  return m;
}
export const needSep = (a, b) =>
  a.gaps.length && b.gaps.length ? a.gaps[0].h + b.gaps[0].h + Math.max(a.beta, b.beta) + MARGIN : 0;
/* Smallest gap half-angle through which the ball (plus round gap edges) clearly fits. */
export const hminOf = (bl, ht, R) => Math.asin(Math.min(0.95, (bl * 1.25 + ht + 3) / R));
export function setGaps(r, k, h, off) {
  r.gaps = [];
  for (let j = 0; j < k; j++) r.gaps.push({ c: wrap(off + (j * TAU) / k), h });
  r.off = off;
}
