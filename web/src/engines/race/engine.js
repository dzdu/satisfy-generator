/* Marble race physics: numbered balls rise from the start row at the bottom (gravity points up) through moving
   obstacles to the finish line at the top of a track longer than the screen; the camera follows the leader. Who wins
   is pure chance: only the seed decides. The leader's melody plays (the user's own sound for that ball if given,
   else a synth tune of its own); finished balls park on a podium above the line in finishing order. */
import { burst, clamp, collideAll, pal, pointHit, reflect, rnd, rr, segHit } from '../../core/index.js';
import { t as tr } from '../../i18n/i18n.js';
import { decor } from './bg.js';
import { FINISH, SCREEN, X0, X1, ballR, layout, place, trackLength } from './layout.js';

const RISE = 900; // px/s², upwards
const UP_MAX = 520; // px/s: rising faster than this is damped (a steady climb, like a marble rolling)
const MAX_V = 1400;
const E = 0.55; // bounciness
const STUCK_T = 2; // s without climbing STUCK_DY px means stuck (jiggling in a pocket counts too)
const STUCK_DY = 30;
const HIT_GAP = 0.09; // s between two hit sounds of the same ball
const BEAT = 0.2; // s per melody note
const DEFAULT_CLIP = 45; // s, when the clip runs until the scene ends

/** Each ball's own tune: 8 notes on the synth's scale, different for every ball. */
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
  // s until the winner arrives, so the finish (and most of the podium) is in the clip; gates and bumpers scatter the
  // field more, so they finish earlier
  S.target = clamp(clip * (p.v === 'gates' || p.v === 'bump' ? 0.55 : 0.65), 8, 80);
  S.start = FINISH + trackLength(p.v, S.target, p.obs);
  S.obs = layout(p.v, p.obs, S.start, r);
  place(S.obs, 0);
  S.places = []; // ball indices in finishing order
  S.endT = 0;
  S.beat = 0;
  S.step = 0;
  S.leader = 0;
  S.cam = S.start + 260 - SCREEN; // world y at the top of the screen
  S.winT = -1;
  S.decor = decor(p.theme, S.seed | 0, S.start + 1200);
  // the start order is shuffled, so nobody owns the lane closest to a gap
  const lanes = [...Array(n).keys()];
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [lanes[i], lanes[j]] = [lanes[j], lanes[i]];
  }
  const rowW = X1 - X0 - 2 * r - 20;
  const perRow = Math.max(1, Math.floor(rowW / (2 * r + 8)) + 1);
  for (let k = 0; k < n; k++) {
    const slot = lanes[k];
    const row = Math.floor(slot / perRow);
    const inRow = Math.min(perRow, n - row * perRow);
    const x = X0 + r + 10 + ((slot % perRow) + 0.5) * (rowW / inRow);
    S.balls.push({
      k,
      x: x + rr(-6, 6),
      y: S.start + row * (2 * r + 10) + rr(-10, 10),
      r,
      c: pal('rainbow', n > 1 ? k / n : 0),
      vx: rr(-60, 60),
      vy: -rr(40, 160),
      ang: 0,
      best: Infinity,
      since: 0,
      hitT: -1,
      tr: [],
    });
  }
}

function hit(S, b, note, vol) {
  if (S.t - b.hitT < HIT_GAP) return;
  b.hitT = S.t;
  S.sfx(note, vol);
}

/** After a contact with a moving obstacle the ball also gets part of the obstacle's own velocity. */
function carry(b, o, k = 0.8) {
  b.vx += (o.vx || 0) * k;
  b.vy += (o.vy || 0) * k;
}

function bumper(S, b, o) {
  const dx = b.x - o.x;
  const dy = b.y - o.y;
  if (Math.hypot(dx, dy) >= o.r + b.r || !pointHit(b, o.x, o.y, o.r, 1)) return;
  const d = Math.hypot(dx, dy) || 1;
  b.vx += (dx / d) * 420;
  b.vy += (dy / d) * 420;
  carry(b, o);
  o.flash = 1;
  hit(S, b, 9 + (b.k % 5), 0.08);
}

function obstacles(S, b) {
  for (const o of S.obs) {
    if (o.kind === 'peg') {
      if (Math.abs(b.y - o.y) < b.r + o.r && pointHit(b, o.x, o.y, o.r, E)) {
        carry(b, o);
        hit(S, b, 4 + Math.floor((o.x / 1080) * 8), 0.05);
      }
    } else if (o.kind === 'bump') bumper(S, b, o);
    else if (o.kind === 'gate') {
      if (Math.abs(b.y - o.y) > b.r + 2) continue;
      const h1 = segHit(b, X0, o.y, o.gx - o.gap / 2, o.y, 0.3);
      const h2 = segHit(b, o.gx + o.gap / 2, o.y, X1, o.y, 0.3);
      if (h1 || h2) hit(S, b, 1 + (b.k % 8), 0.04);
    } else {
      if (Math.abs(b.y - (o.y1 + o.y2) / 2) > b.r + Math.abs(o.y1 - o.y2) / 2 + 10) continue;
      if (segHit(b, o.x1, o.y1, o.x2, o.y2, o.kind === 'ramp' ? 0.25 : E)) {
        if (o.kind === 'spin') {
          // the bar's spin at the contact point carries the ball along
          b.vx += -o.spin * (b.y - o.y) * 0.6;
          b.vy += o.spin * (b.x - o.x) * 0.6;
        }
        carry(b, o, 0.6);
        hit(S, b, 6 + (b.k % 7), 0.05);
      }
    }
  }
}

