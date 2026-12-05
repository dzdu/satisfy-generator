/* Mode: sand.
   Falling-sand cellular automaton on a grid of CELL-px cells (no balls): every grain falls straight down,
   otherwise slides diagonally; walls are static cells. Updated at a fixed SAND_HZ independent of the
   physics step, rendered through a tiny ImageData scaled up with smoothing off (crisp pixels).
   Variants: hourglass (pre-filled striped top bulb pours through a neck), layers (nozzles sweep across a jar,
   colour drifts so the pile becomes wavy strata), pegs (a Galton board: one stream through a peg lattice into bins). */
import { R_, S_, W, clamp, pal, palOpts, register, rnd, rr } from '../core/index.js';
import { t as tr } from '../i18n/i18n.js';

const SAND_HZ = 60,
  Y0 = 250,
  GW = 900,
  GH = 1500;
const WALL = 1,
  FALL = 5; // max cells a free-falling grain drops per sweep (thin, fast streams)

function hsl2rgb(h, s, l) {
  s /= 100;
  l /= 100;
  const k = (n) => (n + h / 30) % 12,
    a = s * Math.min(l, 1 - l);
  const f = (n) => l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1));
  return [Math.round(f(0) * 255), Math.round(f(8) * 255), Math.round(f(4) * 255)];
}
// palette colour t∈[0,1] as packed ABGR (little-endian ImageData word), with a little per-grain brightness jitter
const cache = {};
function col(palK, t, j) {
  const key = palK + ((t * 200) | 0) + ':' + j;
  if (cache[key]) return cache[key];
  const m = /hsl\(([-\d.]+),([\d.]+)%,([\d.]+)%\)/.exec(pal(palK, t));
  const [r, g, b] = hsl2rgb(+m[1], +m[2], clamp(+m[3] + (j - 1) * 6, 10, 92));
  return (cache[key] = ((255 << 24) | (b << 16) | (g << 8) | r) >>> 0);
}

