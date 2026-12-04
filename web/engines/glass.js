/* Mode: glass (Множители за стеклом).
   Balls pass multiplier gates (×2, ×3 …): every pass clones the ball. The biggest multipliers sit behind GLASS.
   Glass is a destructible occupancy grid (4 px cells): balls bounce off intact glass, and every hard hit chips out
   a round, ball-shaped piece of about `chip`% of that glass shell at the impact point, so the glass is nibbled
   away hit by hit until balls can reach the big multiplier. No text is drawn: strength is shown with pips,
   a cool→hot colour ramp, gate size and glow. Layouts:
   - vault:   spawner at the top, a row of small gates, glass bubbles with medium gates, a funnel onto a glass orb
              with the jackpot inside, a tray below.
   - core:    zero-g round arena, rotating ring of small gates around a glass core holding the jackpot.
   - bubbles: zero-g round arena with three glass bubbles (thicker = bigger multiplier) and a few open gates.
   - plinko:  peg board over bins; the jackpot bins are covered by glass domes; a bin returns ×N balls to the top. */
(function (Z) {
'use strict';
const { W, H, CX, CY, TAU, ARENA, rnd, rr, clamp, pal, palOpts, pointHit, segHit, wallIn, collideAll, burst, drawParts, trail, R_, S_, TRAIL } = Z;

/* ---------- constants ---------- */
const CELL = 4, GW = W / CELL, GH = H / CELL, BW = Math.ceil(GW / 8), BH = Math.ceil(GH / 8);
const VALS = [2, 3, 5, 10, 25, 50];
const RAMP = ['#4dff8a', '#3fd8ff', '#b77bff', '#ff5cf0', '#ff7a3d', '#ffd23f'];
const vIdx = m => { let k = 0; for (let i = 0; i < VALS.length; i++) if (m >= VALS[i]) k = i; return k; };
const gCol = m => RAMP[vIdx(m)];
const gRad = m => 36 + vIdx(m) * 8;
const VMAX = 1300, CHIPV = 230, GAP = 10, MAXT = 80, REARM = 1.5;
const TINT = ['190,236,255', '175,200,255', '205,255,232'];
const SMALL = { x2: [2], x23: [2, 3], x235: [2, 3, 5] };

/* ---------- destructible glass ---------- */
function glassInit(S) {
  S.own = new Uint8Array(GW * GH); S.bc = new Uint16Array(BW * BH);
  S.pcs = []; S.cracks = []; S.gops = []; S.gdone = 0; S.hits = []; S.sh = []; S.fx = []; S.encs = [];
}
/* ring band (or arc a0..a1 of it) between radii ri..ro; a cell belongs to it if its centre is inside */
function addPiece(S, cx, cy, ri, ro, a0, a1, layer) {
  const id = S.pcs.length + 1, P = { id, cx, cy, ri, ro, a0, a1, layer, full: a1 - a0 >= TAU - 1e-9, n0: 0, n: 0 };
  const x0 = Math.max(0, Math.floor((cx - ro) / CELL)), x1 = Math.min(GW - 1, Math.ceil((cx + ro) / CELL));
  const y0 = Math.max(0, Math.floor((cy - ro) / CELL)), y1 = Math.min(GH - 1, Math.ceil((cy + ro) / CELL));
  for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) {
    const dx = (i + .5) * CELL - cx, dy = (j + .5) * CELL - cy, d = Math.hypot(dx, dy);
    if (d < ri || d > ro) continue;
    if (!P.full) { let a = Math.atan2(dy, dx); while (a < a0) a += TAU; if (a > a1) continue; }
    const k = j * GW + i; if (S.own[k]) continue;
    S.own[k] = id; P.n0++; S.bc[(j >> 3) * BW + (i >> 3)]++;
  }
  P.n = P.n0; S.pcs.push(P); return P;
}
/* fit L layers of thickness T between radius `inner` and `maxOuter` */
function fit(inner, T, L, maxOuter) {
  L = Math.max(1, Math.round(L)); T = Math.max(14, T);
  while (L > 1 && inner + L * 14 + (L - 1) * GAP > maxOuter) L--;
  T = Math.max(14, Math.min(T, (maxOuter - inner - (L - 1) * GAP) / L));
  return { T, L, outer: inner + L * T + (L - 1) * GAP };
}
/* L concentric layers; each layer is split into panes of about PANES ball-sized bites, so that one chip
   (`chip`% of a pane, 5% by default) is roughly the size of a ball */
function shell(S, cx, cy, inner, f, a0, a1, r) {
  const span = a1 - a0, paneA = 20 * Math.PI * (r * 1.15) ** 2;
  for (let k = 0; k < f.L; k++) {
    const ri = inner + k * (f.T + GAP), ro = ri + f.T, n = Math.max(1, Math.round(span / 2 * (ro * ro - ri * ri) / paneA)), off = rnd() * (span >= TAU - 1e-9 ? span / n : 0);
    for (let q = 0; q < n; q++) addPiece(S, cx, cy, ri, ro, a0 + off + q * span / n, a0 + off + (q + 1) * span / n, f.L - 1 - k);
  }
}
/* ball vs remaining glass: push out along the summed penetration normal, bounce, maybe chip */
function glassHit(S, p, b, e) {
  const r = b.r, x0 = Math.max(0, Math.floor((b.x - r) / CELL)), x1 = Math.min(GW - 1, Math.floor((b.x + r) / CELL));
  const y0 = Math.max(0, Math.floor((b.y - r) / CELL)), y1 = Math.min(GH - 1, Math.floor((b.y + r) / CELL));
  if (x0 > x1 || y0 > y1) return;
  let any = 0;
  for (let j = y0 >> 3; j <= y1 >> 3; j++) for (let i = x0 >> 3; i <= x1 >> 3; i++) any += S.bc[j * BW + i];
  if (!any) return;
  const own = S.own, r2 = r * r; let sx = 0, sy = 0, dm = 0, pc = 0;
  for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) {
    const k = j * GW + i; if (!own[k]) continue;
    const qx = clamp(b.x, i * CELL, i * CELL + CELL), qy = clamp(b.y, j * CELL, j * CELL + CELL);
    let dx = b.x - qx, dy = b.y - qy; const d2 = dx * dx + dy * dy; if (d2 >= r2) continue;
    let d = Math.sqrt(d2), dep;
    if (d > 1e-6) { dx /= d; dy /= d; dep = r - d; }
    else { dx = b.x - (i + .5) * CELL; dy = b.y - (j + .5) * CELL; d = Math.hypot(dx, dy); if (d < 1e-6) { dx = -b.vx; dy = -b.vy; d = Math.hypot(dx, dy) || 1; } dx /= d; dy /= d; dep = r; }
    sx += dx * dep; sy += dy * dep; if (dep > dm) { dm = dep; pc = own[k]; }
  }
  if (!dm) return;
  const l = Math.hypot(sx, sy); if (l < 1e-9) return;
  const nx = sx / l, ny = sy / l, vn = b.vx * nx + b.vy * ny;
  b.x += nx * dm; b.y += ny * dm;
  if (vn < 0) {
    b.vx -= (1 + e) * vn * nx; b.vy -= (1 + e) * vn * ny;
    if (-vn > CHIPV && b.cd <= 0 && !S.fin) { b.cd = .06; chip(S, p, S.pcs[pc - 1], b.x - nx * r, b.y - ny * r, nx, ny); }
  }
}
function crackLines(x, y, r0, r1, n) {
  const out = [];
  for (let i = 0; i < n; i++) {
    let a = rnd() * TAU, d = r0; const L = rr(r1 * .6, r1), pts = [[x + Math.cos(a) * d, y + Math.sin(a) * d]];
    while (d < L) { d += rr(5, 11); a += rr(-.35, .35); pts.push([x + Math.cos(a) * d, y + Math.sin(a) * d]); }
    out.push(pts);
  }
  return out;
}
/* One hit on piece P at contact point (px,py); (nx,ny) points from the glass towards the ball.
   Removes the `chip`% of P's original cells that are nearest to a point just inside the glass: a disc. */