function walls(b, bottom) {
  if (b.x - b.r < X0) {
    b.x = X0 + b.r;
    reflect(b, 1, 0, E);
  } else if (b.x + b.r > X1) {
    b.x = X1 - b.r;
    reflect(b, -1, 0, E);
  }
  if (b.y + b.r > bottom) {
    b.y = bottom - b.r;
    reflect(b, 0, -1, E);
  }
}

/** Where finished ball number `at` (0-based) sits above the finish line. */
export function podium(S, at) {
  const n = S.balls.length;
  const r = Math.min(S.balls[0].r, 46);
  const per = Math.min(n, Math.floor((X1 - X0) / (r * 2 + 14)));
  const row = Math.floor(at / per);
  const col = at % per;
  const w = per * (r * 2 + 14);
  return [(X0 + X1) / 2 - w / 2 + r + 7 + col * (r * 2 + 14), FINISH - 90 - row * (r * 2 + 40), r];
}

function finish(S, b) {
  b.done = true;
  b.place = S.places.length;
  S.places.push(b.k);
  if (b.place === 0) {
    S.winT = S.t;
    for (let i = 0; i < 6; i++)
      burst(S, rr(X0 + 80, X1 - 80), FINISH - rr(0, 200), 40, pal('rainbow', rnd()), 900, 14, 1.6);
  }
  [b.x, b.y, b.pr] = podium(S, b.place);
  b.vx = b.vy = 0;
  S.sfx(b.place === 0 ? 15 : 10, b.place === 0 ? 0.2 : 0.1);
}

function camera(S, h) {
  const live = S.balls.filter((b) => !b.done);
  let lead = live[0];
  for (const b of live) if (b.y < lead.y) lead = b;
  S.leader = S.places.length ? S.places[0] : lead ? lead.k : S.leader;
  // the leader sits 40% down the screen; once someone has won, the camera settles on the finish
  const want = S.places.length ? FINISH - 700 : lead ? lead.y - SCREEN * 0.4 : S.cam;
  const goal = clamp(want, FINISH - 700, S.start + 260 - SCREEN);
  S.cam += (goal - S.cam) * Math.min(1, h * 2.5);
}

function melody(S, h) {
  S.beat += h;
  if (S.beat < BEAT) return;
  S.beat -= BEAT;
  const tune = TUNES[S.leader % TUNES.length];
  S.step++;
  // `who` = the leader: the app plays that ball's own sound instead, if the user gave it one
  S.sfx(tune[S.step % tune.length], 0.06, S.leader);
}

export function step(S, p, h) {
  place(S.obs, S.t);
  const live = S.balls.filter((b) => !b.done);
  const bottom = S.start + 260;
  // once someone has won, the rest hurry up so the podium fills before the clip ends
  const hurry = S.places.length ? 2.2 : 1;
  for (const b of live) {
    b.vy -= RISE * hurry * h;
    if (b.vy < -UP_MAX * hurry) b.vy += (-UP_MAX * hurry - b.vy) * Math.min(1, h * 6);
    const v = Math.hypot(b.vx, b.vy);
    if (v > MAX_V) {
      b.vx *= MAX_V / v;
      b.vy *= MAX_V / v;
    }
    b.x += b.vx * h;
    b.y += b.vy * h;
    b.ang += (b.vx / b.r) * h;
    obstacles(S, b);
    walls(b, bottom);
    // stuck: a nudge down and sideways frees it (away from a wall it is wedged against, else a seeded side)
    if (b.y < b.best - STUCK_DY) {
      b.best = b.y;
      b.since = 0;
    } else b.since += h;
    if (b.since > STUCK_T) {
      b.since = 0;
      const wall = b.x - X0 < b.r * 2.5 ? 1 : X1 - b.x < b.r * 2.5 ? -1 : 0;
      b.vx += (wall || (rnd() < 0.5 ? -1 : 1)) * rr(250, 400);
      b.vy += rr(200, 350);
    }
    if (b.y - b.r <= FINISH) finish(S, b);
  }
  collideAll(live, E);
  for (const o of S.obs) if (o.flash) o.flash = Math.max(0, o.flash - h * 4);
  camera(S, h);
  melody(S, h);
  if (S.places.length === S.balls.length || S.t > S.target * 1.6 + 10) S.endT += h;
}

export const done = (S) => S.endT > 2.5;

export function count(S) {
  if (!S.places.length) return tr('Who will win?');
  return tr('Winner: ball {n}', { n: S.places[0] + 1 });
}
