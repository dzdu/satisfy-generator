/* Mode: string art.
   Nails on a frame, one thread wound from nail to nail, drawn progressively (the needle is the bright end).
   Variants:
   - table: N nails on a polygon frame; thread k joins nail k to nail k·m (mod N). When the winding is done the
     multiplier m slowly drifts, so the envelope morphs (cardioid → nephroid → ...).
   - curves: a square frame; parabolic "curve stitching" between pairs of sides, layer by layer.
   - harmonograph: two damped pendulums per axis draw one continuous decaying line.
   Everything is lines; there are no balls. */
import { CX, CY, R_, S_, TAU, clamp, pal, palOpts, register, rnd, rr } from '../core/index.js';
import { t as tr } from '../i18n/i18n.js';

// point at parameter u∈[0,1) along a regular polygon with `sides` sides (sides < 3 = circle), radius R
function frame(u, sides, R, rot) {
  if (sides < 3) {
    const a = rot + u * TAU;
    return [CX + Math.cos(a) * R, CY + Math.sin(a) * R];
  }
  const f = u * sides,
    k = Math.floor(f),
    t = f - k,
    a1 = rot + (k * TAU) / sides,
    a2 = rot + ((k + 1) * TAU) / sides;
  return [CX + (Math.cos(a1) * (1 - t) + Math.cos(a2) * t) * R, CY + (Math.sin(a1) * (1 - t) + Math.sin(a2) * t) * R];
}

