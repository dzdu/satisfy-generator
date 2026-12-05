/* escape: the Random button. */
import { clamp, palOpts } from '../../core/index.js';

export default {
  /* Random but always watchable params. */
  randomize(card, rng) {
    const R = (a, b) => a + (b - a) * rng(),
      pick = (a) => a[(rng() * a.length) | 0],
      q = (v, s) => +(Math.round(v / s) * s).toFixed(3);
    const p = { ...card.def };
    const fam =
      rng() < 0.5
        ? card.def.rings > 24
          ? 'dense'
          : card.def.hp > 0
            ? 'hp'
            : 'normal'
        : pick(['dense', 'normal', 'normal', 'hp']);
    p.innerR = q(R(85, 150), 5);
    p.outerR = q(R(430, 500), 5);
    p.balls = fam !== 'hp' && rng() < 0.2 ? pick([2, 3]) : 1;
    p.split = fam !== 'hp' && rng() < 0.15;
    p.maxBalls = q(R(6, 14), 1);
    // pacing: one ring takes roughly 0.2 s / (share of the circle that is gap); aim at a 20-45 s video
    const many = p.split ? 1.7 : p.balls > 1 ? 1.3 : 1;
    let f;
    if (fam === 'hp') {
      f = R(0.06, 0.1);
      p.rings = q(R(5, 8), 1);
      p.hp = q(R(2, 4), 1);
      p.hpUp = rng() < 0.4;
    } else {
      f = fam === 'dense' ? R(0.16, 0.22) : R(0.11, 0.19);
      p.hp = 0;
      p.hpUp = false;
      p.rings = clamp(q(((R(22, 42) * f) / 0.2) * many, 1), fam === 'dense' ? 22 : 6, fam === 'dense' ? 44 : 20);
    }
    const sp = (p.outerR - p.innerR) / Math.max(1, p.rings - 1);
    p.th = clamp(q(sp * R(0.3, fam === 'hp' ? 0.75 : 0.6), 1), 2, fam === 'hp' ? 30 : 24);
    p.look = pick(['solid', 'solid', 'dashed', 'lines', 'double', 'gradient']);
    if (p.look === 'lines' && p.th < 6) p.look = 'solid';
    if (p.look === 'double' && p.th < 7) p.look = 'gradient';
    p.glow = rng() < 0.45;
    p.gaps = fam === 'hp' ? 1 : pick([1, 1, 1, 2, 2, 3]);
    p.gap = clamp(q((f * 360) / p.gaps, 1), 8, 120);
    p.layout = pick(['spiral', 'spiral', 'zigzag', 'random']);
    p.shift = q(R(25, 90), 1);
    p.rotMode = pick(['same', 'same', 'alt', 'accel', 'osc']);
    p.spin = q(R(0.5, 1.8), 0.05);
    p.ballR = q(R(10, Math.min(24, (p.innerR - p.th / 2) * 0.36)), 1);
    p.grow = rng() < 0.25 ? q(R(0.5, 1), 0.5) : 0;
    p.ballColor = pick(['white', 'ring', 'ring', 'palette']);
    p.grav = q(R(700, 1300), 10);
    p.kick = q(R(850, 1100), 10);
    p.vmax = q(R(1900, 2400), 50);
    p.brk = pick(['dots', 'shards', 'fade', 'flash']);
    p.palette = pick(palOpts.map((o) => o[0]));
    p.trailStyle = pick(['line', 'dots', 'comet']);
    p.trail = pick(['0', '10', '10', '36']);
    p.pitch = rng() < 0.8;
    return p;
  },
};
