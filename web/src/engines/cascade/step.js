/* cascade: simulation step. */
import { CX, CY, TAU, burst, clamp, collideAll, kick, wallIn, wrap } from '../../core/index.js';
import { t as tr } from '../../i18n/i18n.js';
import { RW, VMAX, GATE, pushOut, ringIn, sepGroup } from './helpers.js';

export default {
  step(S, p, h) {
    const n = S.n,
      ht = S.ht,
      add = [],
      t = S.t;
    S.sc = p.breath ? 1 + p.breath * Math.sin((t * TAU) / 3.2) : 1;
    for (const r of S.rings) {
      r.rot += r.w * h;
      r.R = r.R0 * S.sc;
      if (r.fl > 0) r.fl = Math.max(0, r.fl - h * 4);
    }
    if (S.flash > 0) S.flash = Math.max(0, S.flash - h * 1.6);
    const ended = !!S.end,
      inner0 = p.pop ? S.minL : 0;
    if (p.collide && S.balls.length > 1) collideAll(S.balls, 0.85);
    if (S.grp.length) {
      // fresh siblings repel each other for .35 s (slightly beyond contact) so clones never sit on top of each other
      while (S.grp.length && t - S.grp[0].t > 0.35) S.grp.shift();
      for (const g of S.grp) sepGroup(g.bs);
    }
    for (let bi = 0, nb = S.balls.length; bi < nb; bi++) {
      const b = S.balls[bi];
      b.vy += p.grav * h;
      const sp = Math.hypot(b.vx, b.vy);
      if (sp > VMAX) {
        b.vx *= VMAX / sp;
        b.vy *= VMAX / sp;
      }
      b.x += b.vx * h;
      b.y += b.vy * h;
      let hit = 0;
      if (!ended) {
        const L = b.L;
        if (L > 0 && L - 1 >= inner0 && pushOut(b, S.rings[L - 1].R + ht + b.r, 1)) hit = 1;
        if (L < n) {
          const r = S.rings[L];
          if (ringIn(b, r.R, ht, r.rot, r.gaps, 1, 2600 * h)) {
            hit = 1;
            S.sfx(Math.round((L / n) * 10), 0.1);
          }
          const dx = b.x - CX,
            dy = b.y - CY,
            d = Math.hypot(dx, dy);
          if (d >= r.R + ht + b.r - 0.01) this.pass(S, p, b, r, L, d, dx, dy, add);
        }
      }
      if (wallIn(b, CX, CY, RW, 1)) hit = 1;
      if (hit) kick(b, p.kick);
    }
    if (add.length) for (const c of add) S.balls.push(c);
    if (!ended) {
      let m = n;
      for (const b of S.balls) if (b.L < m) m = b.L;
      if (p.pop)
        for (let i = S.minL; i < m; i++) {
          const r = S.rings[i];
          if (r.alive) {
            r.alive = false;
            this.shatter(S, p, r, 2);
            S.sfx(12, 0.4);
          }
        }
      S.minL = m;
      if (m >= n || S.capHit || t > 70) this.finish(S, p);
    }
    if (S.pops.length && t - S.pops[0].t > 0.45) S.pops.shift();
  },
  pass(S, p, b, r, L, d, dx, dy, add) {
    const ux = dx / d,
      uy = dy / d,
      a = Math.atan2(dy, dx) - r.rot;
    let g = r.gaps[0],
      best = 9;
    for (const q of r.gaps) {
      const e = Math.abs(wrap(a - q.c));
      if (e < best) {
        best = e;
        g = q;
      }
    }
    b.L = L + 1;
    b.c = b.tc = this.ballCol(S, p, b.L);
    const kind = g.g && GATE[g.g],
      want = kind ? kind.add : 0;
    const room = Math.max(0, p.maxBalls - S.balls.length - add.length),
      k = Math.min(want, room);
    if (want > room) S.capHit = true;
    const ev = { id: b.id, ring: L, want, add: k, ids: [b.id], t: S.t };
    S.ev.push(ev);
    r.fl = 1;
    g.fl = S.t;
    if (!kind) {
      S.sfx(4 + Math.round((L / S.n) * 8), 0.2);
      return;
    }
    // parent + k clones side by side along the tangent; velocities fanned around the outward-biased direction
    const tot = k + 1,
      tx = -uy,
      ty = ux,
      v = Math.hypot(b.vx, b.vy) || 1,
      s = Math.max(v, 520);
    let bx = b.vx / v + ux * 0.8,
      by = b.vy / v + uy * 0.8;
    const bl = Math.hypot(bx, by) || 1;
    bx /= bl;
    by /= bl;
    const ba = Math.atan2(by, bx),
      fan = Math.min(0.5, 1.3 / tot);
    const Rmin = r.R + S.ht + b.r + 0.5,
      Rmax = Math.max(Rmin, L + 1 < S.n ? S.rings[L + 1].R - S.ht - b.r - 1 : RW - b.r - 1);
    const x0 = b.x,
      y0 = b.y,
      grp = [b];
    for (let j = 0; j < tot; j++) {
      const o = j - (tot - 1) / 2,
        q = j === 0 ? b : { r: b.r, c: b.c, tc: b.c, tr: [], L: b.L, id: S.nid++ };
      const x = x0 + tx * o * b.r * 2.3,
        y = y0 + ty * o * b.r * 2.3,
        dd = Math.hypot(x - CX, y - CY) || 1,
        rd = clamp(dd, Rmin, Rmax);
      q.x = CX + ((x - CX) * rd) / dd;
      q.y = CY + ((y - CY) * rd) / dd;
      const va = ba + o * fan;
      q.vx = Math.cos(va) * s;
      q.vy = Math.sin(va) * s;
      if (j) {
        add.push(q);
        ev.ids.push(q.id);
        grp.push(q);
      }
    }
    if (S.grp.length < 400) S.grp.push({ t: S.t, bs: grp });
    const t = S.t;
    S.bump = t;
    S.bumpC = b.c;
    if (S.pops.length < 70) S.pops.push({ x: x0, y: y0, t, c: S.gcol[g.g], r: b.r * (1.2 + 0.4 * tot) });
    if (S.parts.length < 900) burst(S, x0, y0, 3 + 2 * k, S.gcol[g.g], 320, 6, 0.45);
    S.sfx(5 + Math.round((L / S.n) * 10), 0.3);
  },
  done(S) {
    return !!S.end;
  },
  count(S) {
    return tr(S.end ? 'Total: {n} balls' : 'Balls: {n}', { n: S.balls.length });
  },
};
