/* lasers: simulation step. */
import { ARENA, CX, CY, TAU, burst, clamp, collideAll, rnd, rr, wallIn } from '../../core/index.js';
import { t as tr } from '../../i18n/i18n.js';
import { cap1, PK_R, PK_MAX, addBeams, alive, sides, paint } from './helpers.js';
import { E } from './engine.js';

export default {
  step(S, p, h) {
    const al = alive(S),
      spinM = 1 + (p.esc * 0.35 * Math.max(0, S.t - 12)) / 15;
    for (const f of al) {
      f.x += f.vx * h;
      f.y += f.vy * h;
      if (wallIn(f, CX, CY, ARENA, 1)) {
        S.sfx(1, 0.05);
        if (p.stack === 'wall' && S.win === null) {
          f.trig++;
          if (f.trig % p.every === 0) addBeams(S, p, f, 1);
        }
      }
      const s = Math.hypot(f.vx, f.vy);
      if (s > 1e-6) {
        f.vx *= p.speed / s;
        f.vy *= p.speed / s;
      }
      f.a += f.s * p.beamSpin * spinM * h;
      if (f.a > 1e4 || f.a < -1e4) f.a %= TAU;
      f.hitT = Math.max(0, f.hitT - h);
      f.sparkT -= h;
      f.grow = Math.max(0, f.grow - h * 3);
      f.nbF += clamp(f.nb - f.nbF, -h * 6, h * 6);
    }
    collideAll(al, 1);
    for (const f of al) wallIn(f, CX, CY, ARENA, 1);
    if (p.stack === 'time' && S.win === null && Math.floor((S.t + h) / p.every) > Math.floor(S.t / p.every))
      for (const f of al) {
        f.trig++;
        addBeams(S, p, f, 1);
      }
    if (p.stack === 'pickup' && S.win === null) {
      S.pkT -= h;
      if (S.pkT <= 0 && S.pk.length < PK_MAX) {
        S.pkT = 0.8 + p.every * 0.45;
        const a = rnd() * TAU,
          d = Math.sqrt(rnd()) * (ARENA - 60);
        S.pk.push({ x: CX + Math.cos(a) * d, y: CY + Math.sin(a) * d, t: 0 });
      }
      for (const q of S.pk) q.t += h;
      S.pk = S.pk.filter((q) => {
        for (const f of al)
          if (Math.hypot(f.x - q.x, f.y - q.y) < f.r + PK_R) {
            f.trig++;
            addBeams(S, p, f, 1);
            burst(S, q.x, q.y, 18, '#fff7c0', 500, 8, 0.6);
            return false;
          }
        return true;
      });
    }
    if (S.win === null || sides(S) <= 1) E.fire(S, p, h);
    else for (const f of al) for (let k = 0; k < f.nb; k++) f.lens[k] = Math.max(0, f.lens[k] - h * 2500);
    if (S.paint && S.win === null && (++S.pStep & 1) === 0) paint(S, p);
    for (const q of S.pops) q.t += h;
    if (S.pops.length) S.pops = S.pops.filter((q) => q.t < 1);
    for (const r of S.rings) r.t += h;
    if (S.rings.length) S.rings = S.rings.filter((r) => r.t < 0.7);
    if (S.win === null) {
      if (S.paint) {
        if (S.t >= p.paintT) {
          let b = 0;
          S.score.forEach((v, i) => {
            if (v > S.score[b]) b = i;
          });
          S.win = S.f[b];
          S.endT = S.t;
          S.sfx(15, 0.5);
        }
      } else if (sides(S) <= 1) {
        const w = alive(S);
        S.win = w[0] || S.f[0];
        S.endT = S.t;
        S.sfx(15, 0.5);
      } else if (S.t > 140) {
        const w = alive(S).sort((a, b) => b.hp - a.hp);
        S.win = w[0];
        S.endT = S.t;
      }
    } else {
      S.confT -= h;
      if (S.confT <= 0 && S.parts.length < 2500) {
        S.confT = 0.1;
        const cols = [S.win.c, '#ffffff', S.win.c, ...S.f.map((f) => f.c)];
        burst(
          S,
          CX + rr(-ARENA, ARENA) * 0.8,
          CY - ARENA * 0.75,
          10,
          cols[Math.floor(rnd() * cols.length)],
          700,
          11,
          1.8,
        );
      }
    }
  },
  done: (S) => S.endT >= 0 && S.t - S.endT > 1.2,
  count(S, p) {
    if (S.win) {
      if (S.paint)
        return tr('{C}: {p}% of the arena', {
          C: cap1(tr(S.win.name[0])),
          p: Math.round((S.score[S.win.id] / S.inCells) * 100),
        });
      return E.winText(S);
    }
    if (S.paint) return tr('{s} s left', { s: Math.max(0, Math.ceil(p.paintT - S.t)) });
    if (S.teams) {
      const a = S.f.filter((f) => f.alive && f.team === 0).length,
        b = S.f.filter((f) => f.alive && f.team === 1).length;
      return `${cap1(tr(S.f[0].name[1]))} ${a} : ${b} ${cap1(tr(S.f[1].name[1]))}`;
    }
    const al = alive(S);
    return tr('Alive: {a} · beams: {b}', { a: al.length, b: al.reduce((s, f) => s + f.nb, 0) });
  },
  winText(S) {
    const w = S.win;
    if (!w) return '';
    if (S.teams) {
      if (S.f[0].name[1] === S.f[1].name[1]) return tr('Team {n} wins!', { n: w.team + 1 });
      const c = tr(w.name[1]);
      return tr('{C} win!', { c, C: cap1(c) });
    }
    if (S.f.filter((f) => f.name[0] === w.name[0]).length > 1) return tr('We have a winner!');
    const c = tr(w.name[0]);
    return tr('{C} wins!', { c, C: cap1(c) });
  },
};
