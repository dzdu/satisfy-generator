/* traps: the Random button. */
import { palOpts } from '../../core/index.js';

export default {
  randomize(card, rng) {
    const pick = (a) => a[Math.floor(rng() * a.length)],
      R = (a, b) => a + (b - a) * rng(),
      I = (a, b) => Math.floor(R(a, b + 1));
    const r10 = (v) => Math.round(v / 10) * 10;
    const shape = rng() < 0.35 ? card.def.shape : pick(['c', 'c', 'half', 'double', 'bars', 'cross']);
    const bar = shape === 'bars' || shape === 'cross';
    const n = pick([2, 2, 3, 3, 4]);
    const layout = n === 2 ? pick(['axis', 'axis', 'vaxis', 'ring']) : pick(['axis', 'vaxis', 'ring', 'ring']);
    const ballR = I(7, 16);
    const pinch = bar ? Math.round(R(1.5, 2.6) * ballR) : rng() < 0.6 ? -I(15, 90) : Math.round(R(2.6, 4) * ballR);
    const rule = bar ? pick(['squeeze', 'squeeze', 'bounce']) : pick(['squeeze', 'squeeze', 'enter', 'bounce']);
    const collide = rng() < 0.35;
    return {
      n,
      layout,
      shape,
      trapR: 2 * I(50, 100),
      pinch,
      th: I(6, 16),
      gap: I(60, 140),
      spinMode: pick(['counter', 'counter', 'same', 'pulse', 'swing']),
      spin: Math.round((bar ? R(2.2, 3.6) : R(0.8, 2.6)) * 20) / 20,
      rule,
      split: pick([2, 2, 2, 3]),
      cool: Math.round(R(0.25, 0.8) * 20) / 20,
      colorMode: pick(['gen', 'gen', 'rand', 'trap']),
      shrink: rng() < 0.5 ? 0 : Math.round(R(0.03, 0.12) * 100) / 100,
      ballR,
      start: pick([1, 1, 2]),
      grav: rng() < 0.25 ? 0 : r10(R(300, collide ? 700 : 1400)),
      kick: r10(R(collide ? 700 : 500, 950)),
      maxBalls: pick([120, 150, 200, 250, 300]),
      finale: pick(['open', 'pop', 'swirl']),
      collide,
      palette: pick(palOpts.map((o) => o[0])),
      glow: rng() < 0.7,
      trail: pick(['0', '0', '10']),
    };
  },
};
