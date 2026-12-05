/* escape: scene construction. */
import { CX, CY, D, TAU, ball, clamp, pal, pointHit, reflect, rnd, rr, wrap } from '../../core/index.js';
import { MARGIN, gapSep, needSep, hminOf, setGaps } from './helpers.js';

export default {
  init(S, p) {
    const n = clamp(Math.round(p.rings) || 1, 1, 80);
    const ir0 = clamp(p.innerR, 40, 300),
      or = Math.max(clamp(p.outerR, 250, 520), ir0 + (n > 1 ? 4 * n : 0));
    const sp = n > 1 ? (or - ir0) / (n - 1) : 0;
    let th = clamp(p.th, 1, 40);
    if (n > 1) th = Math.max(1, Math.min(th, sp - 1.5));
    const ht = th / 2;
    const br0 = clamp(Math.min(p.ballR, (ir0 - ht) * 0.42), 4, 60),
      grow = clamp(+p.grow || 0, 0, 4);
    const hp0 = Math.round(clamp(+p.hp || 0, 0, 12));
    let k0 = Math.round(clamp(+p.gaps, 0, 4));
    if (!(k0 > 0) && hp0 === 0) k0 = 1;
    S.th = th;
    S.ht = ht;
    S.or = or;
    S.br = br0;
    S.rings = [];
    S.brL = [];
    const mode = ['same', 'alt', 'accel', 'osc'].includes(p.rotMode) ? p.rotMode : 'same';
    S.mode = mode;
    S.sgn = rnd() < 0.5 ? 1 : -1;
    // spiral: turn so that the next ring's gap comes towards the place where the ball just escaped (rhythmic funnel)
    if (p.layout === 'spiral' && p.shift > 0 && mode !== 'alt') S.sgn = -1;
    for (let i = 0; i <= n; i++) S.brL.push(Math.min(60, br0 + grow * i));
    for (let i = 0; i < n; i++) {
      const R = ir0 + sp * i,
        bl = Math.min(S.brL[i], (R - ht) * 0.45);
      S.brL[i] = bl;
      const beta = 2 * Math.asin(Math.min(1, bl / R));
      // gap half-angle: wide enough for the ball (+caps) to fit, at most 40 % of the circle in total,
      // and with several gaps leave room so that the neighbour's gaps can sit in between.
      let k = k0,
        h = 0;
      const hmin = hminOf(bl, ht, R);
      for (; k > 0; k--) {
        const hmax = Math.min((TAU * 0.4) / (2 * k), (Math.PI / k - beta - MARGIN) / 2);
        h = clamp((p.gap * D) / 2, hmin, Math.max(hmin, hmax));
        if (hmin <= hmax || k === 1) break;
      }
      const hp = hp0 ? Math.min(12, Math.round(hp0 + (p.hpUp ? i * Math.max(1, hp0) * 0.34 : 0))) : 0;
      const r = {
        i,
        R,
        rot: 0,
        w: 0,
        beta,
        alive: true,
        hp,
        hp0: hp,
        lastHit: -1,
        pulse: 0,
        bt: 0,
        c: pal(p.palette, n > 1 ? i / (n - 1) : 0.5),
        dir: mode === 'alt' && i % 2 ? -1 : 1,
      };
      setGaps(r, k, h, 0);
      S.rings.push(r);
    }
    // ---- gap layout + repair (no alignment of gaps of rings that turn together) ----
    const lay = p.layout,
      sh = (+p.shift || 0) * D;
    for (let i = 0; i < n; i++) {
      const r = S.rings[i];
      if (!r.gaps.length) continue;
      const P = TAU / r.gaps.length;
      let off = -Math.PI / 2 + rr(-0.3, 0.3);
      if (i > 0) {
        const pr = S.rings[i - 1].off;
        if (lay === 'zigzag') off = pr + P / 2 + (i % 2 ? 1 : -1) * Math.min(P / 6, 22 * D);
        else if (lay === 'random') off = rr(0, TAU);
        else off = pr + sh;
      }
      // search the closest offset that keeps the clearance; if impossible, shrink the gap, then use fewer gaps
      const hmin = hminOf(S.brL[i], ht, r.R);
      let best = off,
        bestBad = Infinity,
        bestK = r.gaps.length,
        bestH = r.gaps[0].h;
      search: for (let k = r.gaps.length; k >= 1; k--) {
        for (
          let hh = k === r.gaps.length ? r.gaps[0].h : Math.min(r.gaps[0].h, (TAU * 0.4) / (2 * k));
          ;
          hh = Math.max(hmin, hh - 2 * D)
        ) {
          for (let t = 0; t < 120; t++) {
            const o = off + (t % 2 ? 1 : -1) * Math.ceil(t / 2) * 3 * D;
            setGaps(r, k, hh, o);
            let bad = 0;
            const q = S.rings[i - (mode === 'alt' ? 2 : 1)];
            if (q && q.gaps.length) bad = needSep(r, q) - gapSep(r, q);
            if (bad < bestBad) {
              bestBad = bad;
              best = o;
              bestK = k;
              bestH = hh;
            }
            if (bad <= 0) break search;
          }
          if (hh <= hmin) break;
        }
      }
      setGaps(r, bestK, bestH, best);
    }
    // oscillation: wave phase limited so neighbours never close the clearance
    let slack = Math.PI;
    for (let i = 1; i < n; i++) {
      const a = S.rings[i],
        b = S.rings[i - 1];
      if (!a.gaps.length || !b.gaps.length) continue;
      slack = Math.min(slack, gapSep(a, b) - needSep(a, b));
    }
    S.oscA = clamp(0.45 + 0.22 * p.spin, 0.3, 1.2);
    S.oscW = 1.3 + 0.35 * p.spin;
    S.oscPh = slack > 0 ? 2 * Math.asin(Math.min(1, (slack * 0.8) / (2 * S.oscA))) : 0;
    // pass depth for each ring: ball centre must reach this radius while inside a gap
    S.thr = S.rings.map((r, i) => {
      const bl = S.brL[i],
        nb = S.brL[i + 1],
        Rn = i + 1 < n ? S.rings[i + 1].R : Infinity;
      return Math.max(r.R - ht - bl + 2, Math.min(r.R - ht, Rn - ht - nb - 1.5));
    });
    S.R0 = S.rings[0].R;
    S.kexp = 0.6;
    S.lvl = 0;
    S.broken = 0;
    S.lastBreak = 0;
    S.log = [];
    S.shards = [];
    S.hits = 0;
    S.kickMin = clamp(+p.kick || 0, 300, 2000);
    S.vmax = Math.max(clamp(+p.vmax || 1800, 600, 3500), S.kickMin * 1.15);
    const nb = Math.min(clamp(Math.round(p.balls) || 1, 1, 8), this.capacity(S));
    for (let k = 0; k < nb; k++) {
      const a = (k / nb) * TAU,
        d = nb > 1 ? Math.min(ir0 * 0.4, S.brL[0] * 1.3) : 0;
      const b = ball(
        CX + Math.cos(a) * d + rr(-3, 3),
        CY + Math.sin(a) * d + rr(-3, 3),
        S.brL[0],
        this.ballCol(p, k / nb),
        Math.min(600, S.vmax * 0.5),
      );
      b.tc = b.c;
      S.balls.push(b);
    }
  },
  /* How many balls fit comfortably inside the current innermost ring. */
  capacity(S) {
    const n = S.rings.length,
      L = Math.min(S.lvl, n - 1),
      R = S.rings[L].R - S.ht,
      br = S.brL[Math.min(S.lvl, n)];
    return Math.max(1, Math.floor(0.3 * (R / br) * (R / br)));
  },
  ballCol(p, t) {
    return p.ballColor === 'palette' ? pal(p.palette, t) : '#fbf7ee';
  },
  /* Rotation of all rings at time S.t */
  spinRings(S, p, h) {
    const n = S.rings.length,
      w0 = S.sgn * p.spin;
    if (S.mode === 'osc') {
      const t = S.t + h,
        A = S.oscA,
        om = S.oscW;
      for (const r of S.rings) {
        const ph = om * t - r.i * S.oscPh;
        r.rot = 0.3 * w0 * t + S.sgn * A * Math.sin(ph);
        r.w = 0.3 * w0 + S.sgn * A * om * Math.cos(ph);
      }
      return;
    }
    const m = S.mode === 'accel' ? 1 + (2.2 * S.broken) / Math.max(1, n) : 1;
    for (const r of S.rings) {
      r.w = w0 * m * r.dir;
      r.rot += r.w * h;
    }
  },
  /* Collision of a ball with ring r, ball assumed inside. 0 = no bounce, 1 = solid, 2 = gap edge. */
  hitRing(b, r, ht, kn) {
    const dx = b.x - CX,
      dy = b.y - CY,
      d = Math.hypot(dx, dy) || 1e-6;
    if (d + b.r <= r.R - ht) return 0;
    const a = Math.atan2(dy, dx) - r.rot;
    for (const g of r.gaps)
      if (Math.abs(wrap(a - g.c)) < g.h) {
        let hit = 0;
        for (const s of [-1, 1]) {
          const ea = g.c + s * g.h + r.rot;
          if (pointHit(b, CX + Math.cos(ea) * r.R, CY + Math.sin(ea) * r.R, ht, 1)) hit = 2;
        }
        return hit;
      }
    // solid part: always push back inside (no tunnelling possible)
    const ux = dx / d,
      uy = dy / d,
      td = r.R - ht - b.r;
    b.x = CX + ux * td;
    b.y = CY + uy * td;
    const vn = b.vx * ux + b.vy * uy;
    if (vn <= 0) return 0;
    reflect(b, -ux, -uy, 1);
    // drag along the rotating surface a little (makes the ball roll with the ring)
    const tx = -uy,
      ty = ux,
      vt = b.vx * tx + b.vy * ty,
      dv = (r.w * r.R - vt) * 0.1;
    b.vx += tx * dv;
    b.vy += ty * dv;
    // the bounce always leaves the wall with a real inward speed: no endless sliding/orbiting along the ring
    const vin = -(b.vx * ux + b.vy * uy);
    if (vin < kn) {
      b.vx -= ux * (kn - vin);
      b.vy -= uy * (kn - vin);
    }
    return 1;
  },
  inGap(r, x, y) {
    const a = Math.atan2(y - CY, x - CX) - r.rot;
    for (const g of r.gaps) if (Math.abs(wrap(a - g.c)) < g.h) return true;
    return false;
  },
};
