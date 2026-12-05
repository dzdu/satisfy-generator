/* smash: scene construction. */
import { ARENA, CX, CY, H, TAU, W, clamp, pal, rnd, rr } from '../../core/index.js';
import { RACE_PAT, TEAM, PX0, PX1, inside, colourIdx, nColours, gkey, near } from './helpers.js';

export default {
  interp: true,
  init(S, p) {
    const c = Math.max(4, +p.cell || 15),
      dy = Math.sqrt(3) * c,
      lim = ARENA - c - 6,
      race = !!p.race;
    const nt = race ? clamp(Math.round(p.wreckers) || 2, 2, 6) : 0;
    let pt = p.pattern || 'stripes';
    if (race && !RACE_PAT.includes(pt))
      pt = { radial: 'rings', angle: 'sectors', checker: 'sectors', random: 'spiral' }[pt] || 'sectors';
    const n = race ? nt : clamp(Math.round(p.bands) || 6, 2, 16),
      nc = race ? nt : nColours(pt, n);
    S.race = race;
    S.cols = race
      ? TEAM.slice(0, nt)
      : Array.from({ length: nc }, (_, i) => pal(p.palette, nc > 1 ? i / (nc - 1) : 0.5));
    S.wR = clamp(+p.wR || 30, 6, 90);
    S.maxR = Math.min(S.wR * 2.6, Math.max(S.wR, 130));
    if (race) {
      S.wR = Math.min(S.wR, 46);
      S.maxR = Math.min(S.maxR, 70);
    }
    const r = S.wR,
      cells = [];
    for (let j = 0, y = -lim; y <= lim; j++, y += dy)
      for (let x = -lim + (j % 2) * c; x <= lim; x += 2 * c) {
        if (!inside(p.shape, x, y, lim)) continue;
        const ci = colourIdx(pt, x, y, lim, n, c);
        cells.push({ x: CX + x, y: CY + y, ci, g: race ? ci : 0, alive: true });
      }
    // Wrecker spawns: race -> a pocket inside each team's own region; ring -> the hole; otherwise a cleared cap at the top.
    const spawns = [],
      kill = new Set(),
      nw = race ? nt : clamp(Math.round(p.wreckers) || 1, 1, 6);
    if (race) {
      const Rp = r + c + 6;
      for (let k = 0; k < nt; k++) {
        const own = cells.filter(
          (q) =>
            q.g === k &&
            Math.hypot(q.x - CX, q.y - CY) <= ARENA - r - 12 &&
            spawns.every((s) => Math.hypot(q.x - s.x, q.y - s.y) > 2 * Rp + 20),
        );
        let best = null,
          bs = -1;
        for (let t = 0; t < 50 && own.length; t++) {
          const q = own[Math.floor(rnd() * own.length)];
          const sc = ownShare(cells, q, k, Rp + 3 * c) + rnd() * 0.02;
          if (sc > bs) {
            bs = sc;
            best = q;
          }
        }
        const s = best
          ? { x: best.x, y: best.y }
          : { x: CX + (k - (nt - 1) / 2) * (2 * r + 12), y: CY - ARENA + r + 10 };
        spawns.push(s);
        for (const o of cells) if (Math.hypot(o.x - s.x, o.y - s.y) < Rp) kill.add(o);
      }
    } else if (p.shape === 'ring') spawns.push({ x: CX, y: CY });
    else {
      const R0 = ARENA - r - 8,
        dl = (2 * r + 12) / R0,
        k = Math.max(1, Math.min(nw, Math.floor(1.1 / dl) + 1));
      let ymax = -1e9;
      for (let i = 0; i < k; i++) {
        const a = -Math.PI / 2 + (i - (k - 1) / 2) * dl,
          s = { x: CX + Math.cos(a) * R0, y: CY + Math.sin(a) * R0 };
        spawns.push(s);
        ymax = Math.max(ymax, s.y);
      }
      for (const o of cells) if (o.y < ymax + r + c + 6) kill.add(o);
    }
    S.cells = cells.filter((q) => !kill.has(q));
    S.cells.forEach((q, i) => {
      q.i = i;
    });
    S.total = S.left = S.cells.length;
    S.tl = new Array(Math.max(1, nc)).fill(0);
    for (const q of S.cells) S.tl[q.g]++;
    S.tt = S.tl.slice();
    S.rank = [];
    if (race) for (let k = 0; k < nt; k++) if (!S.tl[k]) S.rank.push(k);
    // Grid (array of buckets) for fast neighbour queries.
    S.hs = Math.max(16, c * 4);
    S.gw = Math.ceil(W / S.hs) + 1;
    S.gh = Math.ceil(H / S.hs) + 1;
    S.grid = new Array(S.gw * S.gh);
    for (const q of S.cells) {
      q.k = gkey(S, q.x, q.y);
      (S.grid[q.k] || (S.grid[q.k] = [])).push(q);
    }
    if (p.chain > 0)
      S.nb = S.cells.map((q) => {
        const a = [];
        near(S, q.x, q.y, c * 2.3, (o) => {
          if (o !== q && o.ci === q.ci) a.push(o.i);
        });
        return a;
      });
    S.chq = [];
    S.er = [];
    S.deb = [];
    S.van = [];
    S.viol = 0;
    S.forced = 0;
    S.split = 0;
    S.fin = -1;
    S.pileH = new Float32Array(Math.ceil((PX1 - PX0) / (2 * c)));
    S.pile = [];
    S.pileNew = [];
    for (let i = 0; i < nw; i++) {
      const slot = spawns[i % spawns.length],
        team = race ? i : -1,
        col = race ? TEAM[i] : '#ffffff';
      let vx, vy;
      if (race || p.shape === 'ring') {
        const a = rnd() * TAU,
          s = 750;
        vx = Math.cos(a) * s;
        vy = Math.sin(a) * s;
      } else {
        vx = rr(-260, 260);
        vy = p.grav > 200 ? rr(0, 150) : rr(550, 800);
      }
      const rel = race ? 0.6 : 0.35 + Math.floor(i / spawns.length) * 0.45 + (i % spawns.length) * 0.12;
      S.balls.push({
        x: slot.x,
        y: slot.y,
        r,
        c: col,
        tc: col,
        vx,
        vy,
        tr: [],
        team,
        on: false,
        rel,
        slot: i % spawns.length,
        st: 0,
        win: 0,
        pow: +p.power || 0,
        refl: 0,
        hitT: -1,
        wcT: -1,
        sib: null,
      });
    }
  },
};

/* Share of cells within `rad` of q that belong to team k. */
function ownShare(cells, q, k, rad) {
  let a = 0,
    m = 0;
  for (const o of cells) {
    if (Math.hypot(o.x - q.x, o.y - q.y) >= rad) continue;
    m++;
    if (o.g === k) a++;
  }
  return a / Math.max(1, m);
}
