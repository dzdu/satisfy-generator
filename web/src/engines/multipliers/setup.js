/* multipliers: scene construction. */
import { CX, CY, TAU, burst, clamp, pal, rnd, rr, wrap } from '../../core/index.js';
import { RIM, BALL_COL, RA, AR } from './helpers.js';

export default {
  interp: true,
  init(S, p) {
    const n = clamp(p.arcs | 0, 2, 8),
      Rmax = 430,
      R0 = n > 5 ? 56 : 66,
      sp = (Rmax - R0) / (n - 1),
      th = 6;
    const cr = Math.max(14, Math.min(p.coinR, sp / 2 - 2));
    const r = Math.max(5, Math.min(p.ballR, (sp - th - cr) / 2 - 3, (sp - th) / 2 - 4));
    S.br = r;
    S.cr = cr;
    S.th = th;
    S.log = [];
    S.fx = [];
    S.pend = 0;
    S.capped = false;
    S.capT = 0;
    S.flash = 0;
    S.endT = 0;
    const ph0 = rr(0, TAU);
    S.arcs = [];
    for (let i = 0; i < n; i++) {
      const R = R0 + sp * i,
        sg = p.spinMode === 'same' ? 1 : i % 2 ? -1 : 1;
      let hw = 0,
        hc = Math.PI / 2;
      const hole = p.hole > 0 ? p.hole : p.spinMode === 'swing' || !(p.spin > 0) ? 16 : 0; // swinging/static rings need a hole
      if (hole > 0) {
        hw = Math.max((hole * Math.PI) / 360, Math.asin(Math.min(0.95, (1.35 * r) / R)));
        hc = Math.PI / 2 + (i % 2 ? 1 : -1) * Math.min(0.55, Math.PI / 2 - hw - 0.25) * (i ? 1 : 0);
      }
      S.arcs.push({ i, R, hw, hc, sg, k: 1 + i * 0.09, ph: ph0 + i * 0.8, rot: 0, w: 0, f: 0 });
    }
    this.swing(S, p, 0);
    // coins: on arcs big enough, on the solid lower half, away from holes and from each other
    S.coins = [];
    const vMin = Math.min(p.vMin, p.vMax),
      vMax = Math.max(p.vMin, p.vMax),
      ok = S.arcs.filter((a) => a.R >= cr * 2.3);
    for (let tries = 0; S.coins.length < Math.min(14, p.coins | 0) && tries < 2000 && ok.length; tries++) {
      // the first coin sits at the bottom between the outer ring and the arena wall: every ball that leaves the rings rolls into it
      const first = !S.coins.length && tries < 200,
        a = first ? S.arcs[n - 1] : ok[(rnd() * ok.length) | 0],
        m = (cr + 6) / a.R,
        up = S.arcs[a.i - 1];
      // static rings: prefer spots right under the hole of the ring above, where falling balls land
      const la = first
        ? Math.PI / 2 + rr(-0.3, 0.3)
        : up && up.hw && !p.spin && tries < 600 && rnd() < 0.7
          ? up.hc + rr(-0.15, 0.15)
          : rr(m + 0.05, Math.PI - m - 0.05);
      if (la < m + 0.05 || la > Math.PI - m - 0.05) continue;
      if (a.hw && Math.abs(la - a.hc) < a.hw + m + 0.05) continue;
      const pos = (c) => [Math.cos(c.la + c.a.rot) * c.a.R, Math.sin(c.la + c.a.rot) * c.a.R];
      const c = {
        id: S.coins.length,
        a,
        la,
        la0: la,
        ro: first ? Math.max(0, AR - a.R - cr - 2) : 0,
        v: vMin + ((rnd() * (vMax - vMin + 1)) | 0),
        f: 0,
        A: p.coinMove === 'slide' && !first ? Math.min(0.6, la - m, Math.PI - m - la) : 0,
        sw: rr(0.7, 1.3) * (rnd() < 0.5 ? -1 : 1),
        sph: rr(0, TAU),
      };
      const [x, y] = pos(c);
      // no two coins may ever touch (coins on neighbouring arcs keep a different angle)
      if (
        S.coins.some((o) => {
          const [ox, oy] = pos(o);
          const da = Math.abs(o.la - la),
            gap = o.A + c.A;
          return (
            Math.hypot(ox - x, oy - y) < 2 * cr + 8 ||
            (o.a === a && da < (2 * cr + 8) / a.R + gap) ||
            (Math.abs(o.a.i - a.i) === 1 && da < (2 * cr + 2 * r + 12) / Math.min(a.R, o.a.R) + gap)
          );
        })
      )
        continue;
      S.coins.push(c);
    }
    S.coins.forEach((c, i) => (c.id = i));
    S.ng = Math.max(1, S.coins.length);
    S.capLim = Math.floor((0.45 * Math.PI * AR * AR) / (2 * Math.sqrt(3) * r * r));
    S.cap = Math.max(1, Math.min(p.maxBalls | 0, S.capLim));
    // launcher on the left or right rim, a bit above the centre; the run starts with exactly one ball shot from it
    const dir = p.side === 'right' ? 1 : p.side === 'left' ? -1 : rnd() < 0.5 ? -1 : 1,
      la = dir > 0 ? -0.42 : Math.PI + 0.42;
    S.lch = { dir, x: CX + Math.cos(la) * RA, y: CY + Math.sin(la) * RA, a: dir > 0 ? Math.PI + 0.62 : -0.62, f: 1 };
    this.shoot(S, p, this.mk(S, p, r, 0, 0));
  },
  mk(S, p, r, gen, mask) {
    const b = {
      x: CX,
      y: CY - AR + r + 6,
      r,
      vx: 0,
      vy: 0,
      tr: [],
      gen,
      mask,
      lv: -1,
      lt: 0,
      plv: -1,
      cj: rnd() * 0.25,
      c: '',
    };
    this.recolor(S, p, b);
    S.balls.push(b);
    return b;
  },
  recolor(S, p, b) {
    b.c = p.ballCol === 'gen' ? pal(p.palette, (b.gen * 0.27 + b.cj) % 1) : BALL_COL[p.ballCol] || BALL_COL.red;
  },
  /* fire a ball from the side launcher on a clear arc into the rings */
  shoot(S, p, b) {
    const L = S.lch,
      a = L.a + (S.redrop ? rr(-0.22, 0.22) : rr(-0.05, 0.05)),
      sp =
        p.shot *
        Math.sqrt(p.grav / 1100) *
        (S.redrop ? rr(0.8, 1.05) : rr(0.97, 1.03)) /* same arc shape at any gravity */,
      ux = CX - L.x,
      uy = CY - L.y,
      ul = Math.hypot(ux, uy);
    b.x = L.x + (ux / ul) * (b.r + 12);
    b.y = L.y + (uy / ul) * (b.r + 12);
    b.vx = Math.cos(a) * sp;
    b.vy = Math.sin(a) * sp;
    b.lv = -1;
    b.plv = -1;
    b.lt = 0;
    b.tr.length = 0;
    b.shot = 0.5;
    L.f = 1;
    S.sfx(9, 0.25);
    if (S.parts.length < 1500) burst(S, b.x, b.y, 10, '#ffffff', 420, 7, 0.45);
  },
  swing(S, p, t) {
    for (const a of S.arcs) {
      if (p.spinMode === 'swing') {
        const q = a.k * p.spin * 1.6 * t + a.ph;
        a.rot = 0.7 * Math.sin(q);
        a.w = 0.7 * a.k * p.spin * 1.6 * Math.cos(q);
      } else {
        a.w = a.sg * a.k * p.spin;
        a.rot = a.w * t;
      }
    }
  },
  coinPos(S, p, c) {
    const la = c.A ? c.la0 + c.A * Math.sin(S.t * c.sw * 1.3 + c.sph) : c.la0,
      ang = la + c.a.rot;
    c.la = la;
    const rad = c.a.R + c.ro;
    c.x = CX + Math.cos(ang) * rad;
    c.y = CY + Math.sin(ang) * rad;
    const lw = c.A ? c.A * c.sw * 1.3 * Math.cos(S.t * c.sw * 1.3 + c.sph) : 0,
      om = c.a.w + lw;
    c.vx = -om * rad * Math.sin(ang);
    c.vy = om * rad * Math.cos(ang);
  },
  region(S, d) {
    let lv = 0;
    while (lv < S.arcs.length && d > S.arcs[lv].R) lv++;
    return lv;
  },
  /* solid part of a ring: its lower half (local angles 0..π) minus the hole; x widens the hole for a ball stuck too long */
  isSolid(a, la, x) {
    return la >= 0 && la <= Math.PI && Math.abs(wrap(la - a.hc)) >= a.hw + (x || 0);
  },
  stuckX: (b) => Math.min(0.4, Math.max(0, b.lt - 5) * 0.05),
  fire(S, p, c) {
    const want = c.v - 1,
      room = Math.max(0, S.cap - S.balls.length - S.pend),
      n = Math.min(want, room);
    S.pend += n;
    if (S.log.length < 20000) S.log.push({ before: S.balls.length + S.pend - n, want, n, cap: S.cap, v: c.v });
    c.f = 1;
    if (S.fx.length < 40) S.fx.push({ x: c.x, y: c.y, t: 0, k: Math.min(1.8, 0.8 + c.v * 0.1) });
    if (S.parts.length < 1500) burst(S, c.x, c.y, 6 + Math.min(n, 12), RIM, 380, 8, 0.55);
    S.sfx(3 + Math.min(12, c.v), 0.2);
    if (S.balls.length + S.pend >= S.cap && !S.capped) {
      S.capped = true;
      S.flash = 1;
      S.sfx(15, 0.3);
    }
    return n;
  },
};
