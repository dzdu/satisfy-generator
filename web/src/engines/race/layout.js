/* Marble race: the track and its obstacles. The track is taller than the screen: balls rise from the start at the
   bottom to the finish line at the top (world y = FINISH) while the camera follows the leader. Its length grows with
   the clip length the user picked, so the race fills the recording. `per` is obstacles per screen height; the
   slider sets a density level 1-10 that maps into each variant's own range.
   Nothing stands still: pegs sway, spinners turn, ramps rock, bumpers glide, gate openings slide. */
import { TAU, clamp, rnd, rr } from '../../core/index.js';

export const X0 = 30; // inner side walls
export const X1 = 1050;
export const FINISH = 420; // world y of the finish line (the podium sits above it)
export const SCREEN = 1920;
const MARGIN = 360; // free space after the start and before the finish

/** Average climb speed of the leader per variant, px/s (measured), to size the track for a target time. */
const SPEED = { pegs: 410, spin: 500, zigzag: 270, bump: 380, gates: 215 };

/** How much slower (per level above 5) or faster (below) the climb gets with obstacle density, measured. */
const SLOW = { pegs: 0.06, spin: 0.03, zigzag: 0.05, bump: 0.05, gates: 0.04 };

/** Obstacles per screen height per variant at density level 1 and 10 (the slider is a level, 1-10). */
export const DENSITY = { pegs: [8, 24], spin: [2, 6], zigzag: [2, 4], bump: [3, 8], gates: [2, 4] };

/** Obstacles per screen for variant v at density level lvl (1-10). */
export function perScreen(v, lvl) {
  const [lo, hi] = DENSITY[v] || DENSITY.pegs;
  return lo + ((hi - lo) * (clamp(lvl, 1, 10) - 1)) / 9;
}

/** Track length in px for variant v at density level lvl so the winner arrives after about `secs` seconds. */
export function trackLength(v, secs, lvl = 5) {
  const speed = (SPEED[v] || 400) * (1 - (SLOW[v] ?? 0.05) * (lvl - 5));
  return Math.round(clamp(speed * secs, SCREEN * 1.3, 40000));
}

/** Ball radius for n balls: big when few. */
export const ballR = (n) => clamp(92 - n * 4, 46, 80);

const sway = (amp, lo = 0.4, hi = 1.1) => ({ ax: amp, w: rr(lo, hi) * (rnd() < 0.5 ? -1 : 1), ph: rnd() * TAU });

/** Peg board: staggered rows of round pegs; every row sways sideways in its own rhythm. */
function pegs(per, top, bot, r) {
  const perRow = clamp(Math.floor((X1 - X0) / (2 * r + 90)), 3, 8);
  const rowGap = Math.max(2 * r + 70, (SCREEN * perRow) / per);
  const out = [];
  for (let y = bot, row = 0; y > top; y -= rowGap, row++) {
    const k = row % 2 ? perRow - 1 : perRow;
    const m = sway(rr(25, 55));
    for (let i = 0; i < k; i++) {
      const x = X0 + ((i + (row % 2 ? 1 : 0.5)) * (X1 - X0)) / perRow;
      out.push({ kind: 'peg', x0: x, y0: y + rr(-10, 10), r: 22, ...m });
    }
  }
  return out;
}

/** Spinners: rotating bars that also drift sideways. */
function spinners(per, top, bot, r) {
  const len = clamp(2.8 * r + 120, 260, 360);
  const gap = Math.max(len + 60, SCREEN / per);
  const out = [];
  for (let y = bot, i = 0; y > top; y -= gap, i++) {
    const x = (i % 2 ? X1 - len / 2 - 60 : X0 + len / 2 + 60) + rr(-40, 40);
    out.push({
      kind: 'spin',
      x0: x,
      y0: y,
      len,
      spin: rr(1.1, 2.1) * (rnd() < 0.5 ? -1 : 1),
      a0: rnd() * TAU,
      ...sway(50),
    });
  }
  return out;
}

/** Zigzag: slanted ramps from alternating walls that rock around their wall end; balls slide along their undersides
    to the higher open end. */
