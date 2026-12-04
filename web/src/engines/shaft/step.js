/* shaft: simulation step. */
import { TAU, burst, clamp, pal, rnd, rr } from '../../core/index.js';
import { t as tr } from '../../i18n/i18n.js';
import { VMAX, setInside, collidePairs, MULTC } from './helpers.js';

export default {
  step(S, p, h) {
    const g = S.g,
      t = S.t,
      water = S.water;
    this.walls(S, t + h);
    setInside((x, y) => this.inside(S, x, y));
    for (const o of S.bars) o.a += o.w * h;
    if (S.pend > 0) this.trySpawn(S, p);
    const geff = water ? Math.max(260, p.grav * 0.3) : p.grav,
      drag = water ? 2.2 : 0.04,
      e = clamp(water ? p.bounce * 0.45 : p.bounce, 0, 1.05),
      mu = 0.12;
    // per-body sub-stepping: each substep moves a body less than 40% of its inner radius (walls can't be skipped)
    let loud = 0,
      ly = 0;
    for (const b of S.balls) {
      const vm = Math.hypot(b.vx, b.vy) + b.ro * Math.abs(b.w) * 0.5 + Math.abs(g.A * 1.3);
      const ns = clamp(Math.ceil(((vm + 160) * h) / (0.4 * b.ri)), 1, 12),
        dt = h / ns,
        dmp = 1 / (1 + drag * dt);
      for (let k = 0; k < ns; k++) {
        let ax = 0,
          ay = geff;
        if (water) {
          ax += 230 * Math.sin(b.y / 140 + t * 0.9 + b.id);
          ay += 70 * Math.cos(b.x / 110 - t * 0.7);
        }
        b.vx = (b.vx + ax * dt) * dmp;
        b.vy = (b.vy + ay * dt) * dmp;
        b.w *= water ? 1 - 1.5 * dt : 1 - 0.2 * dt;
        const sp = Math.hypot(b.vx, b.vy);
        if (sp > VMAX) {
          b.vx *= VMAX / sp;
          b.vy *= VMAX / sp;
        }
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        b.ang += b.w * dt;
        b.ca = Math.cos(b.ang);
        b.sa = Math.sin(b.ang);
        const v = this.collideWalls(S, b, e, mu);
        if (v > loud) {
          loud = v;
          ly = b.y;
        }
      }
    }
    if (p.collide && S.balls.length > 1) {
      const B = S.balls;
      collidePairs(B, 2 * g.roM + 1, e * 0.9);
      for (const b of B) this.collideWalls(S, b, e, mu);
    }
    if (loud > 260)
      S.sfx(clamp(Math.floor(((ly - g.top) / (g.ey - g.top)) * 10), 0, 9), clamp(loud / 9000, 0.03, 0.14));
    // safety net, exits, anti-stuck
    let born = 0;
    for (const b of S.balls) {
      if (!Number.isFinite(b.x + b.y + b.vx + b.vy + b.w)) {
        b.x = b.sx;
        b.y = b.sy;
        b.vx = b.vy = b.w = 0;
      }
      if (this.inside(S, b.x, b.y)) {
        b.sx = b.x;
        b.sy = b.y;
      } else {
        if (S.dbg)
          S.dbg.push({ id: b.id, sh: b.shape, x: b.x, y: b.y, sx: b.sx, sy: b.sy, vx: b.vx, vy: b.vy, t: S.t });
        this.rescue(S, b);
      }
      if (b.y > g.ey + b.ro * 0.5) {
        let ei = 0;
        for (let i = 1; i < S.ex.length; i++) if (Math.abs(S.ex[i].x - b.x) < Math.abs(S.ex[ei].x - b.x)) ei = i;
        const X = S.ex[ei],
          add = Math.max(0, Math.min(X.m, p.maxObj - S.total - S.pend));
        b.dead = true;
        S.out++;
        X.cnt++;
        X.fl = 1;
        S.multSum += X.m;
        S.pend += add;
        born++;
        if (S.parts.length < 700) burst(S, b.x, g.ey, 12, MULTC[X.m] || '#4dff7a', 520, 9, 0.7);
        if (add > 0)
          S.labs.push({ x: X.x + rr(-X.hw * 0.3, X.hw * 0.3), y: g.ey - 30, t: 0, n: add, c: MULTC[X.m] || '#4dff7a' });
        S.sfx(9 + Math.min(6, X.m + (S.out % 3)), 0.22);
        continue;
      }
      b.ct += h;
      if (b.ct >= 0.5) {
        if (Math.hypot(b.x - b.cx, b.y - b.cy) < 0.25 * b.r + 1) b.still += b.ct;
        else b.still = 0;
        b.cx = b.x;
        b.cy = b.y;
        b.ct = 0;
        if (b.still >= 1.5) {
          // nudge a resting / jammed shape loose
          const kk = water ? 0.9 : 1;
          b.vx += rr(-1, 1) * 260 * kk;
          b.vy -= rr(200, 420) * kk;
          b.w += rr(-6, 6);
          b.still = 0;
          S.kicks++;
        }
      }
    }
    if (born) S.balls = S.balls.filter((b) => !b.dead);
    // fx
    for (const X of S.ex) X.fl = Math.max(0, X.fl - h * 2.5);
    for (const o of S.bars) o.fl = Math.max(0, o.fl - h * 3);
    for (const o of S.bump) o.fl = Math.max(0, o.fl - h * 3);
    for (const l of S.labs) {
      l.t += h;
      l.y -= 90 * h;
    }
    if (S.labs.length) S.labs = S.labs.filter((l) => l.t < 1.1);
    for (const r of S.rings) r.t += h;
    if (S.rings.length) S.rings = S.rings.filter((r) => r.t < 0.45);
    if (water) {
      if (S.bub.length < 36 && rnd() < h * 14)
        S.bub.push({ x: rr(g.inL, g.inR), y: g.ey - rr(0, 60), r: rr(3, 9), ph: rnd() * TAU });
      for (const u of S.bub) {
        u.y -= (40 + u.r * 9) * h;
        u.ph += h * 3;
      }
      S.bub = S.bub.filter((u) => u.y > g.top + 14);
    }
    if (!S.fin && !S.balls.length && !S.pend) {
      S.fin = S.t + h;
      for (const X of S.ex) {
        X.fl = 1;
        burst(S, X.x, g.ey, 40, MULTC[X.m] || '#4dff7a', 900, 11, 1.2);
      }
      for (let i = 0; i < 6; i++) burst(S, rr(g.L, g.R), g.top + 40, 14, pal(p.palette, rnd()), 700, 10, 1.4);
      S.sfx(15, 0.3);
    }
  },
  done: (S) => !S.balls.length && !S.pend,
  count: (S, p) => tr('Out: {n} of {m}', { n: S.out, m: p.maxObj }),
};