function chip(S, p, P, px, py, nx, ny) {
  if (!P || P.n <= 0) return;
  const tgt = Math.max(1, Math.round(P.n0 * p.chip / 100)), rc0 = Math.sqrt(tgt / Math.PI) * CELL;
  const hard = Math.max(1, Math.round(p.hard));
  if (hard > 1) {
    let cr = null;
    for (const q of S.cracks) if (q.P === P && Math.hypot(q.x - px, q.y - py) < rc0 * 1.2) { cr = q; break; }
    if (!cr) { cr = { P, x: px, y: py, n: 0 }; S.cracks.push(cr); }
    cr.n++;
    if (cr.n < hard) {
      S.gops.push({ t: 'crack', P, x: px, y: py, cr: crackLines(px, py, 0, rc0 * (1 + cr.n * .4), 5 + cr.n * 2) });
      S.hits.push({ pc: P.id, x: px, y: py, rem: 0, tgt, rc0 });
      S.fx.push({ x: px, y: py, t: 0, r: rc0 * .8 }); S.sfx(11 + ((rnd() * 3) | 0), .07);
      return;
    }
    S.cracks.splice(S.cracks.indexOf(cr), 1);
  }
  const cx = px - nx * rc0 * .6, cy = py - ny * rc0 * .6, Rs = rc0 * 1.5 + CELL * .5, own = S.own;
  const i0 = Math.max(0, Math.floor((cx - Rs) / CELL)), i1 = Math.min(GW - 1, Math.floor((cx + Rs) / CELL));
  const j0 = Math.max(0, Math.floor((cy - Rs) / CELL)), j1 = Math.min(GH - 1, Math.floor((cy + Rs) / CELL));
  const cand = [];
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const k = j * GW + i; if (own[k] !== P.id) continue;
    const dx = (i + .5) * CELL - cx, dy = (j + .5) * CELL - cy, d2 = dx * dx + dy * dy;
    if (d2 <= Rs * Rs) cand.push(Math.round(d2 * 64) * 1e6 + k);
  }
  if (!cand.length) return;
  cand.sort((a, b) => a - b);
  const n = Math.min(tgt, cand.length); let sx = 0, sy = 0, dmax = 0;
  for (let q = 0; q < n; q++) {
    const k = cand[q] % 1e6, i = k % GW, j = (k - i) / GW;
    own[k] = 0; S.bc[(j >> 3) * BW + (i >> 3)]--;
    sx += (i + .5) * CELL; sy += (j + .5) * CELL; dmax = Math.max(dmax, Math.floor(cand[q] / 1e6) / 64);
  }
  P.n -= n;
  const rho = Math.sqrt(dmax) + CELL * .75;
  S.hits.push({ pc: P.id, x: px, y: py, cx, cy, rem: n, tgt, rc0, rho, mx: sx / n, my: sy / n });
  S.gops.push({ t: 'hole', P, x: cx, y: cy, r: rho, cr: crackLines(cx, cy, rho * .85, rho * rr(1.5, 2.3), 4 + ((rnd() * 4) | 0)) });
  S.fx.push({ x: px, y: py, t: 0, r: rho });
  if (S.sh.length < 420) for (let q = 0; q < 9; q++) {
    const s = rr(120, 520), side = rnd() < .65 ? -1 : 1, a = Math.atan2(ny * side, nx * side) + rr(-1.1, 1.1);
    S.sh.push({ x: cx + rr(-rho, rho) * .6, y: cy + rr(-rho, rho) * .6, vx: Math.cos(a) * s, vy: Math.sin(a) * s, a: rnd() * TAU, va: rr(-14, 14), s: rr(3, 8), l: rr(.5, .9) });
  }
  S.sfx(12 + ((rnd() * 4) | 0), .13);
}