function ramps(per, top, bot, r) {
  const gap = Math.max(2 * r + 210, SCREEN / per);
  const span = (X1 - X0) * 0.64;
  const out = [];
  for (let y = bot, i = 0; y > top; y -= gap, i++) {
    const left = i % 2 === 0;
    out.push({
      kind: 'ramp',
      x0: left ? X0 : X1,
      y0: y,
      len: span,
      dir: left ? 1 : -1,
      tilt: rr(0.1, 0.16), // rad, the open end is higher
      rock: rr(0.06, 0.12),
      ...sway(0, 0.5, 1.2),
    });
  }
  return out;
}

/** Bumpers: big round kickers gliding on small ellipses. */
function bumpers(per, top, bot, r) {
  const R = clamp(r * 1.2 + 20, 60, 96);
  const count = Math.max(1, Math.round(((bot - top) / SCREEN) * per));
  const out = [];
  for (let tries = 0; out.length < count && tries < count * 60; tries++) {
    const x = rr(X0 + R + 2 * r + 60, X1 - R - 2 * r - 60);
    const y = rr(top, bot);
    if (out.some((o) => Math.hypot(o.x0 - x, o.y0 - y) < o.r + R + 2 * r + 140)) continue;
    out.push({ kind: 'bump', x0: x, y0: y, r: R, flash: 0, ay: rr(10, 40), ...sway(rr(40, 70), 0.5, 1) });
  }
  return out;
}

/** Gates: walls across the track with an opening that slides from side to side. */
function gates(per, top, bot, r) {
  const gap = Math.max(2 * r + 220, SCREEN / per);
  const out = [];
  for (let y = bot; y > top; y -= gap)
    out.push({ kind: 'gate', x0: 0, y0: y, gap: 2 * r + 130, ...sway(rr(0.5, 0.9), 0.3, 0.7) });
  return out;
}

const MAKE = { pegs, spin: spinners, zigzag: ramps, bump: bumpers, gates };

/** Obstacles of variant v at density level lvl between the finish and the start row at `start`. */
export function layout(v, lvl, start, r) {
  return (MAKE[v] || pegs)(perScreen(v, lvl), FINISH + MARGIN, start - MARGIN, r);
}

/** Moves every obstacle to time t (positions are a pure function of t, so replays are exact) and stores its
    velocity in vx, vy for the contact response. */
export function place(obs, t) {
  for (const o of obs) {
    const s = Math.sin(t * o.w + o.ph);
    const c = Math.cos(t * o.w + o.ph);
    if (o.kind === 'gate') {
      o.gx = (X0 + X1) / 2 + s * o.ax * ((X1 - X0) / 2 - o.gap / 2 - 10);
      o.y = o.y0;
      continue;
    }
    if (o.kind === 'ramp') {
      const a = -(o.tilt + Math.sin(t * o.w + o.ph) * o.rock); // negative: the free end points up
      o.x1 = o.x0;
      o.y1 = o.y0 + o.len * Math.sin(o.tilt);
      o.x2 = o.x0 + o.dir * Math.cos(a) * o.len;
      o.y2 = o.y1 + Math.sin(a) * o.len;
      o.vx = 0;
      o.vy = -c * o.w * o.rock * o.len * 0.5; // the middle of the ramp moves about this fast
      continue;
    }
    o.x = o.x0 + s * o.ax;
    o.y = o.y0 + (o.ay ? Math.sin(t * o.w * 1.3 + o.ph) * o.ay : 0);
    o.vx = c * o.ax * o.w;
    o.vy = o.ay ? Math.cos(t * o.w * 1.3 + o.ph) * o.ay * o.w * 1.3 : 0;
    if (o.kind === 'spin') {
      const a = o.a0 + o.spin * t;
      const dx = (Math.cos(a) * o.len) / 2;
      const dy = (Math.sin(a) * o.len) / 2;
      [o.x1, o.y1, o.x2, o.y2] = [o.x - dx, o.y - dy, o.x + dx, o.y + dy];
    }
  }
}
