/* glass: simulation step. */
import { CX, CY, H, TAU, arcHit, collideAll, rnd, rr, wallIn } from '../../core/index.js';
import { t as tr } from '../../i18n/i18n.js';
import { CELL, GW, AR, ATH, COIN, VMAX, MAXT, IDLE, PACE } from './helpers.js';
import { isGlass, glassHit } from './shatter.js';
import { coinPos, multiply, launch } from './coins.js';
import { E } from './engine.js';

export default {
  step(S, p, h) {
    const B = S.balls,
      e = p.bounce;
    S.launch.f = Math.max(0, S.launch.f - h * 3);
    // pacing: compare the count with an exponential curve that reaches the cap at ~PACE s; a run that lags gets
    // quicker relaunches and coins that recharge at once, a run that races ahead gets slower-recharging coins
    S.lag = B.length / Math.exp(Math.log(p.maxBalls) * Math.min(1, S.t / PACE));
    S.lt = S.lag < 0.3 ? (S.lt || 0) + h : 0;
    if (!S.fin && ((S.idle += h) > IDLE || S.lt > 0.9) && B.length < p.maxBalls) {
      launch(S, p);
      S.lt = 0;
    } // nothing happened for a while, or far behind: fire again
    for (let k = 0; k < S.arcR.length; k++) {
      // rings rotate (coins ride along) or sway like pendulums (coins stay put)
      if (S.ride) S.arcRot[k] += S.arcW[k] * h;
      else S.arcRot[k] = p.sway * Math.sin((S.t + h) * (1.1 + k * 0.13) + S.arcPh[k]);
    }
    for (const cn of S.coins) {
      coinPos(S, cn);
      cn.f = Math.max(0, cn.f - h * 3);
      cn.cool -= h;
    }
    const gv = p.grav * h;
    for (const b of B) {
      b.px = b.x;
      b.py = b.y;
      b.vy += gv;
      const s = Math.hypot(b.vx, b.vy);
      if (s > VMAX) {
        b.vx *= VMAX / s;
        b.vy *= VMAX / s;
      }
      b.x += b.vx * h;
      b.y += b.vy * h;
      b.cd -= h;
    }
    collideAll(B, 0.25);
    for (const b of B) {
      for (let k = 0; k < S.arcR.length; k++) arcHit(b, CX, CY, S.arcR[k], ATH, S.arcRot[k], S.gaps, e);
      wallIn(b, CX, CY, AR, e);
      glassHit(S, p, b, e);
      // safety net: never end a step with the centre inside intact glass (e.g. squeezed by a rotating ring)
      if (isGlass(S, b.x, b.y)) {
        b.x = b.px;
        b.y = b.py;
        b.vx *= -0.3;
        b.vy *= -0.3;
      }
    }
    if (!S.fin) {
      const n0 = B.length;
      for (let i = 0; i < n0; i++) {
        const b = B[i];
        for (const cn of S.coins) {
          if (b.mask & cn.bit || cn.cool > 0) continue; // a coin that just fired reloads for a moment
          const dx = b.x - cn.x,
            dy = b.y - cn.y;
          if (dx * dx + dy * dy > COIN * COIN) continue;
          b.mask |= cn.bit;
          multiply(S, p, b, cn);
          break;
        }
      }
      if (S.balls.some((b) => b.dead)) S.balls = S.balls.filter((b) => !b.dead);
      if (B.length >= p.maxBalls || S.t > MAXT) E.finale(S);
    } else {
      const k = (S.t - S.fin - 0.5) / 1.3;
      if (k > 0) {
        const n = Math.ceil(S.popN * Math.min(1, k));
        while (S.popped < n) {
          const b = S.popL[S.popped++];
          b.dead = true;
          for (let q = 0; q < 3 && S.parts.length < 4200; q++) {
            const a = rnd() * TAU,
              s = rr(150, 520);
            S.parts.push({
              x: b.x,
              y: b.y,
              vx: Math.cos(a) * s,
              vy: Math.sin(a) * s,
              c: b.c,
              s: rr(6, b.r),
              l: 0.9,
              m: 0.9,
            });
          }
          if (S.popped % 8 === 0) S.sfx((S.popped / 8) % 16, 0.1);
        }
        S.balls = S.balls.filter((b) => !b.dead);
      }
    }
    for (const s of S.sh) {
      s.vy += 1400 * h;
      s.x += s.vx * h;
      s.y += s.vy * h;
      s.a += s.va * h;
      s.l -= h;
    }
    if (S.sh.length) S.sh = S.sh.filter((s) => s.l > 0 && s.y < H + 20);
  },
  finale(S) {
    if (S.fin) return;
    S.fin = S.t || 1e-6;
    const own = S.own,
      idx = []; // the remaining glass bursts into shards
    for (let k = 0; k < own.length; k++) if (own[k]) idx.push(k);
    for (let q = 0; q < 160 && idx.length; q++) {
      const k = idx[(rnd() * idx.length) | 0],
        x = ((k % GW) + 0.5) * CELL,
        y = (Math.floor(k / GW) + 0.5) * CELL,
        a = Math.atan2(y - CY, x - CX) + rr(-0.6, 0.6),
        s = rr(200, 700);
      S.sh.push({
        x,
        y,
        vx: Math.cos(a) * s,
        vy: Math.sin(a) * s - 200,
        a: rnd() * TAU,
        va: rr(-12, 12),
        s: rr(5, 13),
        k: rr(0.3, 0.8),
        l: rr(0.8, 1.4),
      });
    }
    own.fill(0);
    S.bc.fill(0);
    S.gn = 0;
    const m = S.main || { x: CX, y: CY };
    S.popL = S.balls.slice().sort((a, b) => Math.hypot(a.x - m.x, a.y - m.y) - Math.hypot(b.x - m.x, b.y - m.y));
    S.popN = S.popL.length;
    S.popped = 0;
    S.sfx(15, 0.5);
  },
  done: (S) => !!S.fin && S.balls.length === 0 && S.t - S.fin > 2,
  count: (S) => tr('Balls: {n}', { n: S.balls.length }),
};
