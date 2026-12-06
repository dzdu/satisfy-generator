/* Marble race physics: the balls wait in a ring at the top during a 3-2-1 countdown, then the ring opens and they
   fall through a run of different, moving sections to the finish line at the bottom; the camera follows the leader.
   Who wins is pure chance (the seed). Only the leader's sound plays: the user's own sound for that ball if given,
   else a short tune of its own; finished balls park in finishing order below the line. */
import { TAU, arcHit, burst, clamp, collideAll, media, pal, pointHit, reflect, rnd, rr } from '../../core/index.js';
import { t as tr } from '../../i18n/i18n.js';
import { decor } from './bg.js';
import { trapHit } from './traps.js';
import { POOLS, RING, SCREEN, TRACK_TOP, X0, X1, ballR, build, place, span } from './sections.js';

export const COUNTDOWN = 3; // s in the ring before it opens
const G = 1500; // px/s², down
const FALL_MAX = 620; // px/s: falling faster than this is damped, so the run stays watchable
const MAX_V = 1500;
const E = 0.5; // bounciness
const STUCK_T = 2.5; // s without falling STUCK_DY px means stuck (or crawling)
const STUCK_DY = 260;
const BEAT = 0.2; // s per note of the leader's tune
export const DEFAULT_SPIN = 4; // the rotation speed setting the obstacles' turning speeds are tuned for
const DEFAULT_CLIP = 45; // s, when the clip runs until the scene ends
const RING_EXIT = 0.8; // s from the start signal until the leader is out of the ring (measured)
const GAP = { c: Math.PI / 2, h: 0.5 }; // the ring's opening, at the bottom
export const SLOPE = 0.15; // gate halves fall this much per px towards the opening

/** Each ball's own tune: 8 notes on the synth's scale. */
const TUNES = [
  [0, 2, 4, 7, 4, 2, 0, 7],
  [7, 9, 12, 9, 7, 4, 7, 12],
  [4, 4, 7, 9, 7, 4, 2, 0],
  [12, 11, 9, 7, 9, 11, 12, 14],
  [0, 4, 7, 12, 7, 4, 0, 4],
  [9, 7, 4, 7, 9, 12, 9, 7],
  [2, 4, 2, 0, 2, 7, 4, 2],
  [14, 12, 9, 12, 14, 9, 7, 9],
  [5, 7, 9, 7, 5, 4, 2, 4],
  [7, 4, 0, 4, 7, 9, 12, 9],
  [11, 12, 14, 12, 11, 9, 7, 9],
  [0, 7, 0, 9, 0, 12, 0, 9],
];

export function init(S, p) {
  const n = p.n;
  const r = ballR(n);
  const clip = +p.clip || DEFAULT_CLIP;
  // s from the start signal until the winner arrives, so the finish and most of the podium are in the clip
  S.target = clamp(clip * 0.72 - COUNTDOWN, 6, 90);
  const lvl = clamp(+p.obs || 5, 1, 10);
  const t = build(POOLS[p.v] || POOLS.sky, S.target - RING_EXIT, r, lvl, {
    death: !!p.death,
    turn: (p.spin ?? DEFAULT_SPIN) / DEFAULT_SPIN,
  });
  S.obs = t.obs;
  S.sections = t.sections;
  S.finish = t.finish;
  place(S.obs, 0);
  S.win = [0, 0];
  S.places = [];
  S.out = []; // balls caught by death traps, in order
  S.endT = 0;
  S.beat = 0;
  S.step = 0;
  S.leader = 0;
  S.cam = 0; // world y at the top of the screen
  S.winT = -1;
  S.decor = decor(p.theme, S.seed | 0, S.finish + 1200);
  for (let k = 0; k < n; k++) {
    // scattered inside the ring, all moving
    const a = rnd() * TAU;
    const d = rr(0, RING.R - RING.th - r * 1.5);
    S.balls.push({
      k,
      x: RING.x + Math.cos(a) * d,
      y: RING.y + Math.sin(a) * d,
      r,
      c: pal('rainbow', n > 1 ? k / n : 0),
      vx: rr(-500, 500),
      vy: rr(-500, 300),
      ang: 0,
      best: -Infinity,
      since: 0,
      tr: [],
    });
  }
}

/** Closest point of segment (x1, y1)-(x2, y2) to (px, py). */
function closest(x1, y1, x2, y2, px, py) {
  const ex = x2 - x1;
  const ey = y2 - y1;
  const t = clamp(((px - x1) * ex + (py - y1) * ey) / (ex * ex + ey * ey || 1), 0, 1);
  return [x1 + ex * t, y1 + ey * t];
}