/* ---------- balls & gates ---------- */
function mk(S, p, x, y, vx, vy, gen, mask) {
  return { x, y, vx, vy, r: p.ballR, c: pal(p.palette, Math.min(1, gen / 5)), gen, mask, cd: 0, out: 0, tr: [] };
}
function gate(S, x, y, m, glass) {
  const g = { x, y, m, r: gRad(m), col: gCol(m), bit: 1 << S.gates.length, glass: !!glass, rot: rnd() * TAU, f: 0, n: 0 };
  S.gates.push(g); return g;
}
const room = (S, p) => Math.max(0, p.maxBalls - S.balls.length - S.q);
function multiply(S, p, b, g, add) {
  g.f = 1; g.n++; S.muls++;
  const k = vIdx(g.m), big = k >= 3;
  S.fx.push({ x: g.x, y: g.y, t: 0, r: g.r, c: g.col, big: true });
  S.sfx(clamp(3 + k * 2, 0, 15), big ? .4 : .16);
  burst(S, b.x, b.y, Math.min(24, 6 + add), g.col, 380 + k * 80, 8, .55);
  const s0 = Math.max(250, Math.hypot(b.vx, b.vy)), a0 = Math.atan2(b.vy, b.vx);
  for (let i = 0; i < add; i++) {
    let a, s;
    if (big || S.zeroG) { a = rnd() * TAU; s = big ? rr(450, 800) : s0 * rr(.8, 1.1); }
    else { a = a0 + rr(-1, 1); s = s0 * rr(.7, 1.05); }
    const q = rr(0, .7), x = b.x + (g.x - b.x) * q + rr(-3, 3), y = b.y + (g.y - b.y) * q + rr(-3, 3);
    S.balls.push(mk(S, p, x, y, Math.cos(a) * s, Math.sin(a) * s, b.gen + 1, b.mask));
  }
  b.gen++; b.c = pal(p.palette, Math.min(1, b.gen / 5));
}

/* ---------- layouts ---------- */
function statics(S) { // spatial buckets for pegs, bounding boxes for segments
  S.pg = new Map();
  for (const q of S.pegs) { const k = Math.floor(q.x / 64) * 1000 + Math.floor(q.y / 64); let a = S.pg.get(k); if (!a) S.pg.set(k, a = []); a.push(q); }
  S.segs = S.segs.map(s => ({ x1: s[0], y1: s[1], x2: s[2], y2: s[3], l: Math.min(s[0], s[2]), r: Math.max(s[0], s[2]), t: Math.min(s[1], s[3]), b: Math.max(s[1], s[3]) }));
}
function buildVault(S, p) {
  const r = p.ballR, big = +p.big, sm = SMALL[p.small] || SMALL.x23;
  S.box = { L: 110, R: 970, T: 250, B: 1730 }; S.grav = p.grav; S.spawn = { x: CX, y: 330, w: 24 };
  for (let row = 0; row < 4; row++) for (let i = 0; i < 10; i++) {
    const x = 160 + i * 96 + (row % 2 ? 48 : 0), y = 430 + row * 58; if (x > 940) continue; S.pegs.push({ x, y, r: 7 });
  }
  const n = clamp(Math.round(p.gates), 1, 6);
  for (let i = 0; i < n; i++) gate(S, n === 1 ? CX : 220 + i / (n - 1) * 640, 700 + (i % 2 ? 30 : -10), sm[i % sm.length]);
  const mid = big >= 25 ? [5, 10] : [5, 5];
  [[320, mid[0]], [760, mid[1]]].forEach(([x, m]) => {
    const inner = gRad(m) + 2 * r + 8, f = fit(inner, p.thick, Math.min(2, p.layers), 105), y = 900;
    const g = gate(S, x, y, m, true); shell(S, x, y, inner, f, -Math.PI, Math.PI, r); S.encs.push({ cx: x, cy: y, ri: inner, ro: f.outer, g });
  });
  const inner = gRad(big) + 2 * r + 10, f = fit(inner, p.thick, p.layers, 210), oy = 1110 + f.outer;
  const jg = gate(S, CX, oy, big, true); shell(S, CX, oy, inner, f, -Math.PI, Math.PI, r);
  S.encs.push({ cx: CX, cy: oy, ri: inner, ro: f.outer, g: jg }); S.main = jg;
  const fd = f.outer + 2 * r + 16, ex = fd * Math.sin(.75), ey = oy - fd * Math.cos(.75);
  S.segs.push([110, 1015, CX - ex, ey], [970, 1015, CX + ex, ey]);
}
function buildCore(S, p) {
  const r = p.ballR, big = +p.big, sm = SMALL[p.small] || SMALL.x23;
  S.arena = true; S.zeroG = true;
  const inner = gRad(big) + 2 * r + 10, f = fit(inner, p.thick, p.layers, 205);
  const jg = gate(S, CX, CY, big, true); shell(S, CX, CY, inner, f, -Math.PI, Math.PI, r);
  S.encs.push({ cx: CX, cy: CY, ri: inner, ro: f.outer, g: jg }); S.main = jg;
  const n = clamp(Math.round(p.gates), 2, 8), R = (f.outer + ARENA) / 2 + 6;
  for (let i = 0; i < n; i++) { const g = gate(S, CX + R, CY, sm[i % sm.length]); g.orb = { R, a: i * TAU / n, s: p.spin }; }
  S.ringR = R;
}
function buildBubbles(S, p) {
  const r = p.ballR, big = +p.big, sm = SMALL[p.small] || SMALL.x23;
  S.arena = true; S.zeroG = true;
  const vals = big === 10 ? [3, 5, 10] : [5, 10, big], Ls = [1, Math.min(2, p.layers), p.layers];
  vals.forEach((m, i) => {
    const a = -Math.PI / 2 + i * TAU / 3, x = CX + Math.cos(a) * 248, y = CY + Math.sin(a) * 248;
    const inner = gRad(m) + 2 * r + 8, f = fit(inner, p.thick, Ls[i], 186);
    const g = gate(S, x, y, m, true); shell(S, x, y, inner, f, -Math.PI, Math.PI, r); S.encs.push({ cx: x, cy: y, ri: inner, ro: f.outer, g });
    if (i === 2) S.main = g;
  });
  const n = clamp(Math.round(p.gates), 1, 4);
  for (let i = 0; i < n; i++) {
    if (i === 0) { gate(S, CX, CY, sm[0]); continue; }
    const a = -Math.PI / 2 + Math.PI / 3 + (i - 1) * TAU / 3; gate(S, CX + Math.cos(a) * 335, CY + Math.sin(a) * 335, sm[i % sm.length]);
  }
}
function buildPlinko(S, p) {
  const r = p.ballR, big = +p.big, sm = SMALL[p.small] || SMALL.x23;
  S.box = { L: 100, R: 980, T: 250, B: 1760 }; S.grav = p.grav; S.spawn = { x: CX, y: 320, w: 80 };
  for (let row = 0; row < 9; row++) for (let i = 0; i < 11; i++) {
    const x = 140 + i * 88 + (row % 2 ? 44 : 0), y = 430 + row * 88; if (x > 950) continue; S.pegs.push({ x, y, r: 7 });
  }
  const ws = [76, 84, 112, 84, 168, 84, 112, 84, 76], mid = big >= 25 ? 10 : 5, s1 = sm[0], s2 = sm[sm.length > 1 ? 1 : 0];
  const ms = [0, s1, mid, s2, big, s2, mid, s1, 0], top = 1290, dy = 1300; S.trig = 1420; S.bins = [];
  let x = 100;
  ws.forEach((w, i) => {
    const bn = { x0: x, x1: x + w, m: ms[i], glass: i === 2 || i === 4 || i === 6, col: ms[i] ? gCol(ms[i]) : '#000', f: 0 };
    if (bn.glass) {
      const L = i === 4 ? p.layers : Math.max(1, p.layers - 1), half = w / 2;
      let f = fit(2 * r + 6, p.thick, L, half);
      const ri = half - f.L * f.T - (f.L - 1) * GAP;
      shell(S, x + half, dy, ri, f, Math.PI, TAU, r);
      bn.g = { x: x + half, y: S.trig + 40, m: ms[i], r: half, col: bn.col, glass: true, f: 0, n: 0 };
      S.encs.push({ cx: x + half, cy: dy, ri, ro: half, half: true, top, x0: x, x1: x + w, g: bn.g });
      if (i === 4) S.main = bn.g;
    }
    S.bins.push(bn); x += w;
  });
  for (let i = 1; i < ws.length; i++) S.segs.push([S.bins[i].x0, top, S.bins[i].x0, 1760]);
}

