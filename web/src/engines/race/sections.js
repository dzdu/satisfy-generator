/* Marble race track: the balls fall from a start ring at the top through a run of different sections to the finish
   at the bottom. Each section is one kind of obstacle course (bumpers, diamonds, teeth, sticks, a bowl, plinko,
   spinners, sliding gates), picked from the card's pool so the run keeps changing; every section has moving parts.
   An obstacle is a circle, a filled polygon or a thick bar, placed around its centre (x0, y0) and moved by `place()`:
   sway sideways (gates: their opening slides), bob up and down, rock or spin. `lvl` (1-10) is the obstacle density. */
import { TAU, clamp, rnd, rr } from '../../core/index.js';
import { traps } from './traps.js';

export const X0 = 30; // inner side walls
export const X1 = 1050;
export const MID = (X0 + X1) / 2;
export const SCREEN = 1920;
export const RING = { x: MID, y: 760, R: 300, th: 34 }; // the start ring the balls wait in
export const TRACK_TOP = 1300; // first section starts here

/** Ball radius for n balls: big when few. */
export const ballR = (n) => clamp(64 - n * 2.5, 36, 58);

const sign = () => (rnd() < 0.5 ? -1 : 1);
const sway = (ax, lo = 0.5, hi = 1.1) => ({ ax, w: rr(lo, hi) * sign(), ph: rnd() * TAU });

const circle = (x, y, r, m = {}) => ({ kind: 'c', x0: x, y0: y, r, ...m });
const bar = (x, y, len, a, w, m = {}) => ({ kind: 'b', x0: x, y0: y, len, a0: a, bw: w, ...m });
const poly = (x, y, pts, m = {}) => ({ kind: 'p', x0: x, y0: y, pts, ...m });

/* Each maker fills [top, top + h) and returns its obstacles; gap = the free space a ball needs to pass. */

function bumps(top, h, r, lvl) {
  const out = [];
  const R = rr(62, 88);
  const step = 2 * R + 2 * r + 80 - lvl * 6;
  for (let y = top + R, row = 0; y < top + h - R; y += step * 0.8, row++) {
    const m = sway(rr(30, 60));
    for (let x = X0 + (row % 2 ? step / 2 : step / 4); x < X1 - R / 2; x += step) out.push(circle(x, y, R, m));
  }
  return out;
}

function diamonds(top, h, r, lvl) {
  const out = [];
  const dw = 300 + lvl * 8;
  const dh = 260;
  const d = (cx, cy, w) =>
    poly(cx, cy, [
      [0, -dh / 2],
      [w / 2, 0],
      [0, dh / 2],
      [-w / 2, 0],
    ]);
  for (let y = top + dh / 2, row = 0; y < top + h - dh / 2; y += dh + 2 * r + 40, row++) {
    if (row % 2) {
      out.push({ ...d(X0, y, dw), ...sway(0) }, { ...d(X1, y, dw), ...sway(0) });
    } else out.push({ ...d(MID, y, dw * 0.85), ...sway(rr(40, 80), 0.4, 0.8), spin: rr(0.3, 0.7) * sign() });
  }
  return out;
}

function teeth(top, h, r, lvl) {
  const out = [];
  const tw = 300 + lvl * 10;
  const th = 220;
  for (let y = top + th / 2, i = 0; y < top + h - th / 2; y += th + 2 * r + 60 - lvl * 4, i++) {
    const left = i % 2 === 0;
    const x = left ? X0 : X1;
    const dir = left ? 1 : -1;
    out.push(
      poly(
        x,
        y,
        [
          [0, -th / 2],
          [dir * tw, 0],
          [0, th / 2],
        ],
        { ...sway(0) },
      ),
    );
    // a spinner in the open half
    out.push(bar(MID + dir * -90 + dir * 160, y, 240, rnd() * TAU, 16, { spin: rr(1.2, 2.2) * sign() }));
  }
  return out;
}

function sticks(top, h, r, lvl) {
  const out = [];
  const len = 230;
  const cols = 3;
  const dx = (X1 - X0) / cols;
  const dy = 2 * r + 230 - lvl * 6;
  for (let y = top + 90, row = 0; y < top + h - 90; y += dy, row++) {
    for (let c = 0; c < cols; c++) {
      const x = X0 + dx * (c + 0.5) + (row % 2 ? dx / 2 : 0);
      if (x > X1 - 40) continue;
      // next to a wall a stick slopes down towards the middle (else wall and stick make a pocket)
      const toMid = x < MID ? 0.7 : Math.PI - 0.7;
      const a = x < X0 + 260 || x > X1 - 260 ? toMid : (row + c) % 2 ? 0.7 : Math.PI - 0.7;
      out.push(bar(x, y, len, a, 18, { rock: rr(0.12, 0.25), w: rr(0.7, 1.3) * sign(), ph: rnd() * TAU }));
    }
  }
  return out;
}