/** Friction with a moving obstacle: the ball's velocity is pulled towards the surface's (vx, vy) at the contact. */
function carry(b, vx, vy) {
  if (!vx && !vy) return; // still surfaces: the ball slides freely
  b.vx += (vx - b.vx) * 0.06;
  if (vy > 0 && b.vy < vy) b.vy = vy; // a surface moving down takes the ball along (moving up it only blocks)
}

/** Ball b against a thick segment; on contact it also picks up the obstacle's motion at the contact point. */
function seg(b, o, x1, y1, x2, y2, w) {
  const [cx, cy] = closest(x1, y1, x2, y2, b.x, b.y);
  if (Math.abs(b.x - cx) > b.r + w || Math.abs(b.y - cy) > b.r + w) return;
  if (!pointHit(b, cx, cy, w / 2, E)) return;
  carry(b, (o.vx || 0) - (o.av || 0) * (cy - o.y), (o.vy || 0) + (o.av || 0) * (cx - o.x));
}

function hitObstacle(S, b, o) {
  if (o.kind === 'c') {
    if (Math.abs(b.y - o.y) < b.r + o.r && pointHit(b, o.x, o.y, o.r, E)) carry(b, o.vx || 0, 0);
  } else if (o.kind === 'b') {
    if (Math.abs(b.y - o.y) < b.r + o.len / 2 + o.bw) seg(b, o, o.x1, o.y1, o.x2, o.y2, o.bw);
  } else if (o.kind === 'g') {
    if (Math.abs(b.y - o.y) > b.r + o.bw + 140) return;
    // both halves slope down towards the opening, so a ball rolls to it
    const l = o.x - o.open / 2;
    const r = o.x + o.open / 2;
    seg(b, o, X0, o.y - (l - X0) * SLOPE, l, o.y, o.bw);
    seg(b, o, r, o.y, X1, o.y - (X1 - r) * SLOPE, o.bw);
  } else if (o.kind === 't') {
    const touched = trapHit(b, o, (px, py, pr) => {
      if (!pointHit(b, px, py, pr, E)) return false;
      carry(b, (o.vx || 0) - (o.av || 0) * (py - o.y), (o.av || 0) * (px - o.x));
      return true;
    });
    if (touched && o.t.death) capture(S, b, o);
  } else if (o.kind === 'p') {
    if (Math.abs(b.y - o.y) > b.r + 200) return;
    const P = o.P;
    for (let i = 0; i < P.length; i++) {
      const [x1, y1] = P[i];
      const [x2, y2] = P[(i + 1) % P.length];
      seg(b, o, x1, y1, x2, y2, 0);
    }
  }
}

/** A death trap catches ball b (it stays stuck to the trap, out of the race), unless b is the last one racing. */
function capture(S, b, o) {
  if (S.balls.filter((x) => !x.done).length <= 1) return;
  b.done = true;
  b.out = true;
  b.trap = o;
  const dx = b.x - o.x;
  const dy = b.y - o.y;
  const c = Math.cos(-o.a);
  const s = Math.sin(-o.a);
  [b.lx, b.ly] = [dx * c - dy * s, dx * s + dy * c];
  b.vx = b.vy = 0;
  b.tr = [];
  S.out.push(b.k);
}

/** Caught balls ride along with their trap. */
function ride(b) {
  const o = b.trap;
  const c = Math.cos(o.a);
  const s = Math.sin(o.a);
  b.x = o.x + b.lx * c - b.ly * s;
  b.y = o.y + b.lx * s + b.ly * c;
}

function walls(b) {
  if (b.x - b.r < X0) {
    b.x = X0 + b.r;
    reflect(b, 1, 0, E);
  } else if (b.x + b.r > X1) {
    b.x = X1 - b.r;
    reflect(b, -1, 0, E);
  }
}

/** Where finished ball number `at` (0-based) parks below the finish line. */
export function podium(S, at) {
  const r = Math.min(S.balls[0].r, 44);
  const per = Math.floor((X1 - X0) / (r * 2 + 14));
  const row = Math.floor(at / per);
  const col = at % per;
  return [X0 + r + 14 + col * (r * 2 + 14), S.finish + 120 + row * (r * 2 + 40), r];
}

function finish(S, b) {
  b.done = true;
  b.place = S.places.length;
  S.places.push(b.k);
  if (b.place === 0) {
    S.winT = S.t;
    for (let i = 0; i < 6; i++)
      burst(S, rr(X0 + 80, X1 - 80), S.finish + rr(-100, 100), 40, pal('rainbow', rnd()), 900, 14, 1.6);
  }
  [b.x, b.y, b.pr] = podium(S, b.place);
  b.vx = b.vy = 0;
  b.tr = [];
}

