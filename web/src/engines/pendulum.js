/* Mode: pendulum wave.
   N pendulums whose frequencies are chosen so that pendulum k makes (K + k) swings per cycle T: they start in
   line, drift into travelling waves, scramble, and line up again exactly at t = T (that is where the run ends).
   Motion is the exact small-angle solution θ = A·cos(ωt) (no integration error, so the realignment is perfect).
   A soft tick plays when a pendulum turns at the end of its swing, pitch by index, so the pattern is audible.
   Variants: side view (rods + square bobs), snake (rows of bars sliding sideways, seen from below),
   flower (arms around a centre change length; their tips form a morphing star polygon). No balls, no circles. */
import { CX, CY, C_, R_, S_, TAU, clamp, pal, palOpts, register } from '../core/index.js';
import { t as tr } from '../i18n/i18n.js';

const E = {
  params: [
    R_('n', 'Pendulums', 8, 40, 1),
    R_('cycle', 'Realign after, s', 15, 60, 1),
    R_('base', 'Swings of the slowest', 8, 30, 1),
    R_('amp', 'Swing size', 0.3, 1, 0.05),
    S_('pal', 'Palette', palOpts),
    C_('trace', 'Trace'),
    C_('links', 'Connect the bobs'),
    R_('bob', 'Bob size', 10, 50, 1),
  ],
  init(S, p) {
    S.P = [];
    for (let k = 0; k < p.n; k++)
      S.P.push({ w: (TAU * (p.base + k)) / p.cycle, c: pal(p.pal, k / Math.max(1, p.n - 1)), s: 1, tr: [] });
    S.endT = 0;
  },
  step(S, p, h) {
    for (let k = 0; k < S.P.length; k++) {
      const o = S.P[k],
        s = Math.sign(Math.sin(o.w * S.t)) || 1;
      if (s !== o.s) {
        o.s = s;
        S.sfx(k % 16, 0.045);
      }
    }
    if (S.t >= p.cycle) S.endT += h;
  },
  done: (S) => S.t >= S.p.cycle + 1.2,
  count(S, p) {
    return tr('Realign in {s} s', { s: Math.max(0, Math.ceil(p.cycle - S.t)) });
  },
  pos(S, p, k, t) {
    return p.amp * Math.cos(S.P[k].w * Math.min(t, p.cycle));
  },
  draw(c, S, p) {
    const n = S.P.length,
      t = S.t;
    c.lineCap = 'round';
    c.lineJoin = 'round';
    if (p.v === 'side') {
      // pivots along a bar at the top, rods of equal drawn length (period is encoded in the motion, not the drawing)
      // rod length ∝ 1/ω² like real pendulums (the slowest is the longest), rescaled to fit; constant sideways swing
      const top = CY - 660,
        x0 = CX - 380,
        dx = 760 / Math.max(1, n - 1),
        w0 = S.P[0].w,
        wn = S.P[n - 1].w,
        sw = 150 * p.amp;
      const len = (k) => {
        const q = (w0 / S.P[k].w) ** 2,
          qn = (w0 / wn) ** 2;
        return 520 + ((q - qn) / Math.max(1e-6, 1 - qn)) * 760;
      };
      c.strokeStyle = 'rgba(255,255,255,.35)';
      c.lineWidth = 8;
      c.beginPath();
      c.moveTo(x0 - 40, top);
      c.lineTo(x0 + 760 + 40, top);
      c.stroke();
      const tips = [];
      for (let k = 0; k < n; k++) {
        const L = len(k),
          a = Math.asin(clamp(((E.pos(S, p, k, t) / p.amp) * sw) / L, -1, 1)),
          px = x0 + k * dx,
          bx = px + Math.sin(a) * L,
          by = top + Math.cos(a) * L;
        tips.push([bx, by, S.P[k].c]);
        c.strokeStyle = 'rgba(255,255,255,.18)';
        c.lineWidth = 3;
        c.beginPath();
        c.moveTo(px, top);
        c.lineTo(bx, by);
        c.stroke();
      }
      if (p.links) {
        c.strokeStyle = 'rgba(255,255,255,.5)';
        c.lineWidth = 3;
        c.beginPath();
        tips.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
        c.stroke();
      }
      for (const [x, y, col] of tips) {
        c.save();
        c.translate(x, y);
        c.rotate(Math.PI / 4);
        c.fillStyle = col;
        c.fillRect(-p.bob / 2, -p.bob / 2, p.bob, p.bob);
        c.restore();
      }
    } else if (p.v === 'snake') {
      // seen from below: each pendulum is a horizontal bar sliding left/right; the rows form the snake
      const h = 1400 / n,
        y0 = CY - 700 + h / 2,
        span = 430;
      const xs = [];
      for (let k = 0; k < n; k++) {
        const x = CX + E.pos(S, p, k, t) * span,
          y = y0 + k * h,
          o = S.P[k];
        xs.push([x, y]);
        if (p.trace)
          for (let q = 1; q <= 6; q++) {
            const xq = CX + E.pos(S, p, k, t - q * 0.035) * span;
            c.globalAlpha = 0.12 * (1 - q / 7);
            c.fillStyle = o.c;
            c.fillRect(xq - p.bob * 1.6, y - h * 0.32, p.bob * 3.2, h * 0.64);
          }
        c.globalAlpha = 1;
        c.fillStyle = o.c;
        c.fillRect(x - p.bob * 1.6, y - h * 0.32, p.bob * 3.2, h * 0.64);
      }
      if (p.links) {
        c.strokeStyle = 'rgba(255,255,255,.55)';
        c.lineWidth = 3;
        c.beginPath();
        xs.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
        c.stroke();
      }
      c.strokeStyle = 'rgba(255,255,255,.12)';
      c.lineWidth = 2;
      c.beginPath();
      c.moveTo(CX, CY - 720);
      c.lineTo(CX, CY + 720);
      c.stroke();
    } else {
      // flower: arm k points at angle k/n·2π, its length swings; tips joined into a closed star polygon
      const R0 = 250,
        A = (230 * p.amp) / Math.max(p.amp, 0.3),
        pts = [];
      for (let k = 0; k < n; k++) {
        const a = -Math.PI / 2 + (k * TAU) / n,
          r = R0 + (E.pos(S, p, k, t) / p.amp) * A;
        pts.push([CX + Math.cos(a) * r, CY + Math.sin(a) * r, S.P[k].c]);
      }
      if (p.trace)
        for (let q = 6; q >= 1; q--) {
          c.globalAlpha = 0.1 * (1 - q / 7);
          c.strokeStyle = '#fff';
          c.lineWidth = 3;
          c.beginPath();
          for (let k = 0; k <= n; k++) {
            const kk = k % n,
              a = -Math.PI / 2 + (kk * TAU) / n,
              r = R0 + (E.pos(S, p, kk, t - q * 0.05) / p.amp) * A;
            const x = CX + Math.cos(a) * r,
              y = CY + Math.sin(a) * r;
            k ? c.lineTo(x, y) : c.moveTo(x, y);
          }
          c.stroke();
        }
      c.globalAlpha = 1;
      for (const [x, y, col] of pts) {
        c.strokeStyle = col;
        c.globalAlpha = 0.45;
        c.lineWidth = 4;
        c.beginPath();
        c.moveTo(CX, CY);
        c.lineTo(x, y);
        c.stroke();
      }
      c.globalAlpha = 1;
      if (p.links) {
        c.strokeStyle = 'rgba(255,255,255,.8)';
        c.lineWidth = 4;
        c.beginPath();
        pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
        c.closePath();
        c.stroke();
      }
      for (const [x, y, col] of pts) {
        c.save();
        c.translate(x, y);
        c.rotate(Math.PI / 4);
        c.fillStyle = col;
        const b = p.bob * 0.7;
        c.fillRect(-b / 2, -b / 2, b, b);
        c.restore();
      }
    }
  },
};
E.randomize = (card, rng) => {
  const R = (a, b, s = 1) => Math.round((a + (b - a) * rng()) / s) * s,
    pick = (a) => a[Math.floor(rng() * a.length)];
  const p = { ...card.def };
  p.pal = pick(['sunset', 'rainbow', 'lime', 'ice', 'candy']);
  p.cycle = R(20, 45);
  p.base = R(10, 24);
  p.trace = rng() < 0.7;
  p.links = rng() < 0.6;
  if (p.v === 'side') {
    p.n = R(12, 24);
    p.bob = R(18, 34);
    p.amp = R(0.6, 1, 0.05);
  } else if (p.v === 'snake') {
    p.n = R(18, 36);
    p.bob = R(12, 24);
    p.amp = R(0.6, 1, 0.05);
  } else {
    p.n = R(16, 40);
    p.bob = R(14, 30);
    p.amp = R(0.5, 1, 0.05);
  }
  return p;
};
const base = { n: 18, cycle: 30, base: 15, amp: 0.85, pal: 'rainbow', trace: true, links: false, bob: 26 };
register('pendulum', E, [
  {
    id: 'pendulum',
    title: 'Watch them line up again',
    name: 'Pendulum Wave',
    desc: 'Pendulums with slightly different swings drift into waves and chaos, then line up again perfectly.',
    thumb: 6,
    def: { ...base, v: 'side' },
  },
  {
    id: 'pendulumsnake',
    title: 'The snake that untangles itself',
    name: 'Pendulum Snake',
    desc: 'The same wave seen from below: rows of bars slide side to side, forming snakes, braids and stripes.',
    thumb: 7,
    def: { ...base, v: 'snake', n: 28, bob: 18, links: true, pal: 'candy' },
  },
  {
    id: 'pendulumflower',
    title: 'A star that keeps changing',
    name: 'Pendulum Flower',
    desc: 'Arms around a center stretch and shrink at slightly different speeds, so their tips morph through star shapes.',
    thumb: 4,
    def: { ...base, v: 'flower', n: 30, links: true, pal: 'ice', bob: 20 },
  },
]);
