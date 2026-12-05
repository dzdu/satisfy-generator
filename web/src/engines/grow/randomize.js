/* grow: the Random button. */

import { E } from './engine.js';

/* ---------- randomize: complete, varied, watchable params for a card ---------- */
E.randomize = (card, rng) => {
  const R = (a, b, s = 1) => Math.round((a + (b - a) * rng()) / s) * s,
    pick = (a) => a[Math.floor(rng() * a.length)];
  const p = { ...card.def };
  p.shape = card.id === 'growheart' ? 'heart' : pick(['circle', 'circle', 'square', 'hex', 'heart']);
  p.spawn = card.id === 'growheart' ? 'stream' : pick(['all', 'all', 'stream']);
  p.n = pick([R(12, 40), R(40, 110), R(60, 160), R(120, 260)]);
  p.sizes = card.id === 'growpulse' ? 'group' : pick(['equal', 'random', 'random', 'group']);
  p.curve = card.id === 'growpulse' ? 'pulse' : pick(['linear', 'linear', 'accel', 'pulse']);
  p.time = R(10, 22);
  p.fill = R(p.sizes === 'equal' ? 0.72 : 0.76, p.sizes === 'equal' ? 0.8 : 0.84, 0.01);
  p.speed = R(120, 420, 10);
  p.jamT = R(1.2, 2.6, 0.1);
  p.collapse =
    card.id === 'growglass'
      ? 'shatter'
      : card.id === 'growpulse'
        ? 'fall'
        : pick(['implode', 'implode', 'shatter', 'pop', 'fall']);
  p.palette = pick(['rainbow', 'rainbow', 'candy', 'sunset', 'ice', 'lime']);
  p.color = p.sizes === 'group' ? 'rand' : pick(['rand', 'size']);
  p.ring = rng() < 0.75;
  p.trail = pick(['0', '10', '10', '36']);
  return p;
};
