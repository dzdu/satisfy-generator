/* smash: the Random button. */
import { advance, makeSim } from '../../core/index.js';
import { candidate } from './play.js';

export default {
  randomize(card, rng) {
    // Build several candidates and keep one whose quick headless run lasts a watchable 12–38 s.
    let best = null,
      bd = Infinity;
    for (let k = 0; k < 6; k++) {
      const p = candidate(card, rng),
        S = makeSim(card.id, p, 1 + Math.floor(rng() * 1e6), true);
      while (S.left > 0 && S.t < 45) advance(S, 1 / 30);
      const t = S.t,
        d = t < 12 ? 12 - t : t > 38 ? t - 38 : 0;
      if (d < bd) {
        bd = d;
        best = p;
      }
      if (!d) break;
    }
    return best;
  },
};
