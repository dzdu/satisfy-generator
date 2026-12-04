/* Mode: smash a field of balls.
   A hex-packed field of coloured cells inside the arena; heavy wrecker ball(s) bounce with gravity and destroy them.
   Variations: field shape, colour pattern, pop effect (sparks / fall / pile / vanish), wrecker grows or splits,
   colour race (each wrecker breaks only its own colour), chain reactions.
   Motion: pure ballistic arcs; at most one reflection per sub-step along the averaged contact normal; speed is
   regulated only at bounces. Endgame: a wrecker that has not broken anything for a while aims its next bounce at
   the nearest remaining cell (and grows slowly if really stuck). A hard safety net guarantees a finish. */
(function (Z) {
'use strict';
const { W, H, CX, CY, TAU, ARENA, rnd, rr, clamp, pal, palOpts, PAL,
  burst, drawParts, trail, drawBall, R_, S_, C_, TRAIL } = Z;

const SHAPES = [['circle', 'Circle'], ['hex', 'Hexagon'], ['square', 'Square'], ['heart', 'Heart'], ['ring', 'Donut (ring)']];
const PATTERNS = [['spiral', 'Spiral'], ['stripes', 'Stripes'], ['waves', 'Waves'], ['rings', 'Rings'], ['sectors', 'Sectors'],
  ['radial', 'Radial gradient'], ['angle', 'Circular rainbow'], ['diag', 'Diagonal'], ['checker', 'Checkerboard'], ['random', 'Random|2']];
const RACE_PAT = ['spiral', 'stripes', 'waves', 'rings', 'sectors', 'diag'];
const FX = [['shatter', 'Burst into sparks'], ['fall', 'Fall down'], ['pile', 'Pile up'], ['vanish', 'Pop']];
const TEAM = ['hsl(355,92%,60%)', 'hsl(205,95%,58%)', 'hsl(50,100%,55%)', 'hsl(130,78%,50%)', 'hsl(285,85%,66%)', 'hsl(25,100%,57%)'];
// colour words carry a grammar context for the Russian translation ('red|m' = masculine singular)
const cap1 = s => s.charAt(0).toUpperCase() + s.slice(1);
const TEAM_NAME = ['red|m', 'blue|m', 'yellow|m', 'green|m', 'purple|m', 'orange|m'];
const SPLITS = [.1, .3, .55];
const FLOOR = 1712, PILE_H = 140, PX0 = 60, PX1 = 1020, LY = 520, LH = 1210;
const MAXV = 2800, MAXB = 16;

/* ---------- canvas helpers (guarded so Node tests run without a DOM) ---------- */
function mkCanvas(w, h) {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h);
  if (typeof document !== 'undefined') { const e = document.createElement('canvas'); e.width = w; e.height = h; return e; }
  return null;
}
const SPR = new Map();
function sprite(col, r) {
  const k = col + '|' + r.toFixed(2); let s = SPR.get(k); if (s !== undefined) return s;
  const sz = Math.ceil(r * 2 + 3), cv = mkCanvas(sz, sz); s = null;
  if (cv) {
    const g = cv.getContext('2d'), m = sz / 2;
    g.fillStyle = col; g.beginPath(); g.arc(m, m, r, 0, TAU); g.fill();
    let gr = g.createRadialGradient(m, m, r * .45, m, m, r);
    gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,0,.38)'); g.fillStyle = gr; g.beginPath(); g.arc(m, m, r, 0, TAU); g.fill();
    gr = g.createRadialGradient(m - r * .35, m - r * .38, 0, m - r * .35, m - r * .38, r * .75);
    gr.addColorStop(0, 'rgba(255,255,255,.75)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.beginPath(); g.arc(m, m, r, 0, TAU); g.fill();
    s = { cv, sz };
  }
  SPR.set(k, s); return s;
}

/* ---------- field geometry ---------- */
function inside(shape, x, y, lim) {
  const d = Math.hypot(x, y); if (d > lim) return false;
  switch (shape) {
    case 'hex': return Math.abs(y) <= lim * .866 && 1.732 * Math.abs(x) + Math.abs(y) <= 1.732 * lim;
    case 'square': { const a = lim * .72; return Math.abs(x) <= a && Math.abs(y) <= a; }
    case 'heart': { const s = lim / 1.2, X = x / s, Y = -y / s + .12, q = X * X + Y * Y - 1; return q * q * q - X * X * Y * Y * Y <= 0; }
    case 'ring': return d >= lim * .42;
    default: return true;
  }
}
function colourIdx(pt, x, y, lim, n, c) {
  const d = Math.hypot(x, y), a = (Math.atan2(y, x) + Math.PI) / TAU, Q = v => Math.min(n - 1, Math.max(0, Math.floor(v * n)));
  const frac = v => v - Math.floor(v);
  switch (pt) {
    case 'spiral': return Q(frac(a + d / lim * .6));
    case 'sectors': return Q(frac(a + .25));
    case 'rings': return Q(d / (lim + 1));
    case 'diag': return Q(((x + y) / (2.83 * lim)) + .5);
    case 'waves': return Q((y + Math.sin(x / lim * Math.PI * 1.5) * lim * .16 + lim) / (2 * lim));
    case 'checker': { const sq = Math.max(c * 4, 2 * lim / Math.max(2, n)), i = Math.floor(x / sq) & 1, j = Math.floor(y / sq) & 1; return i * 2 + j; }
    case 'radial': return Math.min(31, Math.floor(d / (lim + 1) * 32));
    case 'angle': return Math.min(31, Math.floor(a * 32));
    case 'random': return Math.floor(rnd() * n);
    default: return Q((y + lim) / (2 * lim));
  }
}
const nColours = (pt, n) => pt === 'radial' || pt === 'angle' ? 32 : pt === 'checker' ? 4 : n;

/* ---------- grid ---------- */
function gkey(S, x, y) { return clamp(Math.floor(x / S.hs), 0, S.gw - 1) + clamp(Math.floor(y / S.hs), 0, S.gh - 1) * S.gw; }
function near(S, x, y, R, fn) {
  const x0 = clamp(Math.floor((x - R) / S.hs), 0, S.gw - 1), x1 = clamp(Math.floor((x + R) / S.hs), 0, S.gw - 1);
  const y0 = clamp(Math.floor((y - R) / S.hs), 0, S.gh - 1), y1 = clamp(Math.floor((y + R) / S.hs), 0, S.gh - 1), R2 = R * R;
  for (let gy = y0; gy <= y1; gy++) for (let gx = x0; gx <= x1; gx++) {
    const a = S.grid[gx + gy * S.gw]; if (!a) continue;
    // backwards: pop() swap-removes the current entry with the last (already visited) one
    for (let i = a.length - 1; i >= 0; i--) { const q = a[i]; if (!q) continue; const dx = q.x - x, dy = q.y - y; if (dx * dx + dy * dy < R2) fn(q); }
  }
}

/* ---------- popping ---------- */
function pop(S, p, q, b) {
  if (!q.alive) return; q.alive = false; S.left--; S.tl[q.g]--;
  const a = S.grid[q.k], i = a.indexOf(q); if (i >= 0) { a[i] = a[a.length - 1]; a.pop(); }
  if (S.er.length < 6000) S.er.push(q); else if (S.L) S.L.full = true;
  if (b && S.race && b.team !== q.g) S.viol++;
  const col = S.cols[q.ci], c = p.cell, fx = p.popfx;
  if ((fx === 'fall' || fx === 'pile') && S.deb.length < 1400) {
    S.deb.push({ x: q.x, y: q.y, vx: (b ? b.vx * .12 : 0) + rr(-90, 90), vy: rr(-320, -60), ci: q.ci });
    if (c > 9) burst(S, q.x, q.y, 1, col, 260, c * .6, .5);
  } else if (fx === 'vanish') { S.van.push({ x: q.x, y: q.y, ci: q.ci, t: 0 }); burst(S, q.x, q.y, c < 10 ? 1 : 2, col, 300, c * .5, .45); }
  else burst(S, q.x, q.y, c < 10 ? 2 : 4, col, 440, c * .9, .9);
  const done = S.total - S.left;
  S.sfx(Math.min(15, Math.floor(done / S.total * 16)), .1);
  if (b) b.st = 0;
  if (p.chain > 0 && S.nb) for (const j of S.nb[q.i]) { const o = S.cells[j]; if (o.alive && !o.q && rnd() < p.chain) { o.q = 1; S.chq.push([S.t + rr(.035, .08), o]); } }
  if (S.race && S.tl[q.g] === 0) {
    S.rank.push(q.g); S.sfx(15, .3);
    for (const w of S.balls) if (w.team === q.g) { w.win = S.rank.length; burst(S, w.x, w.y, 40, '#ffd34d', 700, 9, 1.2); }
  }
  if (p.evolve === 'grow') {
    const f = S.race ? 1 - S.tl[q.g] / S.tt[q.g] : done / S.total;
    for (const w of S.balls) if (!S.race || w.team === q.g) w.r = S.wR + (S.maxR - S.wR) * f;
  } else if (p.evolve === 'split' && S.split < SPLITS.length && done / S.total >= SPLITS[S.split]) { S.split++; splitAll(S); }
  if (S.left === 0) finale(S);
}
function splitAll(S) {
  const add = [];
  for (const b of S.balls) {
    if (!b.on || S.balls.length + add.length >= MAXB) continue;
    b.r = Math.max(8, b.r * .8);
    const s = Math.hypot(b.vx, b.vy) || 600, a = Math.atan2(b.vy, b.vx);
    const o = { ...b, tr: [], vx: Math.cos(a + .22) * s, vy: Math.sin(a + .22) * s, st: 0, sib: b };
    b.vx = Math.cos(a - .22) * s; b.vy = Math.sin(a - .22) * s; b.sib = o; b.hitT = o.hitT = S.t;
    add.push(o); burst(S, b.x, b.y, 14, b.tc, 500, 7, .7);
  }
  S.balls.push(...add); S.sfx(12, .25);
}
function finale(S) {
  S.fin = S.t; S.sfx(15, .35); S.sfx(10, .3);
  for (const b of S.balls) burst(S, b.x, b.y, 50, b.tc, 900, 10, 1.4);
  for (let i = 0; i < 48; i++) { const a = i / 48 * TAU; burst(S, CX + Math.cos(a) * ARENA, CY + Math.sin(a) * ARENA, 2, `hsl(${i * 7.5},95%,65%)`, 380, 8, 1.1); }
}
function nearest(S, b) {
  let best = null, bd = Infinity;
  for (const q of S.cells) {
    if (!q.alive || (S.race && q.g !== b.team)) continue;
    const d = (q.x - b.x) ** 2 + (q.y - b.y) ** 2; if (d < bd) { bd = d; best = q; }
  }
  return best;
}


/* Speed regulation + endgame aim, applied only at the moment of a bounce (never mid-air).
   Total mechanical energy is nudged (max ±8% speed per bounce) toward the target so the ball neither dies nor runs away.
   When the wrecker has not broken anything for a while, the outgoing bounce direction is blended toward a ballistic
   shot at the nearest remaining target cell. */
function settle(S, b, p, g, nx, ny, live) {
  // target speed at arena-centre height; always enough energy to reach well above the centre
  let v0 = Math.max(clamp(+p.kick || 1300, 400, 2500), Math.sqrt(2 * g * 300 + 350 * 350));
  const s = Math.hypot(b.vx, b.vy) || 1;
  const few = live && (S.race ? S.tl[b.team] <= Math.max(6, S.tt[b.team] * .05) : S.left <= Math.max(12, S.total * .05));
  const w = 0; // no steering toward cells: the wrecker follows pure physics (user request)
  const q = w > 0 ? nearest(S, b) : null;
  if (q) v0 = Math.max(v0, Math.sqrt(2 * g * Math.max(0, CY - q.y + b.r) + 500 * 500)); // enough energy to reach the target
  const need = clamp(Math.sqrt(Math.max(300 * 300, v0 * v0 + 2 * g * (b.y - CY))), 300, MAXV);
  const s2 = s + clamp(need - s, -.08 * s, .08 * s);
  let dx = b.vx / s, dy = b.vy / s;
  if (w > 0) {
    if (q) {
      const a = aim(b.x, b.y, q.x, q.y, s2, g);
      if (a[0] * nx + a[1] * ny > .12) { dx = dx * (1 - w) + a[0] * w; dy = dy * (1 - w) + a[1] * w; const l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l; }
    }
  }
  // rough wall: a small random spread of the bounce angle breaks periodic orbits (no aiming at cells)
  const j = rr(-.32, .32), cj = Math.cos(j), sj = Math.sin(j), jx = dx * cj - dy * sj, jy = dx * sj + dy * cj;
  if (jx * nx + jy * ny > .15) { dx = jx; dy = jy; }
  b.vx = dx * s2; b.vy = dy * s2;
}
// unit launch direction from (x,y) to hit (tx,ty) with speed s under gravity g (y down); low arc, else straight line
function aim(x, y, tx, ty, s, g) {
  const dx = tx - x, up = y - ty, ad = Math.abs(dx);
  if (g > 1 && ad > 1) {
    const s2 = s * s, disc = s2 * s2 - g * (g * ad * ad + 2 * up * s2);
    if (disc >= 0) { const th = Math.atan((s2 - Math.sqrt(disc)) / (g * ad)); return [Math.sign(dx) * Math.cos(th), -Math.sin(th)]; }
  }
  const l = Math.hypot(dx, ty - y) || 1; return [dx / l, (ty - y) / l];
}
function clampIn(b) {
  const dx = b.x - CX, dy = b.y - CY, d = Math.hypot(dx, dy) || 1e-6;
  if (d + b.r > ARENA) { b.x = CX + dx / d * (ARENA - b.r); b.y = CY + dy / d * (ARENA - b.r); }
}
// elastic wrecker–wrecker collisions; freshly split siblings pass through each other until they separate
function wreckerCollide(S) {
  const B = S.balls;
  for (let i = 0; i < B.length; i++) for (let j = i + 1; j < B.length; j++) {
    const a = B[i], o = B[j]; if (!a.on || !o.on) continue;
    const dx = o.x - a.x, dy = o.y - a.y, d = Math.hypot(dx, dy), mm = a.r + o.r;
    if (d >= mm) { if (a.sib === o) a.sib = null; if (o.sib === a) o.sib = null; continue; }
    if (a.sib === o || o.sib === a || d < 1e-6) continue;
    const nx = dx / d, ny = dy / d, ov = (mm - d) / 2;
    a.x -= nx * ov; a.y -= ny * ov; o.x += nx * ov; o.y += ny * ov; clampIn(a); clampIn(o);
    const vn = (o.vx - a.vx) * nx + (o.vy - a.vy) * ny;
    if (vn < 0) { a.vx += vn * nx; a.vy += vn * ny; o.vx -= vn * nx; o.vy -= vn * ny; }
    a.hitT = o.hitT = a.wcT = o.wcT = S.t;
  }
}

/* ---------- engine ---------- */
const E = {
  interp: true,
  params: [
    R_('cell', 'Field ball size', 7, 30, 1), S_('shape', 'Field shape', SHAPES), S_('pattern', 'Field coloring', PATTERNS),
    R_('bands', 'Stripes / rings / colors', 2, 16, 1), S_('palette', 'Palette', palOpts),
    R_('wreckers', 'Smashers', 1, 6, 1), R_('wR', 'Smasher size', 10, 80, 1),
    S_('mode', 'Smasher', [['through', 'Passes through'], ['bounce', 'Bounces off balls']]),
    S_('evolve', 'On each hit', [['none', 'No change'], ['grow', 'Grows'], ['split', 'Splits apart']]),
    C_('race', 'Color race: each breaks only its own color'),
    R_('chain', 'Chain reaction (same-color neighbors)', 0, .6, .05), S_('popfx', 'Broken balls', FX),
    R_('grav', 'Gravity', 0, 3000, 10), R_('kick', 'Smasher speed', 400, 2500, 10),
    R_('power', 'Impact power (how deep it cuts)', 0, 300, 10), TRAIL,
  ],
  init(S, p) {
    const c = Math.max(4, +p.cell || 15), dy = Math.sqrt(3) * c, lim = ARENA - c - 6, race = !!p.race;
    const nt = race ? clamp(Math.round(p.wreckers) || 2, 2, 6) : 0;
    let pt = p.pattern || 'stripes';
    if (race && !RACE_PAT.includes(pt)) pt = { radial: 'rings', angle: 'sectors', checker: 'sectors', random: 'spiral' }[pt] || 'sectors';
    const n = race ? nt : clamp(Math.round(p.bands) || 6, 2, 16), nc = race ? nt : nColours(pt, n);
    S.race = race; S.cols = race ? TEAM.slice(0, nt) : Array.from({ length: nc }, (_, i) => pal(p.palette, nc > 1 ? i / (nc - 1) : .5));
    S.wR = clamp(+p.wR || 30, 6, 90); S.maxR = Math.min(S.wR * 2.6, Math.max(S.wR, 130));
    if (race) { S.wR = Math.min(S.wR, 46); S.maxR = Math.min(S.maxR, 70); }
    const r = S.wR, cells = [];
    for (let j = 0, y = -lim; y <= lim; j++, y += dy) for (let x = -lim + (j % 2) * c; x <= lim; x += 2 * c) {
      if (!inside(p.shape, x, y, lim)) continue;
      const ci = colourIdx(pt, x, y, lim, n, c);
      cells.push({ x: CX + x, y: CY + y, ci, g: race ? ci : 0, alive: true });
    }
    // Wrecker spawns: race -> a pocket inside each team's own region; ring -> the hole; otherwise a cleared cap at the top.
    const spawns = [], kill = new Set(), nw = race ? nt : clamp(Math.round(p.wreckers) || 1, 1, 6);
    if (race) {
      const Rp = r + c + 6;
      for (let k = 0; k < nt; k++) {
        const own = cells.filter(q => q.g === k && Math.hypot(q.x - CX, q.y - CY) <= ARENA - r - 12 && spawns.every(s => Math.hypot(q.x - s.x, q.y - s.y) > 2 * Rp + 20));
        let best = null, bs = -1;
        for (let t = 0; t < 50 && own.length; t++) {
          const q = own[Math.floor(rnd() * own.length)]; let a = 0, m = 0;
          for (const o of cells) { const d = Math.hypot(o.x - q.x, o.y - q.y); if (d < Rp + 3 * c) { m++; if (o.g === k) a++; } }
          const sc = a / Math.max(1, m) + rnd() * .02; if (sc > bs) { bs = sc; best = q; }
        }
        const s = best ? { x: best.x, y: best.y } : { x: CX + (k - (nt - 1) / 2) * (2 * r + 12), y: CY - ARENA + r + 10 };
        spawns.push(s); for (const o of cells) if (Math.hypot(o.x - s.x, o.y - s.y) < Rp) kill.add(o);
      }
    } else if (p.shape === 'ring') spawns.push({ x: CX, y: CY });
    else {
      const R0 = ARENA - r - 8, dl = (2 * r + 12) / R0, k = Math.max(1, Math.min(nw, Math.floor(1.1 / dl) + 1));
      let ymax = -1e9;
      for (let i = 0; i < k; i++) { const a = -Math.PI / 2 + (i - (k - 1) / 2) * dl, s = { x: CX + Math.cos(a) * R0, y: CY + Math.sin(a) * R0 }; spawns.push(s); ymax = Math.max(ymax, s.y); }
      for (const o of cells) if (o.y < ymax + r + c + 6) kill.add(o);
    }
    S.cells = cells.filter(q => !kill.has(q)); S.cells.forEach((q, i) => { q.i = i; });
    S.total = S.left = S.cells.length; S.tl = new Array(Math.max(1, nc)).fill(0); for (const q of S.cells) S.tl[q.g]++;
    S.tt = S.tl.slice(); S.rank = [];
    if (race) for (let k = 0; k < nt; k++) if (!S.tl[k]) S.rank.push(k);
    // Grid (array of buckets) for fast neighbour queries.
    S.hs = Math.max(16, c * 4); S.gw = Math.ceil(W / S.hs) + 1; S.gh = Math.ceil(H / S.hs) + 1; S.grid = new Array(S.gw * S.gh);
    for (const q of S.cells) { q.k = gkey(S, q.x, q.y); (S.grid[q.k] || (S.grid[q.k] = [])).push(q); }
    if (p.chain > 0) S.nb = S.cells.map(q => { const a = []; near(S, q.x, q.y, c * 2.3, o => { if (o !== q && o.ci === q.ci) a.push(o.i); }); return a; });
    S.chq = []; S.er = []; S.deb = []; S.van = []; S.viol = 0; S.forced = 0; S.split = 0; S.fin = -1;
    S.pileH = new Float32Array(Math.ceil((PX1 - PX0) / (2 * c))); S.pile = []; S.pileNew = [];
    for (let i = 0; i < nw; i++) {
      const slot = spawns[i % spawns.length], team = race ? i : -1, col = race ? TEAM[i] : '#ffffff';
      let vx, vy;
      if (race || p.shape === 'ring') { const a = rnd() * TAU, s = 750; vx = Math.cos(a) * s; vy = Math.sin(a) * s; }
      else { vx = rr(-260, 260); vy = p.grav > 200 ? rr(0, 150) : rr(550, 800); }
      const rel = race ? .6 : .35 + Math.floor(i / spawns.length) * .45 + (i % spawns.length) * .12;
      S.balls.push({ x: slot.x, y: slot.y, r, c: col, tc: col, vx, vy, tr: [], team, on: false, rel, slot: i % spawns.length, st: 0, win: 0, pow: +p.power || 0, refl: 0, hitT: -1, wcT: -1, sib: null });
    }
  },
  step(S, p, h) {
    const c = p.cell, g = +p.grav || 0, through = p.mode === 'through', pw = +p.power || 0;
    if (S.chq.length) {
      let w = 0; const qq = S.chq;
      for (let i = 0; i < qq.length; i++) { const e = qq[i]; if (e[0] <= S.t) { e[1].q = 0; pop(S, p, e[1], null); } else qq[w++] = e; }
      qq.length = w;
    }
    for (const b of S.balls) {
      if (!b.on) { if (S.t >= b.rel) { b.on = true; S.sfx(4, .15); } else continue; }
      const live = S.left > 0 && (!S.race || S.tl[b.team] > 0);
      // pure ballistic flight between contacts
      b.vy += g * h; b.x += b.vx * h; b.y += b.vy * h;
      // contacts: own cells are smashed (the ball carves along its path), foreign race cells are solid
      let on = 0, ox = 0, oy = 0, fn = 0, fx = 0, fy = 0;
      // race endgame: a wrecker stuck behind other colours flies over them (never breaks them) to reach its own
      const m = b.r + c, ghost = !!b.gh; let fo = 0;
      near(S, b.x, b.y, m, q => {
        if (S.race && q.g !== b.team) { fo++; return; }
        on++; ox += q.x; oy += q.y; pop(S, p, q, b);
      });
      let nx = 0, ny = 0, push = 0;
      if (fn) {
        const cx = fx / fn, cy = fy / fn, d = Math.hypot(b.x - cx, b.y - cy) || 1; nx += (b.x - cx) / d; ny += (b.y - cy) / d;
        near(S, b.x, b.y, m, q => { if (q.g !== b.team && !ghost) push = Math.max(push, m - Math.hypot(q.x - b.x, q.y - b.y)); });
        b.pow = pw;
      } else if (on && !through) {
        b.pow -= Math.hypot(b.vx, b.vy) * h;
        if (b.pow <= 0) { const cx = ox / on, cy = oy / on, d = Math.hypot(b.x - cx, b.y - cy) || 1; nx += (b.x - cx) / d; ny += (b.y - cy) / d; b.pow = pw; }
      }
      // ghost stays on until the wrecker has fully left the other colours, so it never re-materialises inside them
      if (S.race) b.gh = (live && b.st > 5) || (ghost && fo > 0);
      const wd = Math.hypot(b.x - CX, b.y - CY) || 1e-6, wall = wd + b.r > ARENA;
      if (wall) { nx -= (b.x - CX) / wd; ny -= (b.y - CY) / wd; b.pow = pw; S.sfx(0, .06); }
      if (fn || on || wall) b.hitT = S.t;
      // one clean reflection per sub-step along the averaged contact normal
      const nl = Math.hypot(nx, ny);
      if (nl > 1e-6) {
        nx /= nl; ny /= nl;
        const vn = b.vx * nx + b.vy * ny;
        if (vn < 0) { b.vx -= 2 * vn * nx; b.vy -= 2 * vn * ny; b.refl++; settle(S, b, p, g, nx, ny, live); }
        if (push > 0) { b.x += nx * push; b.y += ny * push; }
      }
      if (wall || push > 0) clampIn(b);
      if (live) {
        b.st += h;
        // invisible fallback for a really stuck wrecker: grow slowly (smooth, a few px per second)
        { const cap = S.race ? 90 : Math.max(S.maxR, 240); if (b.st > 2 && b.r < cap) b.r = Math.min(cap, b.r + 30 * h); }
      }
    }
    if (S.balls.length > 1) wreckerCollide(S);
    // safety net (should never trigger): guarantees a finish
    if (S.t > 84 && S.left > 0) { S.forced++; let k = 6; for (const q of S.cells) if (q.alive) { pop(S, p, q, null); if (!--k) break; } }
    if (S.deb.length) {
      let w = 0; const D = S.deb, pile = p.popfx === 'pile', cw = 2 * c, cr = c * .94, P = S.pileH;
      for (let i = 0; i < D.length; i++) {
        const d = D[i]; d.vy += 1800 * h; d.x += d.vx * h; d.y += d.vy * h;
        if (pile) {
          let col = clamp(Math.floor((d.x - PX0) / cw), 0, P.length - 1);
          if (d.y + cr >= FLOOR - P[col]) {
            for (let it = 0; it < 8; it++) {
              const l = col > 0 ? P[col - 1] : 1e9, r = col < P.length - 1 ? P[col + 1] : 1e9, lim = P[col] - cr * 1.1;
              if (l < lim && (l < r || (l === r && rnd() < .5))) col--; else if (r < lim) col++; else break;
            }
            if (P[col] + cr * 2 > PILE_H * Math.max(.2, 1 - ((PX0 + (col + .5) * cw - CX) / 480) ** 2)) burst(S, d.x, d.y, 2, S.cols[d.ci], 300, c * .6, .5);
            else { const q = { x: PX0 + (col + .5) * cw + rr(-.12, .12) * cw, y: FLOOR - P[col] - cr, ci: d.ci }; P[col] += cr * 1.72; S.pile.push(q); S.pileNew.push(q); }
            continue;
          }
        } else if (d.y > H + 30) continue;
        D[w++] = d;
      }
      D.length = w;
    }
    if (S.van.length) { for (const v of S.van) v.t += h; if (S.van[0].t > .3) S.van = S.van.filter(v => v.t <= .3); }
    if (S.pileNew.length > 4000) S.pileNew.length = 0, S.L && (S.L.full = true);
  },
  done: S => S.left <= 0,
  count(S) {
    if (S.left > 0) return Z.t('Left: {n}', { n: S.left });
    if (!(S.race && S.rank.length)) return Z.t('Field cleared!');
    const c = Z.t(TEAM_NAME[S.rank[0]]); return Z.t('{C} wins!', { c, C: cap1(c) });
  },
  draw(c, S, p) {
    const cr = p.cell * .94;
    const fl = S.fin >= 0 ? Math.max(0, 1 - (S.t - S.fin) / 1.2) : 0;
    c.strokeStyle = fl ? '#fff' : 'rgba(255,240,200,.85)';
    c.globalAlpha = .16 + fl * .3; c.lineWidth = 22 + fl * 30; c.beginPath(); c.arc(CX, CY, ARENA, 0, TAU); c.stroke();
    c.globalAlpha = 1; c.lineWidth = 6; c.beginPath(); c.arc(CX, CY, ARENA, 0, TAU); c.stroke();
    // cached field + pile layer: full render once, then erase popped cells / add settled pile cells incrementally
    if (!S.L) { const cv = mkCanvas(W, LH); S.L = cv ? { cv, x: cv.getContext('2d'), full: true } : { cv: null, full: true }; }
    const L = S.L, put = (x, q) => { const s = sprite(S.cols[q.ci], cr); x.drawImage(s.cv, q.x - s.sz / 2, q.y - LY - s.sz / 2); };
    if (L.cv) {
      const x = L.x;
      if (L.full) {
        x.clearRect(0, 0, W, LH);
        for (const q of S.cells) if (q.alive) put(x, q);
        for (const q of S.pile) put(x, q);
        L.full = false;
      } else {
        if (S.er.length) {
          x.globalCompositeOperation = 'destination-out'; x.fillStyle = '#000'; x.beginPath();
          for (const q of S.er) { x.moveTo(q.x + cr + 1, q.y - LY); x.arc(q.x, q.y - LY, cr + 1, 0, TAU); }
          x.fill(); x.globalCompositeOperation = 'source-over';
        }
        for (const q of S.pileNew) put(x, q);
      }
      c.drawImage(L.cv, 0, LY);
    } else {
      S.cols.forEach((col, ci) => {
        c.fillStyle = col; c.beginPath();
        for (const q of S.cells) if (q.alive && q.ci === ci) { c.moveTo(q.x + cr, q.y); c.arc(q.x, q.y, cr, 0, TAU); }
        for (const q of S.pile) if (q.ci === ci) { c.moveTo(q.x + cr, q.y); c.arc(q.x, q.y, cr, 0, TAU); }
        c.fill();
      });
    }
    S.er.length = 0; S.pileNew.length = 0;
    if (L.cv) {
      for (const v of S.van) {
        const u = v.t / .3, k = u < .3 ? 1 + u : 1.3 * (1 - (u - .3) / .7), s = sprite(S.cols[v.ci], cr);
        if (k <= 0) continue; c.globalAlpha = 1 - u * .4; c.drawImage(s.cv, v.x - s.sz * k / 2, v.y - s.sz * k / 2, s.sz * k, s.sz * k);
      }
      c.globalAlpha = 1;
      for (const d of S.deb) {
        if (d.y > 1700) continue; const s = sprite(S.cols[d.ci], cr);
        c.globalAlpha = d.y > 1540 ? (1700 - d.y) / 160 : 1; c.drawImage(s.cv, d.x - s.sz / 2, d.y - s.sz / 2);
      }
      c.globalAlpha = 1;
    }
    drawParts(c, S);
    if (fl > 0) { c.globalAlpha = fl; c.strokeStyle = '#fff'; c.lineWidth = 10 * fl; c.beginPath(); c.arc(CX, CY, ARENA * (1 - fl), 0, TAU); c.stroke(); c.globalAlpha = 1; }
    const shown = new Set();
    for (const b of S.balls) {
      if (!b.on) {
        if (shown.has(b.slot)) continue; shown.add(b.slot);
        c.globalAlpha = .6 + .3 * Math.sin(S.t * 12); drawBall(c, b, false); c.globalAlpha = 1; continue;
      }
      trail(c, b); drawBall(c, b, true);
      if (S.race) { c.strokeStyle = '#fff'; c.lineWidth = 4; c.beginPath(); c.arc(b.x, b.y, b.r, 0, TAU); c.stroke(); }
      if (b.win) crown(c, b.x, b.y - b.r - 8, Math.max(14, b.r * .7), b.win);
    }
    if (S.race) teamBar(c, S);
  },
  randomize(card, rng) {
    // Build several candidates and keep one whose quick headless run lasts a watchable 12–38 s.
    let best = null, bd = Infinity;
    for (let k = 0; k < 6; k++) {
      const p = candidate(card, rng), S = Z.makeSim(card.id, p, 1 + Math.floor(rng() * 1e6), true);
      while (S.left > 0 && S.t < 45) Z.advance(S, 1 / 30);
      const t = S.t, d = t < 12 ? 12 - t : t > 38 ? t - 38 : 0;
      if (d < bd) { bd = d; best = p; } if (!d) break;
    }
    return best;
  },
};
function candidate(card, rng) {
  const pick = a => a[Math.floor(rng() * a.length)], pk = a => pick(a)[0];
  const p = {
    cell: Math.round(8 + Math.pow(rng(), 1.4) * 13), shape: pk(SHAPES), pattern: pk(PATTERNS), bands: 3 + Math.floor(rng() * 8),
    palette: pick(Object.keys(PAL).filter(k => k !== 'mono')),
    wreckers: rng() < .6 ? 1 : 2 + Math.floor(rng() * 3), wR: 20 + Math.floor(rng() * 26),
    mode: 'through', evolve: rng() < .5 ? 'none' : rng() < .5 ? 'grow' : 'split', race: false,
    chain: rng() < .3 ? Math.round((.25 + rng() * .25) * 20) / 20 : 0, popfx: pk(FX),
    grav: 10 * Math.round(60 + rng() * 100), power: 10 * Math.round(3 + rng() * 12), kick: 10 * Math.round(100 + rng() * 60), trail: pick(['0', '10', '10', '36']),
  };
  const L = card.lock || {};
  if (L.race) {
    p.race = true; p.wreckers = 2 + Math.floor(rng() * 3); p.pattern = pick(RACE_PAT); p.wR = 20 + Math.floor(rng() * 16);
    p.cell = Math.max(p.cell, 9); if (p.evolve === 'split') p.evolve = 'none'; p.shape = pick(['circle', 'circle', 'hex', 'square', 'heart']); p.chain = 0;
  }
  if (L.pattern) p.pattern = L.pattern;
  if (L.shape) p.shape = L.shape;
  if (L.chain) { p.chain = Math.round((.35 + rng() * .2) * 20) / 20; p.pattern = pick(['random', 'random', 'checker', 'spiral', 'waves']); }
  if (L.evolve) p.evolve = L.evolve;
  if (!p.race && (p.evolve === 'split' || p.mode === 'through')) { p.wreckers = Math.min(p.wreckers, 2); p.wR = Math.min(p.wR, 34); }
  if (p.wreckers > 2) p.wR = Math.min(p.wR, 36);
  return p;
}
function crown(c, x, y, s, place) {
  c.fillStyle = place === 1 ? '#ffd34d' : place === 2 ? '#d9dde6' : '#d08a4a'; c.beginPath();
  c.moveTo(x - s, y); c.lineTo(x - s, y - s * .8); c.lineTo(x - s * .5, y - s * .35); c.lineTo(x, y - s); c.lineTo(x + s * .5, y - s * .35); c.lineTo(x + s, y - s * .8); c.lineTo(x + s, y); c.closePath(); c.fill();
}
// Race progress without any text: one bar per colour shrinks as that colour is cleared; finishers get a crown.
function teamBar(c, S) {
  const n = S.tl.length, sp = Math.min(220, 980 / n), bw = sp - 34, y = 1545;
  for (let k = 0; k < n; k++) {
    const x = CX + (k - (n - 1) / 2) * sp - bw / 2, pl = S.rank.indexOf(k), f = S.tt[k] ? S.tl[k] / S.tt[k] : 0;
    c.fillStyle = 'rgba(255,255,255,.12)'; c.fillRect(x, y - 7, bw, 14);
    c.fillStyle = TEAM[k]; c.fillRect(x, y - 7, bw * f, 14);
    if (pl >= 0) crown(c, x + bw / 2 + 16, y + 9, 16, pl + 1);
  }
}

Z.register('smash', E, [
  { id: 'smash', title: 'Will it clear the whole field?', name: 'Smash', desc: 'A heavy ball crushes a field of hundreds of colored balls.',
    def: { cell: 15, shape: 'circle', pattern: 'stripes', bands: 7, palette: 'rainbow', wreckers: 1, wR: 32, mode: 'through', evolve: 'none', race: false, chain: 0, popfx: 'shatter', grav: 1100, kick: 1300, power: 90, trail: '10' } },
  { id: 'smashspiral', title: 'Spiral Field', name: 'Spiral Field', desc: 'A rainbow spiral in a donut: the ball splits on impact and debris falls.',
    lock: { pattern: 'spiral' },
    def: { cell: 10, shape: 'ring', pattern: 'spiral', bands: 8, palette: 'rainbow', wreckers: 1, wR: 30, mode: 'through', evolve: 'split', race: false, chain: 0, popfx: 'fall', grav: 900, kick: 1300, power: 40, trail: '10' } },
  { id: 'smashrace', title: 'Which color wins?', name: 'Color Race', desc: 'Each ball only breaks its own color. Who clears their part first?',
    lock: { race: true },
    def: { cell: 12, shape: 'circle', pattern: 'sectors', bands: 4, palette: 'rainbow', wreckers: 4, wR: 30, mode: 'through', evolve: 'none', race: true, chain: 0, popfx: 'shatter', grav: 700, kick: 1350, power: 100, trail: '10' } },
  { id: 'smashheart', title: 'Will it break the heart?', name: 'Heart', desc: 'A heart-shaped field of rings: the ball grows with every hit as debris piles up below.',
    lock: { shape: 'heart', evolve: 'grow' },
    def: { cell: 10, shape: 'heart', pattern: 'rings', bands: 6, palette: 'candy', wreckers: 1, wR: 22, mode: 'through', evolve: 'grow', race: false, chain: 0, popfx: 'pile', grav: 1100, kick: 1300, power: 90, trail: '10' } },
  { id: 'smashchain', title: 'Chain Reaction', name: 'Chain Reaction', desc: 'Same-color neighbors pop in a chain, wiping out whole patches at once.',
    lock: { chain: true },
    def: { cell: 9, shape: 'hex', pattern: 'waves', bands: 7, palette: 'rainbow', wreckers: 1, wR: 30, mode: 'through', evolve: 'none', race: false, chain: .42, popfx: 'vanish', grav: 1000, kick: 1300, power: 90, trail: '10' } },
]);
})(globalThis.Z);
