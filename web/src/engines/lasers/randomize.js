/* lasers: the Random button. */

import { E } from './engine.js';

/* ---------- randomize: complete, varied, watchable params for a card ---------- */
E.randomize = (card, rng) => {
  const R = (a, b, s = 1) => Math.round((a + (b - a) * rng()) / s) * s,
    pick = (a) => a[Math.floor(rng() * a.length)];
  const d = card.def,
    mode = d.mode,
    p = { ...d };
  p.n = mode === 'teams' ? pick([4, 6]) : mode === 'paint' ? R(2, 5) : R(3, 6);
  p.fR = R(22, 40);
  p.speed = R(300, 750, 10);
  p.beamSpin = R(0.6, 2, 0.05);
  p.layout = pick(['fan', 'fan', 'even', 'random']);
  p.fan = R(2.5, 9, 0.5);
  p.pierce = rng() < 0.4;
  p.sweep = rng() < 0.7;
  p.palette =
    mode === 'teams' ? pick(['rainbow', 'ice', 'candy']) : pick(['rainbow', 'rainbow', 'candy', 'sunset', 'ice']);
  if (mode === 'paint') {
    p.stack = pick(['wall', 'time', 'pickup']);
    p.beams0 = R(1, 3);
    p.cap = R(8, 24);
    p.paintT = R(20, 40);
    p.every = p.stack === 'time' ? R(2, 4) : p.stack === 'wall' ? R(1, 2) : R(1, 3);
  } else {
    p.stack =
      card.id === 'lasersabsorb'
        ? 'kill'
        : card.id === 'lasersloot'
          ? 'pickup'
          : pick(['wall', 'wall', 'hit', 'time', 'pickup']);
    p.beams0 = p.stack === 'kill' ? R(2, 4) : R(1, 2);
    p.cap = R(12, 24);
    p.every = { wall: R(1, 2), hit: R(1, 3), time: R(2, 4), pickup: R(1, 3), kill: 1 }[p.stack];
    p.dps = Math.max(2, Math.round(d.dps * (p.pierce === d.pierce ? 1 : p.pierce ? 0.75 : 1.3) * R(0.7, 1.05, 0.05)));
    p.esc = R(0.7, 1.5, 0.1);
  }
  p.trail = pick(['0', '0', '10']);
  return p;
};
