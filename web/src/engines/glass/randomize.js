/* glass: the Random button. */
import { NEON, BALLS } from './helpers.js';
import { E } from './engine.js';

/* ---------- randomize ---------- */
E.randomize = (card, rng) => {
  const R = (a, b, s = 1) => +(Math.round((a + (b - a) * rng()) / s) * s).toFixed(3),
    pick = (a) => a[Math.floor(rng() * a.length)];
  const d = card.def,
    p = { ...d };
  p.arcs = R(4, 6);
  p.vals = pick(['low', 'low', 'mid', 'high']);
  p.coins = R(5, 9);
  p.chip = R(3, 6, 0.5);
  p.hard = pick([1, 1, 1, 2]);
  p.ballR = R(12, 16);
  p.grav = R(900, 1200, 50);
  p.bounce = R(0.25, 0.5, 0.05);
  p.shot = R(760, 900, 10);
  p.burst = R(580, 780, 10);
  p.side = pick(['auto', 'left', 'right']);
  p.maxBalls = R(260, 450, 10);
  p.spin = d.spin > 0 ? R(0.15, 0.5, 0.05) : 0;
  p.sway = d.spin > 0 ? 0 : R(0.2, 0.45, 0.01);
  p.ball = pick(BALLS.map((o) => o[0]));
  p.neon = pick(NEON.map((o) => o[0]));
  p.trail = pick(['0', '0', '0', '10']);
  return p;
};
