/* shaft: scene construction. */
import { CX, TAU, clamp, rnd, rr } from '../../core/index.js';
import { SHP, BAND, profile, maxDep } from './helpers.js';

export default {
  init(S, p) {
    const r = p.ballR,
      roM = r * (p.shape === 'mix' ? 1.4 : (SHP[p.shape] || SHP.circle).ro);
    const w = p.width,
      L = CX - w / 2,
      R = CX + w / 2;
    let n = clamp(Math.round(p.exits) || 1, 1, 3);
    while (n > 1 && w / (2 * n) - 22 < 2.3 * roM) n--;
    const ex = clamp(Math.max(p.exitW / 2, 2.3 * roM), 0, w / (2 * n) - 22);
    const fd = clamp(0.95 * (w / (2 * n) - ex), 80, 260),
      ch = 3 * roM + 24;
    const len = clamp(p.len, 400, 1250 - fd),
      top = Math.round(400 + (1250 - len - fd) / 2),
      bot = top + len,
      ey = bot + fd;
    const nt = clamp(Math.round(p.teeth), 2, 14),
      seg = len / nt,
      style = p.spike || 'tri';
    // wall motion amplitude & room for obstacles
    const mv = p.wallMove || 'static',
      Aw = mv === 'static' ? 0 : 38,
      bt = 9;
    const needObst = p.obst === 'bars' ? 2 * (2.4 * roM + bt + 55) : p.obst === 'bumpers' ? 2 * (2.6 * roM + 30) : 0;
    const dep = Math.max(0, Math.min(p.depth, maxDep(style, seg), (w - Math.max(3.3 * roM, needObst) - 2 * Aw) / 2));
    const A = Aw ? clamp((w - 2 * dep - 3.3 * roM) / 2, 0, Aw) : 0;
    // closed outline of the free region: left wall (top->bottom), floor with exits/chutes, right wall (bottom->top)
    const V = []; // [x, y, side(0 fixed,1 left,2 right), drawSegToNext, solidSegToNext]
    const wall = (s, X, spans) => {
      const pts = [[0, top]];
      for (const [y0, y1, sp] of spans) {
        if (sp && dep > 2) pts.push(...profile(style, s, y0, y1, dep));
        else pts.push([0, y1]);
      }
      return pts.map(([dx, y]) => [X + dx, y]);
    };
    const spansL = [],
      spansR = [];
    for (let i = 0; i < nt; i++) spansL.push([top + i * seg, top + (i + 1) * seg, 1]);
    if (p.stagger) {
      spansR.push([top, top + seg / 2, 0]);
      for (let i = 0; i < nt - 1; i++) spansR.push([top + seg / 2 + i * seg, top + seg / 2 + (i + 1) * seg, 1]);
      spansR.push([bot - seg / 2, bot, 0]);
    } else spansR.push(...spansL);
    for (const v of wall(1, L, spansL)) V.push([v[0], v[1], 1, 1, 1]);
    const exits = [],
      mults = this.mults(p, n);
    for (let i = 0; i < n; i++) {
      const xc = L + ((i + 0.5) * w) / n;
      V.push([xc - ex, ey, 0, 0, 1], [xc - ex, ey + ch, 0, 0, 0], [xc + ex, ey + ch, 0, 0, 1], [xc + ex, ey, 0, 1, 1]);
      if (i < n - 1) V.push([L + ((i + 1) * w) / n, bot + fd * 0.12, 0, 1, 1]);
      exits.push({ x: xc, hw: ex, m: mults[i], fl: 0, cnt: 0 });
    }
    for (const v of wall(-1, R, spansR).reverse()) V.push([v[0], v[1], 2, 1, 1]);
    const VV = V.filter((v, i) => {
      const q = V[(i + V.length - 1) % V.length];
      return Math.hypot(v[0] - q[0], v[1] - q[1]) > 0.5;
    });
    const nv = VV.length;
    const g = (S.g = {
      top,
      bot,
      ey,
      L,
      R,
      w,
      ex,
      ch,
      dep,
      seg,
      len,
      nt,
      A,
      mv,
      roM,
      nv,
      bt,
      bx: Float64Array.from(VV, (v) => v[0]),
      x: Float64Array.from(VV, (v) => v[0]),
      y: Float64Array.from(VV, (v) => v[1]),
      vx: new Float64Array(nv),
      side: Uint8Array.from(VV, (v) => v[2]),
      drawn: Uint8Array.from(VV, (v) => v[3]),
      solid: Uint8Array.from(VV, (v) => v[4]),
      y0: top - 40,
      bands: [],
      vbands: [],
      stamp: new Uint32Array(nv),
      q: 1,
    });
    const nb = Math.ceil((ey + ch + 60 - g.y0) / BAND);
    for (let i = 0; i < nb; i++) {
      g.bands.push([]);
      g.vbands.push([]);
    }
    const bi = (g.bi = (y) => clamp(Math.floor((y - g.y0) / BAND), 0, nb - 1));
    for (let i = 0; i < nv; i++) {
      const j = (i + 1) % nv,
        a = bi(Math.min(g.y[i], g.y[j])),
        b = bi(Math.max(g.y[i], g.y[j]));
      for (let k = a; k <= b; k++) g.bands[k].push(i);
      g.vbands[bi(g.y[i])].push(i);
    }
    // inner free corridor (worst case) used for spawning and obstacles
    // inward normals (the free region is on the same side of every edge)
    let area = 0;
    for (let i = 0; i < nv; i++) {
      const j = (i + 1) % nv;
      area += g.x[i] * g.y[j] - g.x[j] * g.y[i];
    }
    const sg = (g.sg = area > 0 ? 1 : -1);
    g.mixed = [];
    g.nx = new Float64Array(nv);
    g.ny = new Float64Array(nv);
    for (let i = 0; i < nv; i++) {
      const j = (i + 1) % nv,
        tx = g.x[j] - g.x[i],
        ty = g.y[j] - g.y[i],
        l = Math.hypot(tx, ty) || 1;
      g.nx[i] = (-sg * ty) / l;
      g.ny[i] = (sg * tx) / l;
      if (g.side[i] !== g.side[j]) g.mixed.push(i);
    }
    // convex solid corners (the free region is reflex there): both neighbouring edges solid and turning away from the free side
    g.cvx = new Uint8Array(nv);
    for (let i = 0; i < nv; i++) {
      const h = (i + nv - 1) % nv,
        j = (i + 1) % nv;
      if (!g.solid[h] || !g.solid[i]) continue;
      const e2x = g.x[j] - g.x[i],
        e2y = g.y[j] - g.y[i];
      if (e2x * g.nx[h] + e2y * g.ny[h] < -1e-6) g.cvx[i] = 1; // next edge bends into the wall side
    }
    g.inL = L + dep + A;
    g.inR = R - dep - A;
    S.ex = exits;
    S.bars = [];
    S.bump = [];
    const half = (g.inR - g.inL) / 2,
      yMin = top + 6 * roM + 30,
      yMax = bot - 2.6 * roM;
    if (p.obst === 'bars') {
      const Lb = Math.min(half - 2.4 * roM - bt, 190);
      if (Lb >= 40) {
        const pitch = 2 * Lb + 2 * bt + 2.6 * roM,
          room = yMax - yMin - 2 * Lb - 2 * bt,
          nB = clamp(Math.floor(room / pitch) + 1, 0, 3);
        const dir = rnd() < 0.5 ? 1 : -1;
        for (let i = 0; i < nB; i++) {
          const y = nB === 1 ? (yMin + yMax) / 2 : yMin + Lb + bt + i * (room / (nB - 1));
          S.bars.push({ x: CX, y, L: Lb, a: rnd() * TAU, w: (i % 2 ? -1 : 1) * dir * rr(1.1, 2), fl: 0 });
        }
      }
    } else if (p.obst === 'bumpers') {
      const rb = clamp(half * 0.22, 22, 46),
        sx = half - 2.6 * roM - rb,
        pitch = 2 * rb + 2.8 * roM;
      if (sx >= 0) {
        const room = yMax - yMin - 2 * rb,
          nB = clamp(Math.floor(room / pitch) + 1, 0, 7),
          o = rnd() < 0.5 ? 1 : -1;
        for (let i = 0; i < nB; i++) {
          const y = nB === 1 ? (yMin + yMax) / 2 : yMin + rb + (i * room) / (nB - 1);
          S.bump.push({ x: CX + (i % 2 ? 1 : -1) * o * sx * 0.75, y, r: rb, fl: 0 });
        }
      }
    }
    S.total = 0;
    S.out = 0;
    S.multSum = 0;
    S.rescue = 0;
    S.kicks = 0;
    S.fin = 0;
    S.uid = 0;
    S.start = clamp(Math.round(p.start) || 1, 1, p.maxObj);
    S.pend = S.start;
    S.labs = [];
    S.rings = [];
    S.bub = [];
    S.water = p.medium === 'water';
    this.walls(S, 0);
    this.trySpawn(S, p);
  },
};
