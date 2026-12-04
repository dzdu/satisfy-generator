/* Simulation runner: a fixed 240 Hz physics step driven by real (or recorded) time. */
import { clamp } from './math.js';
import { stepParts } from './particles.js';
import { ENG, cardById } from './registry.js';
import { mulberry, useRng } from './rng.js';
import { sfx } from './sfx.js';

export const HSTEP = 1 / 240;
const MAX_STEPS = 40; // per advance(): beyond this the sim slows down instead of freezing the tab
const MAX_T = 150; // a run longer than this counts as done

/** Creates a simulation of card `id` with params p and seed; mute disables sound (thumbnails, tests). */
export function makeSim(id, p, seed, mute) {
  const eng = ENG[cardById(id).eng];
  const rng = mulberry(seed);
  const S = { id, eng, p, seed, rng, balls: [], parts: [], t: 0, doneT: 0, acc: 0, sfx: mute ? () => {} : sfx };
  const prev = useRng(rng);
  eng.init(S, p);
  useRng(prev);
  return S;
}

/** Advances S by dt seconds of simulated time. */
export function advance(S, dt) {
  const prev = useRng(S.rng);
  S.acc += dt;
  let n = 0;
  const ip = S.eng.interp;
  while (S.acc >= HSTEP && n < MAX_STEPS) {
    if (ip) for (const b of S.balls) ((b.px = b.x), (b.py = b.y));
    S.eng.step(S, S.p, HSTEP);
    S.acc -= HSTEP;
    S.t += HSTEP;
    n++;
  }
  if (n >= MAX_STEPS) S.acc = 0;
  stepParts(S, dt);
  updateTrails(S);
  if (S.eng.done(S, S.p) || S.t > MAX_T) S.doneT += dt;
  useRng(prev);
}

function updateTrails(S) {
  const tl = +S.p.trail || 0;
  for (const b of S.balls) {
    if (!tl) {
      b.tr.length = 0;
      continue;
    }
    b.tr.push([b.x, b.y]);
    if (b.tr.length > tl) b.tr.shift();
  }
}

/** Interpolation factor between the last two physics steps, for smooth drawing. */
export const stepAlpha = (S) => clamp(S.acc / HSTEP, 0, 1);