const E = {
  params: [
    R_('nails', 'Nails', 60, 360, 10),
    R_('mult', 'Multiplier', 2, 9, 1),
    S_('sides', 'Frame', [
      ['3', 'Triangle'],
      ['4', 'Square'],
      ['6', 'Hexagon'],
      ['0', 'Round'],
    ]),
    R_('speed', 'Winding speed', 5, 400, 1),
    R_('morph', 'Morph, multiplier change', 0, 3, 0.25),
    S_('pal', 'Palette', palOpts),
    R_('width', 'Thread width', 1, 5, 0.5),
    R_('layers', 'Layers', 1, 6, 1),
  ],
  init(S, p) {
    S.segs = [];
    S.k = 0;
    S.acc2 = 0;
    S.phase = 'wind';
    S.mt = 0;
    S.endT = 0;
    if (p.v === 'table') {
      S.N = p.nails;
      S.rot = -Math.PI / 2 + (+p.sides === 4 ? Math.PI / 4 : 0);
      S.R = +p.sides === 3 ? 520 : 470;
      S.nail = (i) => frame((((i % S.N) + S.N) % S.N) / S.N, +p.sides, S.R, S.rot);
      for (let i = 0; i < S.N; i++) S.segs.push([i, i * p.mult]);
    } else if (p.v === 'curves') {
      // square frame, n nails per side; each layer stitches two adjacent sides (corner) with a hue of its own
      const n = Math.round(p.nails / 8),
        A = 440,
        sides = [
          [
            [-A, -A],
            [A, -A],
          ],
          [
            [A, -A],
            [A, A],
          ],
          [
            [A, A],
            [-A, A],
          ],
          [
            [-A, A],
            [-A, -A],
          ],
        ];
      const P = (s, t) => [
        CX + sides[s][0][0] + (sides[s][1][0] - sides[s][0][0]) * t,
        CY + sides[s][0][1] + (sides[s][1][1] - sides[s][0][1]) * t,
      ];
      S.lines = [];
      const L = p.layers;
      for (let l = 0; l < L; l++) {
        const s = l % 4,
          s2 = (s + 1 + (l >= 4 ? 1 : 0)) % 4,
          c = pal(p.pal, L > 1 ? l / (L - 1) : 0.5);
        for (let i = 0; i <= n; i++) {
          const t = i / n;
          S.lines.push([P(s, t), P(s2, t), c]);
        }
      }
      S.nailPts = [];
      for (let s = 0; s < 4; s++) for (let i = 0; i < n; i++) S.nailPts.push(P(s, i / n));
    } else {
      // harmonograph: x and y are sums of two damped sines; total ~ `nails`·40 points
      const f = [rr(1.98, 2.02), rr(2.98, 3.02), rr(0.99, 1.01), rr(1.98, 2.02)].map((v) => v * (rnd() < 0.5 ? 1 : 1));
      const ph = [rr(0, TAU), rr(0, TAU), rr(0, TAU), rr(0, TAU)],
        d = [rr(0.004, 0.009), rr(0.004, 0.009), rr(0.004, 0.009), rr(0.004, 0.009)];
      S.pts = [];
      const n = p.nails * 40;
      for (let i = 0; i < n; i++) {
        const t = i * 0.05;
        const x = Math.sin(t * f[0] + ph[0]) * Math.exp(-d[0] * t) + Math.sin(t * f[1] + ph[1]) * Math.exp(-d[1] * t);
        const y = Math.sin(t * f[2] + ph[2]) * Math.exp(-d[2] * t) + Math.sin(t * f[3] + ph[3]) * Math.exp(-d[3] * t);
        S.pts.push([CX + x * 240, CY + y * 380]);
      }
    }
    S.total = p.v === 'table' ? S.segs.length : p.v === 'curves' ? S.lines.length : S.pts.length;
  },
  step(S, p, h) {
    if (S.phase === 'wind') {
      const rate = p.v === 'harmo' ? p.speed * 25 : p.speed;
      S.acc2 += h * rate;
      while (S.acc2 >= 1 && S.k < S.total) {
        S.acc2 -= 1;
        S.k++;
        if (p.v !== 'harmo' || S.k % 25 === 0) S.sfx(((p.v === 'harmo' ? S.k / 25 : S.k) * 5) % 16, 0.035);
      }
      if (S.k >= S.total) {
        S.phase = p.v === 'table' && p.morph > 0 ? 'morph' : 'end';
        S.sfx(15, 0.1);
      }
    } else if (S.phase === 'morph') {
      S.mt += h / 12; // 12 s morph
      const m = p.mult + (p.morph * (1 - Math.cos(Math.min(1, S.mt) * Math.PI))) / 2;
      for (let i = 0; i < S.N; i++) S.segs[i][1] = i * m;
      if (((S.mt * 40) | 0) !== (((S.mt - h / 12) * 40) | 0)) S.sfx(((S.mt * 40) | 0) % 16, 0.03);
      if (S.mt >= 1) S.phase = 'end';
    } else S.endT += h;
  },
  done: (S) => S.phase === 'end' && S.endT > 1.5,
  count(S) {
    return tr('Threads: {n}', { n: S.k });
  },
  draw(c, S, p) {
    c.lineCap = 'round';
    c.lineWidth = p.width;
    if (p.v === 'table') {
      const N = S.N,
        at = (v) => {
          const f = ((v % N) + N) % N,
            i = Math.floor(f),
            t = f - i,
            a = S.nail(i),
            b = S.nail(i + 1);
          return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
        };
      c.globalAlpha = 0.85;
      for (let i = 0; i < S.k; i++) {
        const [a, b] = S.segs[i],
          A = S.nail(a),
          B = at(b);
        c.strokeStyle = pal(p.pal, i / N);
        c.beginPath();
        c.moveTo(A[0], A[1]);
        c.lineTo(B[0], B[1]);
        c.stroke();
      }
      c.globalAlpha = 1;
      c.fillStyle = 'rgba(255,255,255,.75)';
      for (let i = 0; i < N; i++) {
        const [x, y] = S.nail(i);
        c.fillRect(x - 2.5, y - 2.5, 5, 5);
      }
      if (S.phase === 'wind' && S.k > 0) {
        const B = at(S.segs[S.k - 1][1]);
        c.fillStyle = '#fff';
        c.fillRect(B[0] - 6, B[1] - 6, 12, 12);
      }
    } else if (p.v === 'curves') {
      c.globalAlpha = 0.9;
      for (let i = 0; i < S.k; i++) {
        const [a, b, col] = S.lines[i];
        c.strokeStyle = col;
        c.beginPath();
        c.moveTo(a[0], a[1]);
        c.lineTo(b[0], b[1]);
        c.stroke();
      }
      c.globalAlpha = 1;
      c.fillStyle = 'rgba(255,255,255,.75)';
      for (const [x, y] of S.nailPts) c.fillRect(x - 2.5, y - 2.5, 5, 5);
    } else {
      const n = Math.min(S.k, S.pts.length),
        seg = 400;
      for (let s = 0; s < n - 1; s += seg) {
        c.strokeStyle = pal(p.pal, s / S.pts.length);
        c.globalAlpha = 0.9;
        c.beginPath();
        c.moveTo(S.pts[s][0], S.pts[s][1]);
        for (let i = s + 1; i <= Math.min(n - 1, s + seg); i++) c.lineTo(S.pts[i][0], S.pts[i][1]);
        c.stroke();
      }
      c.globalAlpha = 1;
      if (S.phase === 'wind' && n > 0) {
        const [x, y] = S.pts[n - 1];
        c.fillStyle = '#fff';
        c.fillRect(x - 6, y - 6, 12, 12);
      }
    }
  },
};
E.randomize = (card, rng) => {
  const R = (a, b, s = 1) => Math.round((a + (b - a) * rng()) / s) * s,
    pick = (a) => a[Math.floor(rng() * a.length)];
  const p = { ...card.def };
  p.pal = pick(['sunset', 'rainbow', 'lime', 'ice', 'candy']);
  if (p.v === 'table') {
    p.nails = R(120, 300, 10);
    p.mult = R(2, 7);
    p.sides = pick(['3', '4', '6', '0']);
    p.speed = Math.round(p.nails / R(8, 14));
    p.morph = R(0.5, 2, 0.25);
    p.width = R(1, 2, 0.5);
  } else if (p.v === 'curves') {
    p.nails = R(160, 320, 10);
    p.layers = R(2, 6);
    p.speed = Math.round(((Math.round(p.nails / 8) + 1) * p.layers) / R(14, 22));
    p.width = R(1.5, 3, 0.5);
  } else {
    p.nails = R(120, 260, 10);
    p.speed = R(10, 20);
    p.width = R(1.5, 3, 0.5);
  }
  p.speed = clamp(p.speed, 5, 400);
  return p;
};
const base = { nails: 200, mult: 2, sides: '0', speed: 18, morph: 1, pal: 'rainbow', width: 1.5, layers: 4 };
register('strings', E, [
  {
    id: 'strings',
    title: 'Multiply by two',
    name: 'Times Table',
    desc: 'A thread joins every nail k to nail 2k: a heart-like curve appears, then the multiplier drifts and the shape morphs.',
    thumb: 10,
    def: { ...base, v: 'table' },
  },
  {
    id: 'stringcurves',
    title: 'Straight lines, curved shapes',
    name: 'Curve Stitching',
    desc: 'Only straight threads between the sides of a square, yet smooth curves appear, layer by layer.',
    thumb: 10,
    def: { ...base, v: 'curves', nails: 240, speed: 12, layers: 6, width: 2, pal: 'sunset' },
  },
  {
    id: 'harmonograph',
    title: 'One line, never repeats',
    name: 'Harmonograph',
    desc: 'Two fading pendulums steer one pen: a single line winds into a delicate pattern.',
    thumb: 10,
    def: { ...base, v: 'harmo', nails: 180, speed: 14, width: 2, pal: 'ice' },
  },
]);