/* ---------- engine ---------- */
const E = {
  CELL, GW, GH,
  params: [
    S_('layout', 'Сцена', [['vault', 'Стеклянный сейф'], ['core', 'Стеклянное ядро'], ['bubbles', 'Стеклянные пузыри'], ['plinko', 'Плинко с куполами']]),
    S_('small', 'Обычные множители', [['x2', '×2'], ['x23', '×2 и ×3'], ['x235', '×2, ×3, ×5']]),
    S_('big', 'Главный множитель за стеклом', [[10, '×10'], [25, '×25'], [50, '×50']]),
    R_('gates', 'Обычных множителей', 1, 8, 1), R_('start', 'Шариков в начале', 1, 20, 1),
    R_('rate', 'Новых шариков в секунду', 0, 6, .5),
    R_('chip', 'Размер скола, % стекла', 2, 12, .5), R_('hard', 'Ударов на один скол', 1, 4, 1),
    R_('thick', 'Толщина стекла', 14, 44, 1), R_('layers', 'Слоёв стекла', 1, 3, 1),
    R_('ballR', 'Размер шарика', 6, 13, 1), R_('grav', 'Гравитация', 600, 2400, 10), R_('speed', 'Скорость (невесомость)', 300, 1000, 10),
    R_('spin', 'Вращение множителей', 0, 1.5, .05), R_('bounce', 'Упругость', .2, .9, .01),
    R_('maxBalls', 'Максимум шариков', 200, 1500, 10), S_('palette', 'Палитра', palOpts), TRAIL,
  ],
  init(S, p) {
    glassInit(S);
    S.gates = []; S.pegs = []; S.segs = []; S.log = []; S.q = 0; S.qg = []; S.muls = 0; S.fin = 0; S.spT = 0; S.seed0 = Math.round(p.start);
    S.box = null; S.arena = false; S.zeroG = false; S.grav = 0; S.bins = null; S.main = null; S.spawn = null;
    const lay = ['vault', 'core', 'bubbles', 'plinko'].includes(p.layout) ? p.layout : 'vault'; S.lay = lay;
    ({ vault: buildVault, core: buildCore, bubbles: buildBubbles, plinko: buildPlinko })[lay](S, p);
    statics(S);
    for (const g of S.gates) if (g.orb) { g.x = CX + Math.cos(g.orb.a) * g.orb.R; g.y = CY + Math.sin(g.orb.a) * g.orb.R; }
    if (S.arena) { // start balls in free space
      for (let i = 0; i < S.seed0; i++) {
        let x, y, t = 0;
        do { const a = rnd() * TAU, d = rr(0, ARENA - p.ballR - 10); x = CX + Math.cos(a) * d; y = CY + Math.sin(a) * d; t++; }
        while (t < 300 && (S.encs.some(e => Math.hypot(x - e.cx, y - e.cy) < e.ro + p.ballR + 6) || S.gates.some(g => Math.hypot(x - g.x, y - g.y) < g.r + p.ballR)));
        const a = rnd() * TAU; S.balls.push(mk(S, p, x, y, Math.cos(a) * p.speed, Math.sin(a) * p.speed, 0, 0));
      }
      S.seed0 = 0;
    }
    S.bb = null; // glass canvas bbox
    if (S.pcs.length) {
      let l = 1e9, t = 1e9, r = -1e9, b = -1e9;
      for (const P of S.pcs) { l = Math.min(l, P.cx - P.ro); r = Math.max(r, P.cx + P.ro); t = Math.min(t, P.cy - P.ro); b = Math.max(b, P.cy + P.ro); }
      S.bb = { x: Math.floor(l - 6), y: Math.floor(t - 6), w: Math.ceil(r - l + 12), h: Math.ceil(b - t + 12) };
    }
    S.gcv = undefined;
  },
  step(S, p, h) {
    const B = S.balls, e = p.bounce;
    // spawner: queued balls (returned by plinko bins) first, then seed balls, then a steady stream
    if (S.spawn && !S.fin) {
      S.spT -= h;
      if (S.spT <= 0) {
        let n = 0, gen = 0, w = S.spawn.w;
        if (S.q > 0) { n = 1; S.q--; S.spT = 1 / 160; gen = S.qg.length ? S.qg.shift() : 1; w = 200; }
        else if (S.seed0 > 0) { n = 1; S.seed0--; S.spT = .12; }
        else if (p.rate > 0) { n = room(S, p) > 0 ? 1 : 0; S.spT = 1 / p.rate; }
        else { n = B.length < 2 ? 1 : 0; S.spT = .5; }
        for (let i = 0; i < n; i++) B.push(mk(S, p, S.spawn.x + rr(-w, w), S.spawn.y + rr(-6, 6), rr(-70, 70), rr(20, 120), gen, 0));
      }
    }
    for (const g of S.gates) {
      g.f = Math.max(0, g.f - h * 2.2); g.rot += h * (.35 + vIdx(g.m) * .12);
      if (g.orb) { g.orb.a += g.orb.s * h; g.x = CX + Math.cos(g.orb.a) * g.orb.R; g.y = CY + Math.sin(g.orb.a) * g.orb.R; }
    }
    if (S.bins) for (const bn of S.bins) bn.f = Math.max(0, bn.f - h * 2.2);
    const gv = S.grav * h;
    for (const b of B) {
      b.px = b.x; b.py = b.y; b.vy += gv; const s = Math.hypot(b.vx, b.vy); if (s > VMAX) { b.vx *= VMAX / s; b.vy *= VMAX / s; }
      b.x += b.vx * h; b.y += b.vy * h; b.cd -= h;
    }
    collideAll(B, S.zeroG ? 1 : .35);
    for (const b of B) {
      if (S.box) {
        const bx = S.box;
        if (b.x < bx.L + b.r) { b.x = bx.L + b.r; if (b.vx < 0) b.vx = -b.vx * e; }
        if (b.x > bx.R - b.r) { b.x = bx.R - b.r; if (b.vx > 0) b.vx = -b.vx * e; }
        if (b.y < bx.T) { b.y = bx.T; if (b.vy < 0) b.vy = 0; }
        if (b.y > bx.B - b.r) { b.y = bx.B - b.r; if (b.vy > 0) { b.vy = -b.vy * e * .5; b.vx *= .985; } }
      }
      if (S.arena) wallIn(b, CX, CY, ARENA, 1);
      for (const s of S.segs) if (b.x + b.r > s.l && b.x - b.r < s.r && b.y + b.r > s.t && b.y - b.r < s.b) segHit(b, s.x1, s.y1, s.x2, s.y2, e);
      if (S.pegs.length) {
        const gx = Math.floor(b.x / 64), gy = Math.floor(b.y / 64);
        for (let ox = -1; ox <= 1; ox++) for (let oy = -1; oy <= 1; oy++) {
          const a = S.pg.get((gx + ox) * 1000 + gy + oy); if (!a) continue;
          for (const q of a) if (pointHit(b, q.x, q.y, q.r, e)) b.vx += rr(-20, 20);
        }
      }
      glassHit(S, p, b, S.zeroG ? 1 : e);
      // safety net: a ball squeezed into a crevice narrower than itself never ends a step with its centre in glass
      const ci = Math.floor(b.x / CELL), cj = Math.floor(b.y / CELL);
      if (ci >= 0 && cj >= 0 && ci < GW && cj < GH && S.own[cj * GW + ci]) { b.x = b.px; b.y = b.py; b.vx *= -.3; b.vy *= -.3; }
    }
    if (S.zeroG) for (const b of B) { // keep a lively, roughly constant speed
      const s = Math.hypot(b.vx, b.vy);
      if (s < 1e-3) { const a = rnd() * TAU; b.vx = Math.cos(a) * p.speed; b.vy = Math.sin(a) * p.speed; }
      else { const k = 1 + (p.speed / s - 1) * Math.min(1, h * 2.5); b.vx *= k; b.vy *= k; }
    }
    if (!S.fin) {
      const n0 = B.length;
      for (let i = 0; i < n0; i++) {
        const b = B[i];
        for (const g of S.gates) {
          const dx = b.x - g.x, dy = b.y - g.y, d2 = dx * dx + dy * dy;
          if (b.mask & g.bit) { // the main multiplier re-arms for a ball that stayed away from it for a while
            if (g === S.main && d2 > (g.r + b.r) ** 2) { if (!b.out) b.out = S.t; else if (S.t - b.out > REARM) { b.mask &= ~g.bit; b.out = 0; } }
            else if (g === S.main) b.out = 0;
            continue;
          }
          if (d2 > g.r * g.r) continue;
          b.mask |= g.bit; const rm = room(S, p), add = Math.min(g.m - 1, rm);
          S.log.push({ m: g.m, add, room: rm, glass: g.glass, g, t: S.t }); multiply(S, p, b, g, add);
        }
        if (S.bins && b.y > S.trig) {
          const bn = S.bins.find(q => b.x >= q.x0 && b.x < q.x1); b.dead = true;
          if (!bn || !bn.m) { burst(S, b.x, b.y, 4, '#666', 200, 6, .4); continue; }
          const rm = room(S, p), add = Math.min(bn.m - 1, rm);
          S.log.push({ m: bn.m, add, room: rm, glass: bn.glass, g: bn.g, t: S.t, bin: true }); S.q += add + 1; S.muls++; for (let k = 0; k <= add && S.qg.length < 2000; k++) S.qg.push(Math.min(9, (b.gen || 0) + 1));
          bn.f = 1; if (bn.g) bn.g.n++;
          burst(S, b.x, b.y, Math.min(20, 5 + add), bn.col, 420, 8, .5);
          S.sfx(clamp(3 + vIdx(bn.m) * 2, 0, 15), vIdx(bn.m) >= 3 ? .4 : .15);
        }
      }
      if (S.bins) S.balls = S.balls.filter(b => !b.dead);
      if (S.balls.length + S.q >= p.maxBalls || S.t > MAXT) E.finale(S);
    } else {
      // finale: glass gone, balls pop in a wave from the main multiplier outwards
      const k = (S.t - S.fin - .35) / 1.4;
      if (k > 0) {
        const n = Math.ceil(S.popN * Math.min(1, k));
        while (S.popped < n) {
          const b = S.popL[S.popped++]; b.dead = true;
          if (S.parts.length < 4200) burst(S, b.x, b.y, 3, b.c, 520, 9, .9);
          if (S.popped % 9 === 0) S.sfx((S.popped / 9) % 16, .1);
        }
        S.balls = S.balls.filter(b => !b.dead);
      }
    }
    for (const f of S.fx) f.t += h; if (S.fx.length) S.fx = S.fx.filter(f => f.t < (f.big ? .5 : .3));
    const sg = S.zeroG ? 300 : 1300;
    for (const s of S.sh) { s.vy += sg * h; s.vx *= 1 - h; s.x += s.vx * h; s.y += s.vy * h; s.a += s.va * h; s.l -= h; }
    if (S.sh.length) S.sh = S.sh.filter(s => s.l > 0);
  },
  finale(S) {
    if (S.fin) return; S.fin = S.t || 1e-6; S.q = 0; S.qg = [];
    for (const P of S.pcs) { // the remaining glass shatters
      if (P.n <= 0) continue; const n = Math.min(60, Math.ceil(P.n / 25));
      for (let i = 0; i < n && S.sh.length < 900; i++) {
        const a = P.full ? rnd() * TAU : rr(P.a0, P.a1), d = rr(P.ri, P.ro), s = rr(150, 650);
        S.sh.push({ x: P.cx + Math.cos(a) * d, y: P.cy + Math.sin(a) * d, vx: Math.cos(a) * s, vy: Math.sin(a) * s, a: rnd() * TAU, va: rr(-14, 14), s: rr(4, 10), l: rr(.7, 1.3) });
      }
      P.n = 0;
    }
    S.own.fill(0); S.bc.fill(0);
    const m = S.main || { x: CX, y: CY };
    S.popL = S.balls.slice().sort((a, b) => Math.hypot(a.x - m.x, a.y - m.y) - Math.hypot(b.x - m.x, b.y - m.y));
    S.popN = S.popL.length; S.popped = 0;
    S.fx.push({ x: m.x, y: m.y, t: 0, r: 120, c: '#ffffff', big: true });
    S.sfx(15, .5);
  },
  done: S => !!S.fin && S.balls.length === 0 && S.t - S.fin > 2,
  count: (S, p) => `Шариков: ${Math.min(p.maxBalls, S.balls.length + S.q)}`,
  draw(c, S, p) {
    drawScene(c, S);
    for (const g of S.gates) drawGate(c, g, S);
    if (S.bins) drawBins(c, S);
    if (+p.trail) for (const b of S.balls) trail(c, b);
    const by = new Map(); // balls batched by colour
    for (const b of S.balls) { let a = by.get(b.c); if (!a) by.set(b.c, a = []); a.push(b); }
    for (const [col, a] of by) { c.fillStyle = col; c.beginPath(); for (const b of a) { c.moveTo(b.x + b.r, b.y); c.arc(b.x, b.y, b.r, 0, TAU); } c.fill(); }
    c.fillStyle = 'rgba(255,255,255,.45)'; c.beginPath();
    for (const b of S.balls) { const x = b.x - b.r * .32, y = b.y - b.r * .32, q = b.r * .34; c.moveTo(x + q, y); c.arc(x, y, q, 0, TAU); }
    c.fill();
    drawGlass(c, S);
    for (const f of S.fx) { // impact / multiplication flashes
      const k = f.t / (f.big ? .5 : .3); c.globalAlpha = (1 - k) * .85; c.strokeStyle = f.c || '#e8fbff';
      c.lineWidth = f.big ? 8 * (1 - k) + 2 : 3; c.beginPath(); c.arc(f.x, f.y, f.r * (f.big ? 1 + k * 1.6 : .6 + k * .8), 0, TAU); c.stroke();
    }
    c.globalAlpha = 1;
    c.fillStyle = 'rgba(215,245,255,.85)'; c.strokeStyle = 'rgba(255,255,255,.95)'; c.lineWidth = 1;
    for (const s of S.sh) { // glass shards
      c.globalAlpha = clamp(s.l * 1.6, 0, 1); const co = Math.cos(s.a) * s.s, si = Math.sin(s.a) * s.s;
      c.beginPath(); c.moveTo(s.x + co, s.y + si); c.lineTo(s.x - si * .7 - co * .4, s.y + co * .7 - si * .4); c.lineTo(s.x + si * .5 - co * .6, s.y - co * .5 - si * .6); c.closePath(); c.fill(); c.stroke();
    }
    c.globalAlpha = 1;
    drawParts(c, S);
  },
};

