/* Mode: dominoes, seen from above.
   Each domino is a w×d tile standing on edge (height hgt). When pushed it tips forward: its footprint grows
   from d to d·cosθ + hgt·sinθ and the coloured face turns towards the camera, so a falling run reveals colour.
   Chain dynamics are kinematic but physical in feel: θ accelerates like an inverted pendulum, and a domino
   triggers the next one(s) when its top reaches them. A domino that lands on a neighbour leans at a rest angle.
   Variants: square spiral (outside in), branching tree (each split fans into two runs), field (a whole grid
   tips over as a wave from one point, revealing a picture painted on the faces). */
import { CX, CY, C_, R_, S_, TAU, W, clamp, pal, palOpts, register, rr } from '../core/index.js';
import { t as tr } from '../i18n/i18n.js';

const LEAN = 1.22; // rest angle (rad) of a domino leaning on the next one

const E = {
  params: [
    R_('size', 'Domino size', 14, 40, 1),
    R_('gap', 'Spacing', 1.2, 2.6, 0.05),
    R_('push', 'Chain speed', 0.5, 2.5, 0.05),
    S_('pal', 'Palette', palOpts),
    R_('cycles', 'Color cycles', 0.5, 4, 0.25),
    C_('shadow', 'Shadows'),
    R_('depth', 'Tree depth / spiral turns', 3, 9, 1),
    R_('spread', 'Branch spread, °', 10, 60, 1),
  ],
  init(S, p) {
    S.d = [];
    const w = p.size,
      sp = p.size * p.gap * 0.55,
      D = S.d;
    const add = (x, y, a, t) => {
      D.push({ x, y, a, t, th: 0, w: 0, on: false, done: false, nx: [], c: null });
      return D.length - 1;
    };
    if (p.v === 'spiral') {
      // square spiral from the outside in, a domino every `sp` px
      let x = CX - 430,
        y = CY - 720,
        dir = 0,
        len = 860,
        lenY = 1440,
        prev = -1,
        turn = 0;
      const dirs = [
          [1, 0],
          [0, 1],
          [-1, 0],
          [0, -1],
        ],
        turns = p.depth * 4 + 2;
      while (turn < turns && len > sp * 2 && lenY > sp * 2) {
        const L = dir % 2 ? lenY : len,
          n = Math.floor(L / sp);
        for (let i = 0; i < n; i++) {
          const id = add(x, y, Math.atan2(dirs[dir][1], dirs[dir][0]), 0);
          if (prev >= 0) D[prev].nx.push(id);
          prev = id;
          x += dirs[dir][0] * sp;
          y += dirs[dir][1] * sp;
        }
        if (dir % 2) lenY -= w * 2.2;
        else len -= w * 2.2;
        dir = (dir + 1) % 4;
        turn++;
      }
      D.forEach((o, i) => (o.t = i / D.length));
    } else if (p.v === 'tree') {
      // binary tree growing upwards from the bottom; branch length shrinks with depth
      const grow = (x, y, a, len, dep, parent, t0) => {
        const n = Math.max(2, Math.floor(len / sp));
        let prev = parent;
        for (let i = 0; i < n; i++) {
          const id = add(x, y, a, t0 + i / n / (p.depth + 1));
          if (prev >= 0) D[prev].nx.push(id);
          prev = id;
          x += Math.cos(a) * sp;
          y += Math.sin(a) * sp;
        }
        if (dep < p.depth && y > CY - 760) {
          const s = ((p.spread * Math.PI) / 180) * rr(0.8, 1.15);
          grow(x, y, a - s, len * 0.78, dep + 1, prev, t0 + 1 / (p.depth + 1));
          grow(x, y, a + s, len * 0.78, dep + 1, prev, t0 + 1 / (p.depth + 1));
        }
      };
      grow(CX, CY + 760, -Math.PI / 2, 380, 0, -1, 0);
      for (const o of D) if (o.x < 40 || o.x > W - 40 || o.y < CY - 800) o.dead = true;
      // nothing can push a domino behind a pruned one: prune its whole subtree (children always come later in D)
      for (const o of D) if (o.dead) for (const k of o.nx) D[k].dead = true;
    } else {
      // field: grid of dominoes, each faces away from the trigger point; colour = picture on the faces
      const cell = w * 1.6,
        nx = Math.floor(900 / cell),
        ny = Math.floor(1440 / cell),
        ox = CX - ((nx - 1) * cell) / 2,
        oy = CY - ((ny - 1) * cell) / 2;
      const tx = rr(0.2, 0.8),
        ty = rr(0.2, 0.8),
        px = ox + tx * (nx - 1) * cell,
        py = oy + ty * (ny - 1) * cell;
      S.grid = { nx, ny };
      for (let j = 0; j < ny; j++)
        for (let i = 0; i < nx; i++) {
          const x = ox + i * cell,
            y = oy + j * cell,
            a = Math.atan2(y - py, x - px);
          // picture: diagonal stripes twisted around the trigger point
          const sw = (Math.atan2(y - py, x - px) / TAU + 1) % 1,
            rad = Math.hypot(x - px, y - py) / 900;
          add(x, y, a, (((sw * 3 + rad * p.cycles) % 1) + 1) % 1); // three spiral arms
        }
      S.px = px;
      S.py = py;
      const dist = (o) => Math.hypot(o.x - px, o.y - py);
      D.forEach((o) => (o.r = dist(o)));
      S.field = true;
    }
    for (const o of D) o.c = pal(p.pal, p.v === 'field' ? (o.t < 0 ? o.t + 1 : o.t) : (o.t * p.cycles) % 1);
    S.live = D.filter((o) => !o.dead);
    S.fallen = 0;
    S.total = S.live.length;
    S.endT = 0;
    // start
    if (S.field) {
      S.front = 0;
      S.waveV = 95 * p.push;
    } else {
      const first = D.find((o) => !o.dead);
      first.on = true;
      first.w = 2.2 * p.push;
    }
  },
  step(S, p, h) {
    const g = 9 * p.push * p.push;
    if (S.field) {
      S.front += S.waveV * h;
      for (const o of S.live)
        if (!o.on && o.r <= S.front) {
          o.on = true;
          o.w = 1.5 * p.push;
        }
    }
    for (const o of S.live) {
      if (!o.on || o.done) continue;
      o.w += g * Math.sin(Math.max(o.th, 0.08)) * h;
      o.th += o.w * h;
      const contact = Math.asin(clamp((p.gap * 0.55) / 2, 0, 0.99)) + 0.15; // top reaches the next domino
      if (!o.trig && o.th > contact) {
        o.trig = true;
        for (const k of o.nx) {
          const n = S.d[k];
          if (!n.dead && !n.on) {
            n.on = true;
            n.w = o.w * 0.85 + 0.6 * p.push;
          }
        }
        S.sfx(((S.fallen / 6) | 0) % 16, 0.06);
      }
      const rest = o.nx.some((k) => !S.d[k].dead) && !S.field ? LEAN : Math.PI / 2;
      if (o.th >= rest) {
        o.th = rest;
        o.done = true;
        S.fallen++;
      }
    }
    if (S.fallen >= S.total) S.endT += h;
  },
  done: (S) => S.endT > 0.8,
  count(S) {
    return tr('Fallen: {n} / {m}', { n: S.fallen, m: S.total });
  },
  draw(c, S, p) {
    const w = p.size,
      d = Math.max(3, w * 0.22),
      hgt = w * 2;
    for (const o of S.live) {
      const st = Math.sin(o.th),
        len = d * Math.cos(o.th) + hgt * st;
      c.save();
      c.translate(o.x, o.y);
      c.rotate(o.a);
      if (p.shadow && o.th > 0.05) {
        c.fillStyle = 'rgba(0,0,0,.35)';
        c.fillRect(-d / 2 + 4, -w / 2 + 4, len, w);
      }
      // standing: pale edge; falling: the face (palette colour) tilts into view and brightens
      c.fillStyle = o.c;
      c.globalAlpha = 0.25 + 0.75 * st;
      c.fillRect(-d / 2, -w / 2, len, w);
      c.globalAlpha = 1 - st * 0.85;
      c.fillStyle = '#efeaf2';
      c.fillRect(-d / 2 + (len - d), -w / 2, d, w);
      c.globalAlpha = 1;
      c.restore();
    }
  },
};
E.randomize = (card, rng) => {
  const R = (a, b, s = 1) => Math.round((a + (b - a) * rng()) / s) * s,
    pick = (a) => a[Math.floor(rng() * a.length)];
  const p = { ...card.def };
  p.pal = pick(['sunset', 'rainbow', 'lime', 'ice', 'candy']);
  p.cycles = R(0.5, 3, 0.25);
  p.shadow = rng() < 0.7;
  if (p.v === 'spiral') {
    p.size = R(20, 30);
    p.depth = R(3, 5);
    p.push = R(2, 2.5, 0.05);
    p.gap = R(1.5, 2, 0.05);
  } else if (p.v === 'tree') {
    p.size = R(16, 24);
    p.depth = R(4, 7);
    p.spread = R(18, 45);
    p.push = R(0.6, 1, 0.05);
    p.gap = R(1.5, 2.2, 0.05);
  } else {
    p.size = R(18, 32);
    p.push = R(0.8, 1.5, 0.05);
  }
  return p;
};
const base = { size: 20, gap: 1.7, push: 1.6, pal: 'rainbow', cycles: 1.5, shadow: true, depth: 6, spread: 30 };
register('domino', E, [
  {
    id: 'domino',
    title: 'Thousands of dominoes',
    name: 'Domino Spiral',
    desc: 'A square spiral of dominoes collapses from the outside in, revealing a rainbow.',
    thumb: 6,
    def: { ...base, v: 'spiral', depth: 4, size: 24, push: 2.3 },
  },
  {
    id: 'dominotree',
    title: 'Every split doubles it',
    name: 'Domino Tree',
    desc: 'One run splits into two, then four, then eight: a domino tree falling upward.',
    thumb: 5,
    def: { ...base, v: 'tree', pal: 'lime', size: 18, depth: 6, push: 0.75, gap: 1.8 },
  },
  {
    id: 'dominofield',
    title: 'One push, the whole field',
    name: 'Domino Field',
    desc: 'A whole grid of dominoes tips over as a wave, revealing a picture painted on their faces.',
    thumb: 3,
    def: { ...base, v: 'field', pal: 'rainbow', size: 24, push: 1.1, cycles: 2 },
  },
]);
