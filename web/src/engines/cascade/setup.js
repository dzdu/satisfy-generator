/* cascade: scene construction. */
import { CX, CY, D, TAU, clamp, pal, rnd, rr, wrap } from '../../core/index.js';
import { RW, GATE } from './helpers.js';

export default {
  init(S, p) {
    const n = Math.max(1, p.rings | 0),
      s0 = 1 - p.breath,
      s1 = 1 + p.breath;
    const fMax = p.mode === 'x3' ? 3 : p.mode === 'gates' ? (p.gaps > 1 ? 4 : 3) : 2; // size balls for the count that can really appear
    const cap = Math.max(1, Math.min(p.maxBalls, p.balls * fMax ** n));
    const rT = Math.min(p.ballR, 7);
    let th = p.th,
      ir,
      or,
      sp;
    for (let k = 0; k < 40; k++) {
      // shrink thickness / inner radius until every annulus fits a ball
      const ht = th / 2,
        spMin = (th + 16) / s0;
      or = Math.min(p.outerR, (RW - 30 - ht) / s1, (Math.sqrt(Math.max(0, RW * RW - (cap * rT * rT) / 0.4)) - ht) / s1); // leave room outside for every ball
      ir = Math.max(ht + 26, Math.min(p.innerR, or - (n - 1) * spMin));
      sp = n > 1 ? (or - ir) / (n - 1) : 0;
      if (n === 1 || sp >= spMin || th <= 4) break;
      th = Math.max(4, th - 1);
    }
    const ht = th / 2,
      outer = or * s1 + ht;
    let br = Math.min(
      p.ballR,
      ir * s0 - ht - 4,
      Math.sqrt((0.4 * (RW * RW - outer * outer)) / cap),
      (RW - outer) / 2 - 3,
    );
    if (n > 1) br = Math.min(br, (sp * s0 - th) / 2 - 3);
    br = Math.max(3.5, br);
    S.th = th;
    S.ht = ht;
    S.br = br;
    S.n = n;
    S.sc = 1;
    S.rings = [];
    S.nid = 0;
    S.ev = [];
    S.pops = [];
    S.grp = [];
    S.minL = 0;
    S.end = 0;
    S.flash = 0;
    S.bump = -9;
    S.bumpC = '#fff';
    S.gcol = {
      ...Object.fromEntries(Object.entries(GATE).map(([k, v]) => [k, v.col])),
      ...(p.mode === 'x2' ? { x2: '#ffffff' } : {}),
    };
    S.capHit = false;
    for (let i = 0; i < n; i++) {
      const R0 = ir + sp * i,
        gaps = [],
        k = p.gaps;
      const hMin = (1.5 * br + ht) / (R0 * s0),
        hMax = (TAU / k) * 0.38;
      const h = clamp((p.gap * D) / 2, Math.min(hMin, hMax), hMax);
      const kinds = [];
      for (let j = 0; j < k; j++) {
        if (p.mode === 'x3') kinds.push('x3');
        else if (p.mode !== 'gates') kinds.push('x2');
        else if (j === 0) kinds.push(rnd() < 0.55 ? 'x2' : 'x3');
        else {
          const u = rnd(),
            blank = kinds.includes(null);
          kinds.push(u < 0.38 && !blank ? null : u < 0.66 ? 'x2' : u < 0.88 ? 'x3' : 'p5');
        }
      }
      if (p.mode === 'gates')
        for (let j = k - 1; j > 0; j--) {
          const q = (rnd() * (j + 1)) | 0;
          [kinds[j], kinds[q]] = [kinds[q], kinds[j]];
        }
      for (let j = 0; j < k; j++)
        gaps.push({ c: i * p.shift * D + (j * TAU) / k - Math.PI / 2 + (p.shift ? 0 : rr(-0.6, 0.6)), h, g: kinds[j] });
      S.rings.push({
        R0,
        R: R0,
        rot: 0,
        w: p.spin * (p.alt && i % 2 ? -1 : 1) * (1 + i * 0.04),
        gaps,
        alive: true,
        fl: 0,
        c: pal(p.palette, n > 1 ? i / (n - 1) : 0.5),
      });
    }
    for (let k = 0; k < p.balls; k++) {
      const a = rnd() * TAU,
        o = p.balls > 1 ? br * 1.3 : 0;
      S.balls.push({
        x: CX + Math.cos(a) * o,
        y: CY + Math.sin(a) * o,
        r: br,
        vx: Math.cos(a) * 300,
        vy: Math.sin(a) * 300 - 200,
        c: '#fbf7ee',
        tr: [],
        L: 0,
        id: S.nid++,
      });
    }
    S.n0 = S.balls.length;
  },
  ballCol(S, p, L) {
    return L === 0 ? '#fbf7ee' : S.rings[L - 1].c;
  },
  finish(S, p) {
    if (S.end) return;
    S.end = S.t;
    S.flash = 1;
    S.sfx(15, 0.8);
    for (const b of S.balls) {
      // final blast: every ball is flung outward
      const dx = b.x - CX,
        dy = b.y - CY,
        d = Math.hypot(dx, dy) || 1,
        s = rr(500, 900);
      b.vx += (dx / d) * s;
      b.vy += (dy / d) * s - 300;
    }
    for (const r of S.rings)
      if (r.alive) {
        r.alive = false;
        this.shatter(S, p, r, 3);
      }
  },
  shatter(S, p, r, per) {
    const k = clamp(Math.round(r.R / 16), 10, 34);
    for (let i = 0; i < k; i++) {
      if (S.parts.length > 1600) return;
      const a = (i / k) * TAU,
        la = a - r.rot;
      if (r.gaps.some((g) => Math.abs(wrap(la - g.c)) < g.h)) continue;
      const x = CX + Math.cos(a) * r.R,
        y = CY + Math.sin(a) * r.R;
      for (let q = 0; q < per; q++) {
        const s = rr(120, 520);
        S.parts.push({
          x: x + rr(-5, 5),
          y: y + rr(-5, 5),
          vx: Math.cos(a) * s + rr(-140, 140),
          vy: Math.sin(a) * s + rr(-260, 40),
          c: r.c,
          s: Math.max(4, S.th * rr(0.6, 1.1)),
          l: rr(0.8, 1.6),
          m: 1.6,
        });
      }
    }
  },
};