/* ---------- drawing ---------- */
function drawScene(c, S) {
  c.lineCap = 'round'; c.lineJoin = 'round';
  if (S.arena) {
    c.fillStyle = 'rgba(255,255,255,.03)'; c.beginPath(); c.arc(CX, CY, ARENA, 0, TAU); c.fill();
    c.strokeStyle = 'rgba(255,255,255,.6)'; c.lineWidth = 6; c.stroke();
    if (S.ringR) { c.strokeStyle = 'rgba(255,255,255,.08)'; c.lineWidth = 2; c.setLineDash([6, 14]); c.beginPath(); c.arc(CX, CY, S.ringR, 0, TAU); c.stroke(); c.setLineDash([]); }
  }
  if (S.box) {
    const b = S.box;
    c.fillStyle = 'rgba(255,255,255,.025)'; c.fillRect(b.L, 300, b.R - b.L, b.B - 300);
    c.strokeStyle = 'rgba(255,255,255,.5)'; c.lineWidth = 6; c.beginPath(); c.moveTo(b.L - 3, 300); c.lineTo(b.L - 3, b.B + 3);
    if (S.lay === 'vault') c.lineTo(b.R + 3, b.B + 3); else c.moveTo(b.R + 3, b.B + 3);
    c.lineTo(b.R + 3, 300); c.stroke();
  }
  if (S.spawn) {
    const s = S.spawn; c.fillStyle = 'rgba(255,255,255,.14)'; c.strokeStyle = 'rgba(255,255,255,.55)'; c.lineWidth = 4;
    c.beginPath(); c.moveTo(s.x - s.w - 60, s.y - 40); c.lineTo(s.x + s.w + 60, s.y - 40); c.lineTo(s.x + s.w + 14, s.y - 4); c.lineTo(s.x - s.w - 14, s.y - 4); c.closePath(); c.fill(); c.stroke();
  }
  c.strokeStyle = 'rgba(255,255,255,.55)'; c.lineWidth = 7; c.beginPath();
  for (const s of S.segs) { c.moveTo(s.x1, s.y1); c.lineTo(s.x2, s.y2); } c.stroke();
  if (S.pegs.length) { c.fillStyle = 'rgba(255,255,255,.75)'; c.beginPath(); for (const q of S.pegs) { c.moveTo(q.x + q.r, q.y); c.arc(q.x, q.y, q.r, 0, TAU); } c.fill(); }
}
function pips(c, x, y, m, R, rot, col) {
  c.fillStyle = col; c.beginPath();
  const ring = (n, r0, a0) => { const ds = Math.min(R * .12, Math.PI * r0 / n * .55); for (let i = 0; i < n; i++) { const a = a0 + i * TAU / n, px = x + Math.cos(a) * r0, py = y + Math.sin(a) * r0; c.moveTo(px + ds, py); c.arc(px, py, ds, 0, TAU); } };
  if (m <= 10) ring(m, R * .6, rot);
  else if (m <= 25) ring(m, R * .68, rot);
  else { ring(25, R * .74, rot); ring(m - 25, R * .48, -rot); }
  c.fill();
}
function drawGate(c, g, S) {
  const k = vIdx(g.m), big = k >= 3, R = g.r * (1 + .05 * Math.sin(S.t * (3 + k)) + g.f * .25);
  c.globalAlpha = .1 + k * .03 + g.f * .35; c.fillStyle = g.col;
  c.beginPath(); c.arc(g.x, g.y, R * (1.45 + k * .1), 0, TAU); c.fill();
  c.globalAlpha = .16 + g.f * .3; c.beginPath(); c.arc(g.x, g.y, R, 0, TAU); c.fill();
  c.globalAlpha = 1; c.strokeStyle = g.col; c.lineWidth = big ? 7 : 5; c.beginPath(); c.arc(g.x, g.y, R, 0, TAU); c.stroke();
  if (big) { c.globalAlpha = .5; c.lineWidth = 2; c.beginPath(); c.arc(g.x, g.y, R + 9 + 3 * Math.sin(S.t * 5), 0, TAU); c.stroke(); c.globalAlpha = 1; }
  pips(c, g.x, g.y, g.m, R, g.rot, g.f > .5 ? '#ffffff' : g.col);
}
function drawBins(c, S) {
  for (const bn of S.bins) {
    const w = bn.x1 - bn.x0, x = bn.x0, y0 = 1290, y1 = 1760;
    if (!bn.m) { // drain: a dark slot
      const g = c.createLinearGradient(0, y0, 0, y1); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,.8)');
      c.fillStyle = g; c.fillRect(x + 4, y0, w - 8, y1 - y0); continue;
    }
    const k = vIdx(bn.m), f = bn.f;
    const gr = c.createLinearGradient(0, y0, 0, y1); gr.addColorStop(0, bn.col); gr.addColorStop(1, 'rgba(0,0,0,0)');
    c.globalAlpha = .16 + k * .04 + f * .4; c.fillStyle = gr; c.fillRect(x + 4, y0 + 10, w - 8, y1 - y0 - 10);
    c.globalAlpha = 1; c.fillStyle = bn.col; c.fillRect(x + 6, S.trig + 8, w - 12, 8);
    const cols = Math.max(1, Math.floor((w - 16) / 18)), rows = Math.ceil(bn.m / cols), ds = 5.5 + k * .4;
    c.fillStyle = f > .5 ? '#fff' : bn.col; c.beginPath();
    for (let i = 0; i < bn.m; i++) {
      const cx = x + w / 2 + ((i % cols) - (Math.min(cols, bn.m) - 1) / 2) * 18, cy = S.trig + 50 + Math.floor(i / cols) * 18 - (rows - 1) * 2;
      c.moveTo(cx + ds, cy); c.arc(cx, cy, ds, 0, TAU);
    }
    c.fill();
    if (bn.glass) { c.globalAlpha = .2 + .1 * Math.sin(S.t * 4) + f * .4; c.fillStyle = bn.col; c.beginPath(); c.arc(x + w / 2, 1300, w * .42, Math.PI, TAU); c.fill(); c.globalAlpha = 1; }
  }
}
function band(g, P) {
  g.beginPath();
  if (P.full) { g.arc(P.cx, P.cy, P.ro, 0, TAU); g.moveTo(P.cx + P.ri, P.cy); g.arc(P.cx, P.cy, P.ri, 0, TAU, true); }
  else { g.arc(P.cx, P.cy, P.ro, P.a0, P.a1); g.arc(P.cx, P.cy, P.ri, P.a1, P.a0, true); g.closePath(); }
}
function basePiece(g, P) {
  const t = TINT[P.layer % 3], T = P.ro - P.ri, m = (P.ri + P.ro) / 2, a0 = P.full ? 0 : P.a0, a1 = P.full ? TAU : P.a1;
  g.save(); band(g, P);
  const gr = g.createLinearGradient(P.cx - P.ro, P.cy - P.ro, P.cx + P.ro, P.cy + P.ro);
  gr.addColorStop(0, `rgba(${t},.62)`); gr.addColorStop(.5, `rgba(${t},.3)`); gr.addColorStop(1, `rgba(${t},.5)`);
  g.fillStyle = gr; g.fill(); g.clip(); g.lineCap = 'round';
  g.strokeStyle = 'rgba(245,253,255,.95)'; g.lineWidth = 3.5; g.beginPath(); g.arc(P.cx, P.cy, P.ro - 1.5, a0, a1); g.stroke();
  g.strokeStyle = 'rgba(235,250,255,.7)'; g.lineWidth = 2.5; g.beginPath(); g.arc(P.cx, P.cy, P.ri + 1.2, a0, a1); g.stroke();
  if (!P.full) { // pane joints: a dark seam with a bright bevel
    for (const a of [P.a0, P.a1]) {
      const c = Math.cos(a), s = Math.sin(a);
      g.strokeStyle = 'rgba(10,20,30,.55)'; g.lineWidth = 3; g.beginPath(); g.moveTo(P.cx + c * P.ri, P.cy + s * P.ri); g.lineTo(P.cx + c * P.ro, P.cy + s * P.ro); g.stroke();
      g.strokeStyle = 'rgba(255,255,255,.7)'; g.lineWidth = 1.2; g.stroke();
    }
  }
  g.strokeStyle = 'rgba(255,255,255,.6)'; g.lineWidth = Math.max(2, T * .22); g.beginPath(); g.arc(P.cx, P.cy, m + T * .12, -2.55, -1.75); g.stroke();
  g.strokeStyle = 'rgba(255,255,255,.3)'; g.lineWidth = Math.max(1.5, T * .14);
  g.beginPath(); g.arc(P.cx, P.cy, m - T * .1, -1.45, -1.2); g.stroke();
  g.beginPath(); g.arc(P.cx, P.cy, m, .5, 1.0); g.stroke();
  g.restore();
}
function applyOp(g, o) {
  g.save(); band(g, o.P); g.clip();
  if (o.t === 'hole') { g.globalCompositeOperation = 'destination-out'; g.beginPath(); g.arc(o.x, o.y, o.r, 0, TAU); g.fill(); }
  g.globalCompositeOperation = 'source-atop';
  if (o.t === 'hole') {
    const gr = g.createRadialGradient(o.x, o.y, o.r, o.x, o.y, o.r * 1.9);
    gr.addColorStop(0, 'rgba(255,255,255,.42)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.beginPath(); g.arc(o.x, o.y, o.r * 1.9, 0, TAU); g.fill();
    g.strokeStyle = 'rgba(255,255,255,.95)'; g.lineWidth = 3; g.beginPath(); g.arc(o.x, o.y, o.r + 1.5, 0, TAU); g.stroke();
  }
  g.strokeStyle = 'rgba(240,252,255,.75)'; g.lineWidth = 1.6; g.lineJoin = 'round'; g.beginPath();
  for (const pts of o.cr) { g.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]); }
  g.stroke();
  g.restore();
}
function drawGlass(c, S) {
  if (!S.bb) return;
  if (S.gcv === undefined) { // offscreen cache, redrawn only when glass changes (guarded for Node)
    S.gcv = null;
    try {
      if (typeof document !== 'undefined' && document.createElement) { S.gcv = document.createElement('canvas'); S.gcv.width = S.bb.w; S.gcv.height = S.bb.h; }
      else if (typeof OffscreenCanvas !== 'undefined') S.gcv = new OffscreenCanvas(S.bb.w, S.bb.h);
      S.gcx = S.gcv && S.gcv.getContext('2d');
    } catch (e) { S.gcv = null; }
    if (!S.gcx) { S.gcv = null; return; }
    S.gcx.translate(-S.bb.x, -S.bb.y);
    for (const P of S.pcs) basePiece(S.gcx, P);
    S.gdone = 0;
  }
  if (!S.gcv) return;
  while (S.gdone < S.gops.length) applyOp(S.gcx, S.gops[S.gdone++]);
  const a = S.fin ? clamp(1 - (S.t - S.fin) / .2, 0, 1) : 1;
  if (a <= 0) return;
  c.globalAlpha = a; c.drawImage(S.gcv, S.bb.x, S.bb.y); c.globalAlpha = 1;
  if (!S.fin && S.cracks.length) { // pending cracks: a small bright spot marks the weakened place
    c.strokeStyle = 'rgba(255,255,255,.4)'; c.lineWidth = 2; c.beginPath();
    for (const q of S.cracks) { c.moveTo(q.x + 5, q.y); c.arc(q.x, q.y, 5, 0, TAU); } c.stroke();
  }
}

