/* multipliers: the Random button. */
import { palOpts } from '../../core/index.js';

export default {
  randomize(card, R) {
    const pick = (a) => a[(R() * a.length) | 0],
      rg = (a, b, s) => +(Math.round((a + R() * (b - a)) / s) * s).toFixed(2);
    const o = { ...card.def };
    o.arcs = rg(3, 7, 1);
    o.spinMode = pick(['alt', 'alt', 'same', 'swing']);
    o.spin = rg(0.2, 1, 0.05);
    o.hole = R() < 0.35 ? rg(14, 36, 1) : 0;
    if (R() < 0.15) {
      o.spin = 0;
      o.hole = rg(16, 34, 1);
    }
    o.coins = rg(5, 9, 1);
    o.vMin = rg(3, 5, 1);
    o.vMax = rg(Math.max(5, o.vMin), R() < 0.3 ? 10 : 8, 1);
    o.coinMove = R() < 0.4 ? 'slide' : 'fixed';
    o.coinR = rg(40, 56, 1);
    o.arcs = Math.min(o.arcs, 6);
    o.side = pick(['left', 'right', 'random']);
    o.shot = rg(1000, 1500, 10);
    o.fan = rg(600, 1000, 10);
    o.grav = rg(700, 1600, 10);
    o.ballR = rg(9, 15, 1);
    o.bounce = rg(0.2, 0.55, 0.01);
    o.maxBalls = rg(120, 260, 10);
    o.collide = R() < 0.85;
    o.ballCol = pick(['red', 'red', 'white', 'gold', 'mint', 'gen', 'gen']);
    o.palette = pick(palOpts)[0];
    o.glow = R() < 0.5;
    o.trail = pick(['0', '0', '10', '36']);
    return o;
  },
};
