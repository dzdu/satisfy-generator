/* cascade: the Random button. */
import { palOpts } from '../../core/index.js';

export default {
  // Every card keeps its theme (mode / pop / spiral) and varies the rest within ranges that always finish in ~5–25 s.
  randomize(card, rng) {
    const R = (a, b) => a + (b - a) * rng(),
      I = (a, b) => Math.floor(R(a, b + 1)),
      pick = (a) => a[Math.floor(rng() * a.length)];
    const id = card.id;
    const mode =
      id === 'cascadegates'
        ? 'gates'
        : id === 'cascadetriple'
          ? 'x3'
          : id === 'cascade'
            ? pick(['x2', 'x2', 'x3', 'gates'])
            : 'x2';
    const spiral = id === 'cascadespiral',
      pop = id === 'cascadepop' || (id === 'cascade' && rng() < 0.25);
    const balls = rng() < 0.7 ? 1 : I(2, 3);
    let rings = mode === 'x3' ? I(4, 6) : mode === 'gates' ? I(4, 7) : spiral ? I(7, 10) : I(5, 8);
    if (mode !== 'gates') while (rings > 4 && balls * (mode === 'x3' ? 3 : 2) ** (rings - 1) > 800) rings--; // ending should be reached by passing, often by the cap
    const maxBalls = mode === 'gates' ? pick([400, 600, 800]) : pick([200, 300, 500, 800]);
    const gaps = mode === 'gates' ? I(2, 4) : spiral ? I(2, 3) : I(1, 3);
    const th = spiral ? I(4, 7) : I(7, 16);
    return {
      ...card.def,
      mode,
      rings,
      maxBalls,
      gaps,
      balls,
      th,
      pop,
      outerR: Math.round(R(340, 410) / 5) * 5,
      innerR: Math.round(R(rings > 7 ? 70 : 80, rings > 7 ? 95 : 120) / 5) * 5,
      gap: gaps > 2 ? I(32, 46) : gaps > 1 ? I(42, 58) : I(52, 70),
      shift: spiral ? I(8, 22) : pick([0, I(10, 30), I(25, 45)]),
      spin: +R(1, 1.9).toFixed(2),
      alt: spiral ? false : rng() < 0.55,
      breath: pop || rng() < 0.25 ? +R(0.04, 0.1).toFixed(2) : 0,
      ballR: I(9, 16),
      grav: I(6, 10) * 100,
      kick: I(6, 9) * 100,
      collide: mode === 'x3' ? rng() < 0.7 : rng() < 0.4,
      labels: true,
      palette: pick(palOpts.map((o) => o[0])),
      glow: rng() < 0.75,
      trail: pick(['0', '0', '0', '10']),
    };
  },
};