function bowl(top, h, r) {
  const out = [];
  const hole = 2 * r + 80;
  const cy = top + h - 380;
  const R = (X1 - X0) / 2 - 10;
  // the bowl's two halves: thick bars along a half circle, the hole at the bottom
  const n = 9;
  for (const side of [-1, 1]) {
    for (let i = 0; i < n; i++) {
      const a0 = Math.PI / 2 + side * (Math.asin(hole / 2 / R) + (i / n) * (Math.PI / 2 - Math.asin(hole / 2 / R)));
      const a1 =
        Math.PI / 2 + side * (Math.asin(hole / 2 / R) + ((i + 1) / n) * (Math.PI / 2 - Math.asin(hole / 2 / R)));
      const [x1, y1, x2, y2] = [
        MID + Math.cos(a0) * R,
        cy - R + 60 + Math.sin(a0) * R,
        MID + Math.cos(a1) * R,
        cy - R + 60 + Math.sin(a1) * R,
      ];
      out.push(bar((x1 + x2) / 2, (y1 + y2) / 2, Math.hypot(x2 - x1, y2 - y1) + 30, Math.atan2(y2 - y1, x2 - x1), 34));
    }
  }
  // two bumpers to land on, and a turning cross above the hole
  out.push(circle(MID - 260, cy - 560, 50, sway(40)), circle(MID + 260, cy - 560, 50, sway(40)));
  const s = rr(1, 1.8) * sign();
  out.push(bar(MID, cy - 260, 300, 0, 16, { spin: s }), bar(MID, cy - 260, 300, Math.PI / 2, 16, { spin: s }));
  return out;
}

function plinko(top, h, r, lvl) {
  const out = [];
  const step = 2 * r + 100 - lvl * 3;
  const rows = Math.floor((h - 200) / (step * 0.85));
  for (let j = 0; j < rows; j++) {
    const y = top + 80 + j * step * 0.85;
    const m = sway(j % 2 ? 22 : 0, 0.8, 1.4);
    // no pegs next to the walls: a ball must fit between a peg and a deflector's tip, or it is a pocket
    const edge = 140 + 2 * r;
    for (let x = X0 + (j % 2 ? step : step / 2); x < X1 - 20; x += step)
      if (x > X0 + edge && x < X1 - edge) out.push(circle(x, y, 26, m));
    // side deflectors every other row
    if (j % 2 === 0) {
      out.push(bar(X0 + 50, y + step * 0.4, 130, 0.7, 16), bar(X1 - 50, y + step * 0.4, 130, Math.PI - 0.7, 16));
    }
  }
  // sliding red doors across the floor openings
  const fy = top + h - 70;
  for (const x of [X0 + 200, X1 - 200]) out.push(bar(x, fy, 2 * r + 60, 0, 22, { red: 1, ...sway(140, 0.5, 0.9) }));
  return out;
}

function spinners(top, h, r, lvl) {
  const out = [];
  const gap = 2 * r + 240 - lvl * 8;
  for (let y = top + 150, i = 0; y < top + h - 150; y += gap, i++) {
    const len = rr(300, 380);
    const xs = i % 2 ? [X0 + 230, X1 - 230] : [MID];
    for (const x of xs)
      out.push(bar(x, y, len, rnd() * TAU, 20, { spin: rr(1, 2) * sign(), ...sway(i % 2 ? 0 : 120) }));
  }
  return out;
}

function gates(top, h, r, lvl) {
  const out = [];
  const gap = 2 * r + 420 - lvl * 12;
  const open = 2 * r + 150;
  // walls across the track with an opening that slides from side to side
  for (let y = top + 100; y < top + h - 100; y += gap)
    out.push({ kind: 'g', x0: MID, y0: y, open, bw: 22, ...sway((X1 - X0 - open) / 2 - 20, 0.6, 1) });
  return out;
}

/** Which sections each card's track is built from (picked in a seeded order, never twice in a row). */
export const POOLS = {
  sky: ['bumps', 'diamonds', 'teeth', 'sticks', 'bowl', 'plinko', 'spinners', 'gates', 'traps'],
  plinko: ['plinko', 'bumps', 'sticks', 'teeth', 'gates', 'traps'],
  diamond: ['diamonds', 'bowl', 'bumps', 'sticks', 'spinners', 'traps'],
  spin: ['spinners', 'teeth', 'gates', 'bowl', 'plinko', 'traps'],
  lava: ['gates', 'diamonds', 'plinko', 'spinners', 'bumps', 'teeth', 'traps'],
};