function camera(S, h) {
  let lead = null;
  for (const b of S.balls) if (!b.done && (!lead || b.y > lead.y)) lead = b;
  S.leader = S.places.length ? S.places[0] : lead ? lead.k : S.leader;
  // the leader sits 40% down the screen, so the way ahead is in view; once someone has won, the finish
  const bottom = S.finish + 700 - SCREEN;
  const want = S.places.length || !lead ? bottom : S.t < COUNTDOWN ? 0 : lead.y - SCREEN * 0.4;
  S.cam += (clamp(want, 0, bottom) - S.cam) * Math.min(1, h * 3);
}

function melody(S, h) {
  if (S.t < COUNTDOWN) return;
  S.beat += h;
  if (S.beat < BEAT) return;
  S.beat -= BEAT;
  const tune = TUNES[S.leader % TUNES.length];
  S.step++;
  // `who` = the leader: the app plays that ball's own sound instead (and nothing else) if the user gave it one
  S.sfx(tune[S.step % tune.length], 0.07, S.leader);
}

/** A ball that has not got STUCK_DY px further down in STUCK_T s (resting on something, circling in a pocket,
    thrown back up again and again) gets a kick sideways and up; after the second kick in a row it drops through the
    obstacles for a moment. */
function unstick(b, h) {
  if (b.y > b.best + STUCK_DY) {
    b.best = b.y;
    b.since = 0;
    b.kicks = 0;
    return;
  }
  b.since += h;
  if (b.since <= STUCK_T) return;
  b.since = 0;
  b.best = b.y;
  b.kicks = (b.kicks || 0) + 1;
  if (b.kicks >= 3) {
    b.ghost = 0.45;
    b.kicks = 0;
    return;
  }
  const wall = b.x - X0 < b.r * 2.5 ? 1 : X1 - b.x < b.r * 2.5 ? -1 : 0;
  b.vx += (wall || (rnd() < 0.5 ? -1 : 1)) * rr(300, 450);
  b.vy -= rr(150, 250);
}

/** Moves the obstacles near the balls and in view; the rest wait (their motion is a function of time). */
function activate(S, live) {
  let lo = S.cam;
  let hi = S.cam + SCREEN;
  for (const b of live) {
    if (b.y < lo) lo = b.y;
    if (b.y > hi) hi = b.y;
  }
  S.win = span(S.obs, lo - 700, hi + 700);
  place(S.obs, S.t, S.win[0], S.win[1]);
}

export function step(S, p, h) {
  const open = S.t >= COUNTDOWN;
  const live = S.balls.filter((b) => !b.done);
  activate(S, live);
  const [i0, i1] = S.win;
  const fall = S.places.length ? FALL_MAX * 1.6 : FALL_MAX; // once someone has won, the rest hurry up
  for (const b of live) {
    // in the ring the balls bounce around weightless, then they fall
    if (open) b.vy += G * h;
    if (b.vy > fall) b.vy += (fall - b.vy) * Math.min(1, h * 5);
    const v = Math.hypot(b.vx, b.vy);
    if (v > MAX_V) {
      b.vx *= MAX_V / v;
      b.vy *= MAX_V / v;
    }
    b.x += b.vx * h;
    b.y += b.vy * h;
    b.ang += (b.vx / b.r) * h;
    if (b.y < TRACK_TOP) arcHit(b, RING.x, RING.y, RING.R, RING.th, 0, open ? [GAP] : [], open ? E : 1);
    if (b.ghost > 0) b.ghost -= h;
    else for (let i = i0; i < i1 && !b.done; i++) if (Math.abs(S.obs[i].y - b.y) < 450) hitObstacle(S, b, S.obs[i]);
    if (b.done) continue;
    walls(b);
    if (open) unstick(b, h);
    b.tr.push(b.x, b.y);
    if (b.tr.length > 24) b.tr.splice(0, 2);
    if (b.y + b.r >= S.finish) finish(S, b);
  }
  collideAll(live, E);
  camera(S, h);
  melody(S, h);
  for (const b of S.balls) if (b.out) ride(b);
  if (S.places.length + S.out.length === S.balls.length || S.t > COUNTDOWN + S.target * 1.7 + 10) S.endT += h;
}

export const done = (S) => S.endT > 2.5;

/** The name shown for ball k: the user's own, else its number. */
export const nameOf = (k) => media.name?.[k] || String(k + 1);

export function count(S) {
  if (!S.places.length) return tr('Who will win?');
  return tr('Winner: {name}', { name: nameOf(S.places[0]) });
}
