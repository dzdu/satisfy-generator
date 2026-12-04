/* traps: simulation step. */
import { ARENA, CX, CY, burst, clamp, collideAll, kick, rnd, wallIn } from '../../core/index.js';
import { t as tr } from '../../i18n/i18n.js';
import {
  VMAX,
  WIN,
  SQZ,
  T_RING,
  MAX_RING,
  MAX_PARTS,
  penAll,
  hitTrap,
  near,
  sibling,
  multiply,
  startFinale,
  aim,
  target,
} from './helpers.js';

export default {
  step(S, p, h) {
    const now = S.t,
      fin = S.fin != null,
      ft = fin ? now - S.fin : 0;
    // traps
    const om = Math.max(0.35, p.spin) * 0.9,
      amp = 1.15;
    for (const t of S.traps) {
      if (p.spinMode === 'swing') {
        t.rot = t.rot0 + t.dir * amp * Math.sin(om * now);
        t.w = t.dir * amp * om * Math.cos(om * now);
      } else {
        const s = p.spinMode === 'pulse' ? p.spin * 1.3 * Math.cos(now * 0.75) : p.spin;
        t.w = t.dir * s;
        t.rot += t.w * h;
      }
      if (t.fl > 0) t.fl = Math.max(0, t.fl - h * 3);
      if (fin && p.finale !== 'pop') t.open = clamp(ft / 1.1, 0, 1);
    }
    // finale motion
    let grav = p.grav;
    if (fin && p.finale === 'open') grav = Math.max(p.grav, 1400);
    if (fin && p.finale === 'pop' && ft > 0.35) {
      S.popAcc += h * Math.max(40, S.peak / 1.6);
      while (S.popAcc >= 1 && S.balls.length) {
        S.popAcc--;
        const i = Math.floor(rnd() * S.balls.length),
          b = S.balls[i];
        S.balls[i] = S.balls[S.balls.length - 1];
        S.balls.pop();
        if (S.parts.length < MAX_PARTS + 1500) burst(S, b.x, b.y, 6, b.c, 420, Math.max(5, b.r * 0.7), 0.7);
        if (S.fx.length < MAX_RING) S.fx.push({ k: 'ring', x: b.x, y: b.y, t: now, c: b.c, r: b.r });
        S.sfx(3 + (S.balls.length % 12), 0.12);
      }
    }
    if (fin && p.finale === 'swirl') {
      for (let i = S.balls.length - 1; i >= 0; i--) {
        const b = S.balls[i],
          dx = CX - b.x,
          dy = CY - b.y,
          d = Math.hypot(dx, dy) || 1,
          f = 2600 + ft * 900;
        b.vx += ((dx / d) * f * 0.55 - (dy / d) * f * 0.7) * h;
        b.vy += ((dy / d) * f * 0.55 + (dx / d) * f * 0.7) * h;
        b.vx *= 1 - h * 1.2;
        b.vy *= 1 - h * 1.2;
        if (d < 26 + b.r || ft > 4.5) {
          if (S.parts.length < MAX_PARTS + 1500) burst(S, b.x, b.y, 3, b.c, 300, 6, 0.5);
          S.balls[i] = S.balls[S.balls.length - 1];
          S.balls.pop();
          S.sfx(6 + (S.balls.length % 10), 0.1);
        }
      }
      grav = 0;
    }
    // integrate
    for (const b of S.balls) {
      b.vy += grav * h;
      const sp = Math.hypot(b.vx, b.vy);
      if (sp > VMAX) {
        b.vx *= VMAX / sp;
        b.vy *= VMAX / sp;
      }
      b.x += b.vx * h;
      b.y += b.vy * h;
    }
    if (p.collide || (fin && p.finale === 'open')) collideAll(S.balls, 0.9);
    else for (const b of S.balls) if (b.par && now - b.born < 0.3) sibling(b, b.par); // fresh pieces always bounce off each other
    // walls + multiplication rules
    S.add.length = 0;
    const rule = p.rule,
      nt = S.traps.length;
    // pacing: if nothing multiplied for longer than expected for this many balls, widen the squeeze zone gradually
    const stall = now - S.lastMul - Math.max(0.6, 2 / S.balls.length),
      sqz = SQZ + clamp(stall * 1.5, 0, 7);
    for (const b of S.balls) {
      let mask = 0,
        inner = 0,
        arena = false;
      for (let pass = 0; pass < 2; pass++) {
        for (let k = 0; k < nt; k++) {
          const r = hitTrap(b, S.traps[k]);
          if (r) {
            mask |= 1 << k;
            if (r === 1 || (r === 2 && S.traps[k].bars)) inner |= 1 << k;
          }
        }
        if (wallIn(b, CX, CY, ARENA, 1)) arena = true;
      }
      if (arena && !(b.cm & 256)) S.sfx(0, 0.05);
      if (mask || arena) kick(b, p.kick);
      if (fin) {
        b.cm = mask | (arena ? 256 : 0);
        continue;
      }
      let ev = -1;
      if (mask) ev = contactEvent(S, b, { mask, inner, rule, now, sqz });
      if (rule === 'enter')
        for (let k = 0; k < nt; k++) {
          const t = S.traps[k],
            d = Math.hypot(b.x - t.x, b.y - t.y);
          if (!b.in[k] && d < t.R - t.ht - b.r * 0.5) {
            b.in[k] = true;
            ev = k;
          } else if (b.in[k] && d > t.R + t.ht + b.r) b.in[k] = false;
        }
      b.cm = mask | (arena ? 256 : 0);
      if (ev < 0 && b.pend != null) {
        if (now - b.pendT < 0.4) ev = b.pend;
        else b.pend = null;
      }
      if (ev >= 0 && now >= b.cd) multiply(S, p, b, ev);
    }
    if (S.add.length) {
      S.balls.push(...S.add);
      S.add.length = 0;
    }
    if (!fin && S.balls.length >= p.maxBalls) startFinale(S, p);
    // anti-stall: if nothing multiplied for a while, toss a ball towards a pinch / trap
    if (!fin && now - Math.max(S.lastMul, S.nudgeT) > 2 && S.balls.length) {
      S.nudgeT = now;
      for (let i = Math.ceil(S.balls.length / 12); i > 0; i--) {
        const b = S.balls[Math.floor(rnd() * S.balls.length)],
          tg = target(S, p, b);
        aim(b, tg[0], tg[1], p.grav, 900);
      }
    }

    // effects lifetime
    if (S.fx.length) S.fx = S.fx.filter((f) => now - f.t < (f.big ? 1 : T_RING));
  },
  done(S, p) {
    if (S.fin == null) return S.t > 110;
    const ft = S.t - S.fin;
    return p.finale === 'open' ? ft > 2.2 : (S.balls.length === 0 && ft > 0.8) || ft > 6;
  },
  count(S) {
    return S.fin != null ? tr('Balls: {n} (peak!)', { n: S.peak }) : tr('Balls: {n}', { n: S.balls.length });
  },
  // max penetration of a ball into any wall (used by tests)
  pen: (S, b) => penAll(S, b.x, b.y, b.r),
};

/* Which trap (index, or -1) the current contacts trigger: squeezed between two traps, or an inner bounce.
   Also plays the contact sound and remembers the contact time per trap. */
function contactEvent(S, b, { mask, inner, rule, now, sqz }) {
  const nt = S.traps.length;
  let ev = -1;
  const squeezed = (k) => {
    for (let j = 0; j < nt; j++)
      if (j !== k && (mask & (1 << j) || now - b.lc[j] < WIN || near(b, S.traps[j], sqz))) return true;
    return false;
  };
  for (let k = 0; k < nt; k++) {
    if (!(mask & (1 << k))) continue;
    if (!(b.cm & (1 << k))) S.sfx(2 + k * 2, 0.07);
    if (rule === 'squeeze' && squeezed(k)) ev = k;
    if (rule === 'bounce' && inner & (1 << k) && !(b.cm & (1 << k))) ev = k;
  }
  for (let k = 0; k < nt; k++) if (mask & (1 << k)) b.lc[k] = now;
  return ev;
}
