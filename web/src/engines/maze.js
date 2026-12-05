/* Mode: maze.
   A maze is carved on a block grid (2c+1 × 2r+1: odd blocks are cells, even ones walls) and then solved.
   Generation (animated, `rate` cells per second): depth-first backtracker (long winding corridors, the head
   is highlighted), randomized Prim (organic growth from a frontier), or several growing trees at once that
   are stitched together where they meet. Solving: breadth-first flood from the entrance coloured by distance
   (a rainbow spreading through the corridors), then the shortest path is traced back from the exit.
   Sound: a tick for carving (pitch by depth) and a rising scale for the flood. */
import { CX, CY, C_, R_, S_, clamp, pal, palOpts, register, rnd } from '../core/index.js';
import { t as tr } from '../i18n/i18n.js';

const DIRS = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

const E = {
  params: [
    R_('cols', 'Maze width, cells', 8, 40, 1),
    R_('rate', 'Carve speed', 5, 400, 5),
    R_('flood', 'Solve speed', 20, 400, 5),
    S_('pal', 'Palette', palOpts),
    R_('trees', 'Growing trees', 2, 8, 1),
    C_('glow', 'Glowing path'),
  ],
  init(S, p) {
    const c = (S.c = p.cols),
      bw = 980 / (2 * c + 1),
      r = (S.r = Math.max(6, Math.floor((1640 / bw - 1) / 2)));
    S.bw = bw;
    S.ox = CX - (bw * (2 * c + 1)) / 2;
    S.oy = CY - (bw * (2 * r + 1)) / 2;
    S.gw = 2 * c + 1;
    S.gh = 2 * r + 1;
    const n = S.gw * S.gh;
    S.open = new Uint8Array(n);
    S.own = new Int16Array(n).fill(-1);
    S.dist = new Int32Array(n).fill(-1);
    S.path = new Uint8Array(n);
    S.phase = 'carve';
    S.acc2 = 0;
    S.carved = 0;
    S.cells = c * r;
    S.endT = 0;
    S.heads = [];
    const k = p.v === 'trees' ? p.trees : 1;
    for (let i = 0; i < k; i++) {
      const x = (rnd() * c) | 0,
        y = (rnd() * r) | 0;
      if (S.own[S.bi(x, y)] >= 0) continue;
      S.claim(x, y, i);
      S.heads.push({ id: i, stack: [[x, y]], front: [] });
      if (p.v === 'prim' || p.v === 'trees') S.addFront(S.heads[S.heads.length - 1], x, y);
    }
    S.parent = new Int32Array(k).map((_, i) => i);
  },
  step(S, p, h) {
    S.acc2 += h;
    if (S.phase === 'carve') {
      const per = 1 / p.rate;
      while (S.acc2 >= per && S.phase === 'carve') {
        S.acc2 -= per;
        E.carve(S, p);
      }
    } else if (S.phase === 'flood') {
      const per = 1 / p.flood;
      while (S.acc2 >= per && S.phase === 'flood') {
        S.acc2 -= per;
        E.floodStep(S);
      }
    } else if (S.phase === 'trace') {
      const per = 1 / (p.flood * 1.5);
      while (S.acc2 >= per && S.phase === 'trace') {
        S.acc2 -= per;
        E.traceStep(S);
      }
    } else S.endT += h;
  },
  carve(S, p) {
    let any = false;
    for (const hd of S.heads) {
      if (p.v === 'dfs') {
        while (hd.stack.length) {
          const [x, y] = hd.stack[hd.stack.length - 1],
            nb = S.free(x, y);
          if (!nb.length) {
            hd.stack.pop();
            continue;
          }
          const [nx, ny] = nb[(rnd() * nb.length) | 0];
          S.link(x, y, nx, ny);
          S.claim(nx, ny, hd.id);
          hd.stack.push([nx, ny]);
          any = true;
          if (hd.stack.length % 3 === 0) S.sfx((hd.stack.length / 3) % 16, 0.04);
          break;
        }
      } else {
        // Prim / growing trees: open a random frontier cell next to the tree
        while (hd.front.length) {
          const j = (rnd() * hd.front.length) | 0,
            [x, y] = hd.front[j];
          hd.front[j] = hd.front[hd.front.length - 1];
          hd.front.pop();
          if (S.own[S.bi(x, y)] >= 0) continue;
          const ins = DIRS.map(([dx, dy]) => [x + dx, y + dy]).filter(
            ([a, b]) => S.inside(a, b) && S.own[S.bi(a, b)] === hd.id,
          );
          const [px, py] = ins[(rnd() * ins.length) | 0];
          S.link(px, py, x, y);
          S.claim(x, y, hd.id);
          S.addFront(hd, x, y);
          any = true;
          if (S.carved % 4 === 0) S.sfx(((S.carved / 4) | 0) % 16, 0.035);
          break;
        }
      }
    }
    if (!any) {
      if (p.v === 'trees') E.stitch(S);
      S.phase = 'flood';
      const s = S.bi(0, 0);
      S.dist[s] = 0;
      S.q = [s];
      S.qi = 0;
      S.lvl = 0;
      S.maxD = 0;
      S.exit = S.bi(S.c - 1, S.r - 1);
      S.open[S.exit + 1] = 1;
      S.open[S.bi(0, 0) - 1] = 1; // open doors in the outer wall
    }
  },
  stitch(S) {
    // union trees: one door per touching pair of different trees (random order), forming a spanning tree of trees
    const find = (a) => (S.parent[a] === a ? a : (S.parent[a] = find(S.parent[a]))),
      walls = [];
    for (let y = 0; y < S.r; y++)
      for (let x = 0; x < S.c; x++)
        for (const [dx, dy] of [
          [1, 0],
          [0, 1],
        ]) {
          const nx = x + dx,
            ny = y + dy;
          if (!S.inside(nx, ny)) continue;
          const a = S.own[S.bi(x, y)],
            b = S.own[S.bi(nx, ny)];
          if (a !== b) walls.push([x, y, nx, ny, a, b]);
        }
    for (let i = walls.length - 1; i > 0; i--) {
      const j = (rnd() * (i + 1)) | 0;
      [walls[i], walls[j]] = [walls[j], walls[i]];
    }
    for (const [x, y, nx, ny, a, b] of walls) {
      const ra = find(a),
        rb = find(b);
      if (ra !== rb) {
        S.parent[ra] = rb;
        S.link(x, y, nx, ny);
      }
    }
  },
  floodStep(S) {
    // expand one cell (block) of the BFS queue; distance in blocks
    if (S.qi >= S.q.length) {
      S.phase = 'trace';
      S.cur = S.exit;
      S.path[S.cur] = 1;
      return;
    }
    const i = S.q[S.qi++],
      d = S.dist[i];
    S.maxD = Math.max(S.maxD, d);
    if (d > S.lvl + 6) {
      S.lvl = d;
      S.sfx(((d / 6) | 0) % 16, 0.04);
    }
    for (const o of [1, -1, S.gw, -S.gw]) {
      const j = i + o;
      if (j >= 0 && j < S.open.length && S.open[j] && S.dist[j] < 0) {
        S.dist[j] = d + 1;
        S.q.push(j);
      }
    }
  },
  traceStep(S) {
    const i = S.cur;
    if (S.dist[i] === 0) {
      S.phase = 'end';
      S.sfx(15, 0.1);
      return;
    }
    for (const o of [1, -1, S.gw, -S.gw]) {
      const j = i + o;
      if (j >= 0 && j < S.open.length && S.dist[j] === S.dist[i] - 1) {
        S.cur = j;
        S.path[j] = 1;
        break;
      }
    }
  },
  done: (S) => S.phase === 'end' && S.endT > 1.2,
  count(S) {
    return S.phase === 'carve'
      ? tr('Carved: {p}%', { p: Math.round((S.carved / S.cells) * 100) })
      : tr('Path: {n}', { n: S.path.reduce((a, b) => a + b, 0) });
  },
  draw(c, S, p) {
    const bw = S.bw,
      g = S.gw,
      maxD = Math.max(1, S.maxD);
    c.fillStyle = 'rgba(255,255,255,.06)';
    c.fillRect(S.ox, S.oy, bw * S.gw, bw * S.gh);
    for (let y = 0; y < S.gh; y++)
      for (let x = 0; x < g; x++) {
        const i = x + y * g;
        if (!S.open[i]) continue;
        const d = S.dist[i];
        if (S.path[i]) c.fillStyle = '#fff';
        else if (d >= 0) c.fillStyle = pal(p.pal, d / (S.phase === 'flood' ? Math.max(maxD, 40) : maxD));
        else if (p.v === 'trees') {
          const o = S.own[x % 2 && y % 2 ? i : S.near(x, y)];
          c.fillStyle = o >= 0 ? `hsla(${((o * 360) / Math.max(1, S.heads.length)) | 0},55%,42%,1)` : '#6b6478';
        } else c.fillStyle = '#6b6478';
        c.fillRect(S.ox + x * bw - 0.3, S.oy + y * bw - 0.3, bw + 0.6, bw + 0.6);
      }
    if (S.phase === 'carve')
      for (const hd of S.heads)
        if (hd.stack.length && p.v === 'dfs') {
          const [x, y] = hd.stack[hd.stack.length - 1];
          c.fillStyle = '#fff';
          c.fillRect(S.ox + (2 * x + 1) * bw, S.oy + (2 * y + 1) * bw, bw, bw);
        }
    if (p.glow && (S.phase === 'trace' || S.phase === 'end')) {
      c.globalAlpha = 0.25;
      c.fillStyle = '#fff';
      for (let i = 0; i < S.path.length; i++)
        if (S.path[i]) {
          const x = i % g,
            y = (i / g) | 0;
          c.fillRect(S.ox + x * bw - bw * 0.5, S.oy + y * bw - bw * 0.5, bw * 2, bw * 2);
        }
      c.globalAlpha = 1;
    }
  },
};
// helpers bound on the sim (closures over S keep engine methods short)
const helpers = {
  bi(x, y) {
    return 2 * x + 1 + (2 * y + 1) * this.gw;
  },
  inside(x, y) {
    return x >= 0 && y >= 0 && x < this.c && y < this.r;
  },
  claim(x, y, id) {
    const i = this.bi(x, y);
    this.open[i] = 1;
    this.own[i] = id;
    this.carved++;
  },
  link(x, y, nx, ny) {
    const i = x + nx + 1 + (y + ny + 1) * this.gw;
    this.open[i] = 1;
    this.own[i] = this.own[this.bi(x, y)];
  },
  free(x, y) {
    return DIRS.map(([dx, dy]) => [x + dx, y + dy]).filter(
      ([a, b]) => this.inside(a, b) && this.own[this.bi(a, b)] < 0,
    );
  },
  addFront(hd, x, y) {
    for (const q of this.free(x, y)) hd.front.push(q);
  },
  near(x, y) {
    return x % 2 ? x + (y + 1) * this.gw : x + 1 + y * this.gw;
  },
};
const init0 = E.init;
E.init = (S, p) => {
  Object.assign(S, helpers);
  for (const k in helpers) S[k] = helpers[k].bind(S);
  init0(S, p);
};
E.randomize = (card, rng) => {
  const R = (a, b, s = 1) => Math.round((a + (b - a) * rng()) / s) * s,
    pick = (a) => a[Math.floor(rng() * a.length)];
  const p = { ...card.def };
  p.pal = pick(['sunset', 'rainbow', 'lime', 'ice', 'candy']);
  p.cols = R(12, 26);
  p.glow = rng() < 0.7;
  p.trees = R(3, 7);
  const cells = p.cols * Math.floor((1640 / (980 / (2 * p.cols + 1)) - 1) / 2);
  p.rate = clamp(Math.round(cells / R(10, 18) / 5) * 5, 20, 400);
  p.flood = clamp(Math.round((cells * 2) / R(5, 9) / 5) * 5, 20, 400);
  if (p.v === 'trees') p.rate = clamp(Math.round(p.rate / p.trees), 5, 400);
  return p;
};
const base = { cols: 18, rate: 45, flood: 160, pal: 'rainbow', trees: 5, glow: true };
register('maze', E, [
  {
    id: 'maze',
    title: 'Will it find the way out?',
    name: 'Maze Carver',
    desc: 'A depth-first carver digs a winding maze, then a rainbow flood finds the shortest way out.',
    thumb: 9,
    def: { ...base, v: 'dfs' },
  },
  {
    id: 'mazeprim',
    title: 'A maze that grows like moss',
    name: 'Growing Maze',
    desc: "The maze spreads organically from one point (Prim's algorithm), then gets solved.",
    thumb: 9,
    def: { ...base, v: 'prim', pal: 'lime', rate: 55 },
  },
  {
    id: 'mazetrees',
    title: 'Five mazes become one',
    name: 'Maze Trees',
    desc: 'Several colored trees grow at once, get stitched together where they meet, and the flood runs through all of them.',
    thumb: 9,
    def: { ...base, v: 'trees', pal: 'candy', trees: 5, rate: 12 },
  },
]);