const E = {
  params: [
    R_('cell', 'Grain size, px', 4, 10, 1),
    R_('rate', 'Pour rate', 1, 10, 1),
    R_('fill', 'How much sand, %', 20, 70, 1),
    S_('pal', 'Palette', palOpts),
    R_('bands', 'Color bands', 2, 14, 1),
    R_('speed', 'Fall speed', 1, 4, 1),
    R_('neck', 'Neck / nozzle width', 1, 8, 1),
    R_('nozzles', 'Nozzles', 1, 5, 1),
  ],
  init(S, p) {
    const c = (S.cell = p.cell),
      gw = (S.gw = Math.floor(GW / c)),
      gh = (S.gh = Math.floor(GH / c));
    S.ox = (W - gw * c) / 2;
    S.oy = Y0 + (GH - gh * c) / 2;
    S.g = new Uint32Array(gw * gh);
    S.k = new Uint8Array(gw * gh); // colour / kind (0 empty, 1 wall, 2 sand)
    S.v = p.v;
    S.acc2 = 0;
    S.moved = 1;
    S.poured = 0;
    S.tick = 0;
    S.calm = 0;
    S.lastBand = -1;
    const wall = (x, y) => {
      if (x >= 0 && y >= 0 && x < gw && y < gh) {
        S.k[x + y * gw] = WALL;
        S.g[x + y * gw] = 0xff3a3542;
      }
    };
    if (p.v === 'hour') {
      // two triangular-ish bulbs joined by a neck in the middle
      const mid = gh >> 1,
        nh = Math.max(1, p.neck);
      for (let y = 0; y < gh; y++) {
        const d = Math.abs(y - mid) / mid,
          half = Math.max(nh, Math.round((gw / 2 - 2) * Math.min(1, Math.pow(d, 0.7) * 1.15)));
        for (let x = 0; x < gw; x++) if (Math.abs(x - gw / 2 + 0.5) > half) wall(x, y);
      }
      for (let x = 0; x < gw; x++) (wall(x, gh - 1), wall(x, 0));
      // pre-fill the top bulb with horizontal colour bands, top to bottom
      const target = p.fill / 100,
        rows = Math.round(mid * target);
      for (let y = mid - rows; y < mid; y++)
        for (let x = 0; x < gw; x++) {
          const i = x + y * gw;
          if (S.k[i]) continue;
          const band = Math.floor(((y - (mid - rows)) / rows) * p.bands);
          S.k[i] = 2;
          S.g[i] = col(p.pal, band / Math.max(1, p.bands - 1), (rnd() * 3) | 0);
          S.total = (S.total || 0) + 1;
        }
      S.target = 0;
    } else {
      for (let y = 0; y < gh; y++) (wall(0, y), wall(gw - 1, y));
      for (let x = 0; x < gw; x++) wall(x, gh - 1);
      if (p.v === 'pegs') {
        // peg lattice in the upper half, bins in the lower third
        const top = Math.round(gh * 0.12),
          bot = Math.round(gh * 0.55),
          sp = Math.max(8, Math.round(gw / 11)),
          hh = Math.round(sp * 0.9);
        const peg = (x, y) => {
          for (let q = 0; q < hh; q++) for (let dx = -(q >> 1); dx <= q >> 1; dx++) wall((x | 0) + dx, y + q);
        };
        for (let r = 0, y = top; y < bot; r++, y += Math.round(sp * 1.1))
          for (let x = (r % 2 ? sp / 2 : 0) + sp / 2; x < gw - 2; x += sp) peg(x, y);
        const binW = Math.max(5, Math.round(gw / 13));
        for (let x = binW; x < gw - 1; x += binW) for (let y = Math.round(gh * 0.62); y < gh; y++) wall(x, y);
      }
      S.target = Math.round((((gw - 2) * (gh - 1) * p.fill) / 100) * (p.v === 'pegs' ? 0.6 : 1));
      S.noz = [];
      for (let i = 0; i < p.nozzles; i++) S.noz.push({ ph: rnd() * 6.28, sp: rr(0.25, 0.6) * (rnd() < 0.5 ? -1 : 1) });
    }
  },
  pour(S, p) {
    if (S.v === 'hour' || S.poured >= S.target) return;
    // grains per tick per nozzle: the whole target pours in ~25 s at rate 5, whatever the grain size
    const gw = S.gw,
      w = Math.max(1, p.neck),
      xsN = S.v === 'pegs' ? 1 : S.noz.length,
      n = Math.max(1, Math.round(((S.target / (25 * SAND_HZ)) * p.rate) / 5 / xsN));
    const t = S.poured / S.target,
      band = Math.floor(t * p.bands),
      tc = band / Math.max(1, p.bands - 1);
    if (band !== S.lastBand) {
      S.lastBand = band;
      S.sfx(band * 2, 0.1);
    }
    const xs =
      S.v === 'pegs' ? [gw / 2] : S.noz.map((o) => gw / 2 + Math.sin(S.t * o.sp * 2 + o.ph) * (gw / 2 - 6) * 0.92);
    for (const xc of xs)
      for (let k = 0; k < n; k++) {
        const x = Math.round(xc + (rnd() - 0.5) * w * 2),
          y = (rnd() * 6) | 0,
          i = x + y * gw;
        if (x <= 0 || x >= gw - 1 || S.k[i]) continue;
        S.k[i] = 2;
        S.g[i] = col(p.pal, tc, (rnd() * 3) | 0);
        S.poured++;
      }
  },
  sweep(S) {
    const { gw, gh, k, g } = S;
    let moved = 0;
    const flip = (S.tick++ & 1) === 1;
    for (let y = gh - 2; y >= 0; y--) {
      for (let q = 0; q < gw; q++) {
        const x = flip ? gw - 1 - q : q,
          i = x + y * gw;
        if (k[i] !== 2) continue;
        const b = i + gw;
        if (!k[b]) {
          let j = b;
          for (let f = 1; f < FALL && j + gw < k.length && !k[j + gw]; f++) j += gw;
          k[j] = 2;
          g[j] = g[i];
          k[i] = 0;
          g[i] = 0;
          moved++;
          continue;
        }
        const d = rnd() < 0.5 ? -1 : 1;
        for (const dd of [d, -d]) {
          const nx = x + dd;
          if (nx < 0 || nx >= gw) continue;
          const j = b + dd;
          if (!k[j] && !k[i + dd]) {
            k[j] = 2;
            g[j] = g[i];
            k[i] = 0;
            g[i] = 0;
            moved++;
            break;
          }
        }
      }
    }
    return moved;
  },
  step(S, p, h) {
    S.acc2 += h;
    const dt = 1 / SAND_HZ;
    while (S.acc2 >= dt) {
      S.acc2 -= dt;
      E.pour(S, p);
      let m = 0;
      for (let r = 0; r < p.speed; r++) m += E.sweep(S);
      S.moved = m;
      S.calm = m === 0 && (S.v === 'hour' || S.poured >= S.target) ? S.calm + dt : 0;
      if (S.v === 'hour' && m && S.tick % 14 === 0) S.sfx(3 + (((S.tick / 14) % 5) | 0), 0.05);
    }
  },
  done: (S) => S.calm > 0.6,
  count(S) {
    return S.v === 'hour' ? '' : tr('Sand: {p}%', { p: Math.round((S.poured / Math.max(1, S.target)) * 100) });
  },
  draw(c, S) {
    const { gw, gh } = S;
    if (!S.cv) {
      S.cv =
        typeof document !== 'undefined'
          ? Object.assign(document.createElement('canvas'), { width: gw, height: gh })
          : new OffscreenCanvas(gw, gh);
      S.cx2 = S.cv.getContext('2d');
      S.id = S.cx2.createImageData(gw, gh);
      S.u32 = new Uint32Array(S.id.data.buffer);
    }
    S.u32.set(S.g);
    S.cx2.putImageData(S.id, 0, 0);
    const sm = c.imageSmoothingEnabled;
    c.imageSmoothingEnabled = false;
    c.drawImage(S.cv, S.ox, S.oy, gw * S.cell, gh * S.cell);
    c.imageSmoothingEnabled = sm;
  },
};
// empty cells are 0 (transparent) so the background shows through
E.randomize = (card, rng) => {
  const R = (a, b, s = 1) => Math.round((a + (b - a) * rng()) / s) * s,
    pick = (a) => a[Math.floor(rng() * a.length)];
  const p = { ...card.def };
  p.pal = pick(['sunset', 'rainbow', 'lime', 'ice', 'candy']);
  p.bands = R(3, 12);
  p.cell = R(5, 8);
  if (p.v === 'hour') {
    p.cell = R(6, 8);
    p.fill = R(50, 65);
    p.neck = R(2, 3);
    p.speed = 2;
  } else if (p.v === 'pegs') {
    p.cell = R(6, 8);
    p.fill = R(30, 50);
    p.rate = R(5, 8);
    p.neck = R(1, 3);
    p.speed = 3;
  } else {
    p.fill = R(35, 60);
    p.rate = R(4, 8);
    p.nozzles = R(1, 4);
    p.neck = R(3, 6);
    p.speed = R(2, 3);
  }
  return p;
};
const base = { cell: 6, rate: 5, fill: 50, pal: 'sunset', bands: 8, speed: 2, neck: 3, nozzles: 2 };
register('sand', E, [
  {
    id: 'sandhour',
    title: 'The last grain',
    name: 'Hourglass',
    desc: 'Striped sand pours through the neck of an hourglass, layer by layer.',
    thumb: 8,
    def: { ...base, v: 'hour', pal: 'sunset', fill: 62, neck: 2, speed: 2, bands: 9 },
  },
  {
    id: 'sandlayers',
    title: 'Sand art in a jar',
    name: 'Sand Layers',
    desc: 'Nozzles sweep across a jar while the color drifts, building wavy strata.',
    thumb: 8,
    def: { ...base, v: 'layers', pal: 'rainbow', fill: 52, nozzles: 2, rate: 5, neck: 4, bands: 12 },
  },
  {
    id: 'sandpegs',
    title: 'Where will the sand land?',
    name: 'Galton Board',
    desc: 'One stream bounces down a lattice of pegs and stacks up in bins: a bell curve made of sand.',
    thumb: 8,
    def: { ...base, v: 'pegs', pal: 'ice', fill: 45, rate: 5, neck: 1, speed: 3, bands: 6 },
  },
]);