export const MAKERS = { bumps, diamonds, teeth, sticks, bowl, plinko, spinners, gates, traps };
const HEIGHT = {
  bumps: 950,
  diamonds: 1000,
  teeth: 950,
  sticks: 950,
  bowl: 1300,
  plinko: 1100,
  spinners: 950,
  gates: 900,
  traps: 1000,
};
/** Seconds the leader takes through each kind at density 5 (measured), to size the track for the clip. */
const TIME = {
  bumps: 2.7,
  diamonds: 1.7,
  teeth: 2.9,
  sticks: 2.7,
  bowl: 3.6,
  plinko: 3.6,
  spinners: 2.3,
  gates: 3.3,
  traps: 2.1,
};

/** Builds the track from y = TRACK_TOP down: sections from `pool` in a seeded order, never the same kind twice in a
    row, until the leader would need about `secs` seconds. Returns { obs, sections: [{kind, top, h}], finish }. */
export function build(pool, secs, r, lvl, { death = false, turn = 1 } = {}) {
  let time = 0;
  const obs = [];
  const sections = [];
  let y = TRACK_TOP;
  let last = '';
  for (;;) {
    const choice = pool.filter((k) => k !== last);
    const kind = choice[Math.floor(rnd() * choice.length)];
    const dt = TIME[kind] * (1 + 0.04 * (lvl - 5)) + 0.4;
    // stop when this section would overshoot the time by more than half of it (always at least one section)
    if (sections.length && time + dt / 2 > secs) break;
    const h = HEIGHT[kind];
    obs.push(...MAKERS[kind](y, h, r, lvl, death));
    sections.push({ kind, top: y, h });
    y += h + 160;
    time += dt;
    last = kind;
  }
  // the rotation speed setting scales every turning and rocking part (0: nothing turns)
  for (const o of obs) {
    if (o.spin) o.spin *= turn;
    if (o.rock) o.w *= turn;
  }
  obs.sort((a, b) => a.y0 - b.y0);
  return { obs, sections, finish: y + 200 };
}

/** Index range [i0, i1) of the obstacles (sorted by y0) whose centre lies between lo and hi. */
export function span(obs, lo, hi) {
  let a = 0;
  let b = obs.length;
  while (a < b) {
    const m = (a + b) >> 1;
    if (obs[m].y0 < lo) a = m + 1;
    else b = m;
  }
  let i1 = a;
  while (i1 < obs.length && obs[i1].y0 <= hi) i1++;
  return [a, i1];
}

/** Moves obstacles i0..i1-1 to time t (a pure function of t, so replays are exact). Sets world geometry (x, y, and
    x1..y2 for bars, P for polygons) and the motion (vx, vy of the centre, av = angular speed) for contacts. */
export function place(obs, t, i0 = 0, i1 = obs.length) {
  for (let i = i0; i < i1; i++) {
    const o = obs[i];
    const ph = o.w ? t * o.w + (o.ph || 0) : 0;
    o.x = o.x0 + (o.ax ? Math.sin(ph) * o.ax : 0);
    o.y = o.y0;
    o.vx = o.ax ? Math.cos(ph) * o.ax * o.w : 0;
    o.vy = 0;
    let a = o.a0 || 0;
    o.av = 0;
    if (o.spin) {
      a += o.spin * t;
      o.av = o.spin;
    } else if (o.rock) {
      a += Math.sin(ph) * o.rock;
      o.av = Math.cos(ph) * o.rock * o.w;
    }
    o.a = a;
    if (o.kind === 'b') {
      const dx = (Math.cos(a) * o.len) / 2;
      const dy = (Math.sin(a) * o.len) / 2;
      [o.x1, o.y1, o.x2, o.y2] = [o.x - dx, o.y - dy, o.x + dx, o.y + dy];
    } else if (o.kind === 'p' || o.kind === 't') {
      const c = Math.cos(a);
      const s = Math.sin(a);
      if (o.kind === 'p') o.P = o.pts.map(([px, py]) => [o.x + px * c - py * s, o.y + px * s + py * c]);
      else {
        const P = (o.P ||= new Array(o.pts.length));
        for (let j = 0; j < o.pts.length; j += 2) {
          P[j] = o.x + o.pts[j] * c - o.pts[j + 1] * s;
          P[j + 1] = o.y + o.pts[j] * s + o.pts[j + 1] * c;
        }
      }
    }
  }
}
