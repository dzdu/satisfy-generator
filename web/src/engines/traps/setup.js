/* traps: scene construction. */
import { ARENA, CX, CY, TAU, clamp, pal, rnd, rr } from '../../core/index.js';
import { free, mkBall, aim, target, pinchPoints } from './helpers.js';

export default {
  init(S, p) {
    const n = clamp(Math.round(p.n) || 2, 2, 4),
      ht = p.th / 2,
      bar = p.shape === 'bars' || p.shape === 'cross';
    const ring = p.layout === 'ring' && n > 2;
    S.ring = ring;
    const marg = 2.6 * p.ballR + 14;
    let pinch = bar ? Math.max(p.pinch, 1.5 * p.ballR) : p.pinch;
    const sn = ring ? Math.sin(Math.PI / n) : 1;
    const fitR = (pc) =>
      ring
        ? (ARENA - ht - marg - (2 * ht + pc) / (2 * sn)) / (1 + 1 / sn)
        : (ARENA - ht - marg - ((n - 1) * (2 * ht + pc)) / 2) / n;
    let R = Math.min(p.trapR, fitR(pinch));
    if (!bar && pinch < -0.8 * R) {
      pinch = -0.8 * R;
      R = Math.min(p.trapR, fitR(pinch));
    }
    R = Math.max(R, 40);
    S.r0 = clamp(p.ballR, 4, (R - ht) / 3);
    S.rMin = Math.max(4, S.r0 * 0.4);
    S.c0 = rnd() * 0.3;
    const s = 2 * R + 2 * ht + pinch;
    const gapW =
      p.shape === 'half'
        ? Math.PI / 2
        : p.shape === 'double'
          ? (Math.min(p.gap, 110) * Math.PI) / 360
          : (p.gap * Math.PI) / 360;
    S.traps = [];
    for (let k = 0; k < n; k++) {
      let x, y;
      if (ring) {
        const L = s / (2 * sn),
          a = -Math.PI / 2 + Math.PI / n + (k * TAU) / n;
        x = CX + Math.cos(a) * L;
        y = CY + Math.sin(a) * L;
      } else {
        const o = (k - (n - 1) / 2) * s;
        if (p.layout === 'vaxis') {
          x = CX;
          y = CY + o;
        } else {
          x = CX + o;
          y = CY;
        }
      }
      const out = Math.hypot(x - CX, y - CY) < 1 ? -Math.PI / 2 : Math.atan2(y - CY, x - CX);
      const dir = p.spinMode === 'same' ? 1 : k % 2 ? -1 : 1;
      const t = {
        x,
        y,
        R,
        ht,
        rot: out,
        rot0: out,
        w: 0,
        dir,
        open: 0,
        fl: 0,
        ct: n > 1 ? 0.12 + (0.76 * k) / (n - 1) : 0.5,
      };
      t.c = pal(p.palette, t.ct);
      if (bar) {
        t.bars = p.shape === 'cross' ? [0, Math.PI / 2] : [0];
        t.rot = t.rot0 = out + (p.shape === 'cross' ? Math.PI / 4 : Math.PI / 2) * (k % 2);
      } else
        t.gaps =
          p.shape === 'double'
            ? [
                { c: 0, h: gapW },
                { c: Math.PI, h: gapW },
              ]
            : [{ c: 0, h: gapW }];
      S.traps.push(t);
    }
    S.fx = [];
    S.add = [];
    S.muls = 0;
    S.lastMul = 0;
    S.fin = null;
    S.peak = 0;
    S.nudgeT = 0;
    const st = clamp(Math.round(p.start) || 1, 1, 3);
    for (let i = 0; i < st; i++) {
      let x = CX + rr(-50, 50),
        y = CY - ARENA + S.r0 + rr(40, 110);
      for (let tr = 0; tr < 80 && !free(S, x, y, S.r0 * 1.3); tr++) {
        const a = rnd() * TAU,
          d = Math.sqrt(rnd()) * (ARENA - S.r0 - 10);
        x = CX + Math.cos(a) * d;
        y = CY + Math.sin(a) * d;
      }
      const a = p.grav > 0 ? Math.PI / 2 + rr(-0.5, 0.5) : rnd() * TAU,
        v = p.grav > 0 ? 150 : Math.max(p.kick, 500);
      const b = mkBall(S, p, x, y, 0, -1, Math.cos(a) * v, Math.sin(a) * v);
      b.cd = 0;
      b.born = -9;
      if (i === 0 && p.rule === 'bounce') {
        // first ball starts inside a trap: bounces there multiply
        const t = S.traps[0];
        const away = t.rot + (t.bars ? rnd() * TAU : t.gaps.length > 1 ? Math.PI / 2 : Math.PI); // head for solid wall, not the gap
        for (let tries = 0; tries < 40; tries++) {
          const ang = rnd() * TAU,
            d = rnd() * (t.R - t.ht - S.r0 * 1.5) * 0.5;
          const nx = t.x + Math.cos(ang) * d,
            ny = t.y + Math.sin(ang) * d;
          if (free(S, nx, ny, S.r0 * 1.2)) {
            b.x = nx;
            b.y = ny;
            b.vx = Math.cos(away) * 600;
            b.vy = Math.sin(away) * 600;
            break;
          }
        }
      }
      if (i === 0 && p.rule === 'enter') {
        const tg = target(S, p, b);
        aim(b, tg[0], tg[1], p.grav, 900);
      }
      if (i === 0 && p.rule === 'squeeze') {
        // first ball heads for the pinch, so the show starts right away
        const pp = pinchPoints(S).sort((u, w) => u[1] - w[1]);
        if (S.traps[0].bars) {
          const tg = target(S, p, b);
          aim(b, tg[0], tg[1], p.grav, 700);
        } else if (pp.length) aim(b, pp[0][0], pp[0][1], p.grav, 600);
      }
      S.balls.push(b);
    }
  },
};