/* ---------- randomize: complete, varied, watchable params ---------- */
E.randomize = (card, rng) => {
  const R = (a, b, s = 1) => +(Math.round((a + (b - a) * rng()) / s) * s).toFixed(3), pick = a => a[Math.floor(rng() * a.length)];
  const d = card.def, p = { ...d }, lay = d.layout;
  p.ballR = R(7, 10); p.chip = R(3.5, 7, .5); p.hard = pick([1, 1, 1, 2]); p.thick = R(18, 30);
  p.small = pick(['x2', 'x23', 'x23', 'x235']); p.big = pick([10, 25, 25, 50]);
  p.palette = pick(['rainbow', 'rainbow', 'candy', 'sunset', 'ice', 'lime']); p.trail = pick(['0', '0', '10']);
  p.bounce = R(.35, .65, .05);
  if (lay === 'vault') { p.layers = R(1, 3); p.rate = R(2, 4, .5); p.start = R(3, 8); p.gates = R(3, 6); p.grav = R(1100, 1700, 50); p.maxBalls = R(600, 900, 50); }
  else if (lay === 'core') { p.layers = R(1, 3); p.speed = R(450, 800, 10); p.start = R(2, 5); p.gates = R(3, 6); p.spin = R(.2, .8, .05); p.maxBalls = R(600, 1200, 50); }
  else if (lay === 'bubbles') { p.layers = R(2, 3); p.speed = R(450, 800, 10); p.start = R(3, 6); p.gates = R(2, 4); p.maxBalls = R(600, 1100, 50); }
  else { p.layers = R(1, 2); p.rate = R(1, 3, .5); p.start = R(4, 10); p.grav = R(1000, 1600, 50); p.maxBalls = R(500, 900, 50); }
  return p;
};

