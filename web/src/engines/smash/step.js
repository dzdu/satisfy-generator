/* smash: simulation step. */
import { ARENA, CX, CY, H, burst, clamp, rnd, rr } from '../../core/index.js';
import { t as tr } from '../../i18n/i18n.js';
import { cap1, TEAM_NAME, FLOOR, PILE_H, PX0, near } from './helpers.js';
import { pop, settle, clampIn, wreckerCollide } from './play.js';

export default {
  step(S, p, h) {
    const c = p.cell,
      g = +p.grav || 0,
      through = p.mode === 'through',
      pw = +p.power || 0;
    if (S.chq.length) {
      let w = 0;
      const qq = S.chq;
      for (let i = 0; i < qq.length; i++) {
        const e = qq[i];
        if (e[0] <= S.t) {
          e[1].q = 0;
          pop(S, p, e[1], null);
        } else qq[w++] = e;
      }
      qq.length = w;
    }
    for (const b of S.balls) {
      if (!b.on) {
        if (S.t >= b.rel) {
          b.on = true;
          S.sfx(4, 0.15);
        } else continue;
      }
      const live = S.left > 0 && (!S.race || S.tl[b.team] > 0);
      // pure ballistic flight between contacts
      b.vy += g * h;
      b.x += b.vx * h;
      b.y += b.vy * h;
      // contacts: own cells are smashed (the ball carves along its path), foreign race cells are solid
      let on = 0,
        ox = 0,
        oy = 0;
      // race endgame: a wrecker stuck behind other colours flies over them (never breaks them) to reach its own
      const m = b.r + c,
        ghost = !!b.gh;
      let fo = 0;
      near(S, b.x, b.y, m, (q) => {
        if (S.race && q.g !== b.team) {
          fo++;
          return;
        }
        on++;
        ox += q.x;
        oy += q.y;
        pop(S, p, q, b);
      });
      let nx = 0,
        ny = 0;
      if (on && !through) {
        b.pow -= Math.hypot(b.vx, b.vy) * h;
        if (b.pow <= 0) {
          const cx = ox / on,
            cy = oy / on,
            d = Math.hypot(b.x - cx, b.y - cy) || 1;
          nx += (b.x - cx) / d;
          ny += (b.y - cy) / d;
          b.pow = pw;
        }
      }
      // ghost stays on until the wrecker has fully left the other colours, so it never re-materialises inside them
      if (S.race) b.gh = (live && b.st > 5) || (ghost && fo > 0);
      const wd = Math.hypot(b.x - CX, b.y - CY) || 1e-6,
        wall = wd + b.r > ARENA;
      if (wall) {
        nx -= (b.x - CX) / wd;
        ny -= (b.y - CY) / wd;
        b.pow = pw;
        S.sfx(0, 0.06);
      }
      if (on || wall) b.hitT = S.t;
      // one clean reflection per sub-step along the averaged contact normal
      const nl = Math.hypot(nx, ny);
      if (nl > 1e-6) {
        nx /= nl;
        ny /= nl;
        const vn = b.vx * nx + b.vy * ny;
        if (vn < 0) {
          b.vx -= 2 * vn * nx;
          b.vy -= 2 * vn * ny;
          b.refl++;
          settle(S, b, p, g, nx, ny);
        }
      }
      if (wall) clampIn(b);
      if (live) {
        b.st += h;
        // invisible fallback for a really stuck wrecker: grow slowly (smooth, a few px per second)
        {
          const cap = S.race ? 90 : Math.max(S.maxR, 240);
          if (b.st > 2 && b.r < cap) b.r = Math.min(cap, b.r + 30 * h);
        }
      }
    }
    if (S.balls.length > 1) wreckerCollide(S);
    // safety net (should never trigger): guarantees a finish
    if (S.t > 84 && S.left > 0) {
      S.forced++;
      let k = 6;
      for (const q of S.cells)
        if (q.alive) {
          pop(S, p, q, null);
          if (!--k) break;
        }
    }
    if (S.deb.length) {
      let w = 0;
      const D = S.deb,
        pile = p.popfx === 'pile',
        cw = 2 * c,
        cr = c * 0.94,
        P = S.pileH;
      for (let i = 0; i < D.length; i++) {
        const d = D[i];
        d.vy += 1800 * h;
        d.x += d.vx * h;
        d.y += d.vy * h;
        if (pile) {
          let col = clamp(Math.floor((d.x - PX0) / cw), 0, P.length - 1);
          if (d.y + cr >= FLOOR - P[col]) {
            col = slide(P, col, cr);
            if (P[col] + cr * 2 > PILE_H * Math.max(0.2, 1 - ((PX0 + (col + 0.5) * cw - CX) / 480) ** 2))
              burst(S, d.x, d.y, 2, S.cols[d.ci], 300, c * 0.6, 0.5);
            else {
              const q = { x: PX0 + (col + 0.5) * cw + rr(-0.12, 0.12) * cw, y: FLOOR - P[col] - cr, ci: d.ci };
              P[col] += cr * 1.72;
              S.pile.push(q);
              S.pileNew.push(q);
            }
            continue;
          }
        } else if (d.y > H + 30) continue;
        D[w++] = d;
      }
      D.length = w;
    }
    if (S.van.length) {
      for (const v of S.van) v.t += h;
      if (S.van[0].t > 0.3) S.van = S.van.filter((v) => v.t <= 0.3);
    }
    if (S.pileNew.length > 4000) ((S.pileNew.length = 0), S.L && (S.L.full = true));
  },
  done: (S) => S.left <= 0,
  count(S) {
    if (S.left > 0) return tr('Left: {n}', { n: S.left });
    if (!(S.race && S.rank.length)) return tr('Field cleared!');
    const c = tr(TEAM_NAME[S.rank[0]]);
    return tr('{C} wins!', { c, C: cap1(c) });
  },
};

/* A piece landing on the debris pile rolls down to a lower neighbouring column (at most 8 columns). */
function slide(P, col, cr) {
  for (let it = 0; it < 8; it++) {
    const l = col > 0 ? P[col - 1] : 1e9,
      r = col < P.length - 1 ? P[col + 1] : 1e9,
      lim = P[col] - cr * 1.1;
    if (l < lim && (l < r || (l === r && rnd() < 0.5))) col--;
    else if (r < lim) col++;
    else break;
  }
  return col;
}
