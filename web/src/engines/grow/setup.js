/* grow: scene construction. */
import { rnd, rr } from '../../core/index.js';
import { makeBox } from './helpers.js';
import { spawnBall } from './balls.js';

export default {
  init(S, p) {
    const box = (S.box = makeBox(p.shape));
    S.phase = 'grow';
    S.pt = 0;
    S.u = 0;
    S.k = 1;
    S.flash = 0;
    S.pulse = 0;
    S.rings = [];
    S.shards = [];
    S.cc = [];
    S.phiT = p.fill;
    S.phi = 0;
    S.hist = [];
    S.note = -1;
    S.beat = -1;
    S.tick = 0;
    S.made = 0;
    S.spT = 0;
    S.split = 0;
    const n = Math.round(p.n);
    // growth weights and colours
    S.gw = [];
    S.gc = [];
    if (p.sizes === 'group') {
      const ng = n < 12 ? 2 : n < 40 ? 3 : 4,
        ws = [1.5, 1.05, 0.78, 0.58].slice(0, ng);
      for (let i = ws.length - 1; i > 0; i--) {
        const j = Math.floor(rnd() * (i + 1));
        [ws[i], ws[j]] = [ws[j], ws[i]];
      }
      for (let i = 0; i < n; i++) {
        const k = Math.floor(rnd() * ng);
        S.gw.push(ws[k]);
        S.gc.push(ng > 1 ? k / (ng - 1) : 0);
      }
    } else
      for (let i = 0; i < n; i++) {
        S.gw.push(p.sizes === 'random' ? rr(0.55, 1.5) : 1);
        S.gc.push(rnd());
      }
    let g2 = 0;
    for (const g of S.gw) g2 += g * g;
    S.gmax = Math.max(...S.gw);
    S.rho = Math.sqrt((S.phiT * box.area) / (Math.PI * g2)); // all balls at g*rho => exactly the fill target
    S.balls = [];
    S.nT = n;
    const n0 = p.spawn === 'stream' ? Math.max(2, Math.round(n * 0.12)) : n;
    for (let i = 0; i < n0; i++) if (!spawnBall(S, p, 400)) break;
    if (p.spawn !== 'stream') S.nT = S.made;
  },
};