const base = { layout: 'vault', small: 'x23', big: 25, gates: 5, start: 6, rate: 3.5, chip: 5, hard: 1, thick: 22, layers: 3, ballR: 8,
  grav: 1400, speed: 600, spin: .4, bounce: .5, maxBalls: 800, palette: 'rainbow', trail: '0' };
Z.register('glass', E, [
  { id: 'glass', title: 'Разбей стекло — получишь ×25', name: 'Стекло: сейф',
    desc: 'Шарики падают через множители ×2 и ×3, а самый крупный множитель спрятан в стеклянной сфере. Каждый удар откалывает кусочек размером с шарик — пока стекло не сдастся.',
    def: { ...base, hard: 2 } },
  { id: 'glasscore', title: 'Стеклянное ядро', name: 'Стекло: ядро',
    desc: 'Вокруг стеклянного ядра вращаются множители. Чем больше шариков, тем чаще удары по ядру — внутри ждёт главный множитель.',
    def: { ...base, layout: 'core', start: 4, gates: 5, layers: 2, thick: 26, speed: 620, spin: .45, maxBalls: 1000, palette: 'candy' } },
  { id: 'glassbubbles', title: 'Три стеклянных пузыря', name: 'Стекло: пузыри',
    desc: 'Три пузыря с множителями: чем больше множитель, тем толще стекло. Шарики выгрызают в них круглые дыры.',
    def: { ...base, layout: 'bubbles', start: 4, gates: 3, layers: 3, thick: 22, speed: 600, maxBalls: 900, palette: 'ice', chip: 5.5 } },
  { id: 'glassplinko', title: 'Джекпот под стеклом', name: 'Стекло: плинко',
    desc: 'Плинко, где лунки ×10 и ×25 накрыты стеклянными куполами. Шарики из лунок возвращаются наверх размноженными.',
    def: { ...base, layout: 'plinko', start: 8, rate: 1.5, layers: 2, thick: 20, grav: 1300, bounce: .45, maxBalls: 700, palette: 'sunset' } },
]);
})(globalThis.Z);
