/* Mode: glass (Стекло и множители).
   A round neon arena with nested half-rings ("U" bowls). Multiplier coins (xN) sit on the rings; a ball that
   passes through a coin is cloned (xN, once per ball per coin). The biggest coins are behind a translucent blue
   GLASS sheet. Balls bounce off intact glass; every hard hit knocks out a jagged, irregular chunk (≈`chip`% of the
   sheet) at the impact point, the fracture front advances with crack lines, and the coins behind get exposed.
   Glass = occupancy grid (4 px cells) for physics + an offscreen canvas for the look (redrawn only on change).
   Glass layouts: right half / bottom / ring band / central disc. Rings static or rotating. */
(function (Z) {
'use strict';
const { W, H, CX, CY, TAU, rnd, rr, clamp, arcHit, wallIn, collideAll, drawParts, trail, R_, S_, TRAIL } = Z;

/* ---------- constants ---------- */
const CELL = 4, GW = W / CELL, GH = H / CELL, BW = Math.ceil(GW / 8), BH = Math.ceil(GH / 8);
const AR = 490, ATH = 6, COIN = 44, VMAX = 1300, CHIPV = 110, MAXT = 35, IDLE = 1.5, COOL = .25, PACE = 24;
const COINC = { 2: '#b9f2c6', 3: '#cbbaf4', 4: '#86ddd0', 5: '#e9e1cf', 7: '#f4a4ca', 10: '#ffc48e', 15: '#ffe07a', 20: '#ff9f8e' };
const VALS = { low: [[2, 3], [4, 5, 7]], mid: [[2, 3, 4], [5, 7, 10]], high: [[3, 4, 5], [7, 10, 15]] };
const NEON = [['#4fd9ea', 'Бирюзовый'], ['#b38bff', 'Фиолетовый'], ['#7dff9a', 'Салатовый'], ['#ffcf5a', 'Золотой'], ['#ff6fb5', 'Розовый']];
const BALLS = [['#ff2a2a', 'Красные'], ['#ffd23a', 'Жёлтые'], ['#ffffff', 'Белые'], ['#6dff6a', 'Зелёные'], ['#ff5ad1', 'Розовые'], ['#3fb6ff', 'Синие']];

/* ---------- jagged outlines ---------- */
function zig(pts, x0, y0, x1, y1, step, amp) { // jagged polyline from (x0,y0) to (x1,y1), endpoints excluded
  const L = Math.hypot(x1 - x0, y1 - y0), n = Math.max(2, Math.round(L / step)), nx = -(y1 - y0) / L, ny = (x1 - x0) / L;
  for (let i = 1; i < n; i++) {
    const t = (i + rr(-.3, .3)) / n, o = rr(-amp, amp) * (rnd() < .12 ? 2.6 : 1);
    pts.push([x0 + (x1 - x0) * t + nx * o, y0 + (y1 - y0) * t + ny * o]);
  }
}
function jagCircle(cx, cy, R, amp) {
  const pts = [], n = Math.max(24, Math.round(TAU * R / 22));
  for (let i = 0; i < n; i++) { const a = (i + rr(-.3, .3)) * TAU / n, r = R + rr(-amp, amp) * (rnd() < .12 ? 2.4 : 1); pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]); }
  return pts;
}
function inPolys(x, y, polys) { // even-odd over several polygons
  let inside = false;
  for (const P of polys) for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
    const a = P[i], b = P[j];
    if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) inside = !inside;
  }
  return inside;
}
function polyArea(P) { let s = 0; for (let i = 0, j = P.length - 1; i < P.length; j = i++) s += (P[j][0] + P[i][0]) * (P[j][1] - P[i][1]); return Math.abs(s) / 2; }
function crack(x, y, a, L) { // a thin, slightly kinked crack line with an optional branch
  const out = [], pts = [[x, y]]; let d = 0, px = x, py = y;
  while (d < L) { const s = rr(10, 26); a += rr(-.25, .25); px += Math.cos(a) * s; py += Math.sin(a) * s; d += s; pts.push([px, py]); }
  out.push(pts);
  if (rnd() < .45 && pts.length > 2) { const k = 1 + ((rnd() * (pts.length - 2)) | 0), b = a + rr(-1, 1); out.push([pts[k], [pts[k][0] + Math.cos(b) * L * .4, pts[k][1] + Math.sin(b) * L * .4]]); }
  return out;
}

/* ---------- glass ---------- */
/* Cells a ball can reach from the spawn point without breaking glass (arena circle + glass only; rings ignored). */
function reach(S, r) {
  const own = S.own, R = new Uint8Array(GW * GH), cl = Math.ceil(r * .8 / CELL), q = [];
  const ok = (i, j) => {
    const x = (i + .5) * CELL, y = (j + .5) * CELL; if (Math.hypot(x - CX, y - CY) > AR - r * .8) return false;
    for (let b = -cl; b <= cl; b++) for (let a = -cl; a <= cl; a++) if (a * a + b * b <= cl * cl && own[(j + b) * GW + i + a]) return false;
    return true;
  };
  const si = Math.floor(S.launch.x / CELL), sj = Math.floor(S.launch.y / CELL);
  if (!ok(si, sj)) return R;
  R[sj * GW + si] = 1; q.push(si, sj);
  while (q.length) {
    const j = q.pop(), i = q.pop();
    for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const x = i + a, y = j + b, k = y * GW + x; if (!R[k] && ok(x, y)) { R[k] = 1; q.push(x, y); } }
  }
  return R;
}
function covered(S, cn) { // sealed behind glass; a coin riding a rotating ring must be sealed all the way round
  if (!S.ride) return covered1(S, cn);
  const x = cn.x, y = cn.y, a0 = Math.atan2(y - CY, x - CX), R = Math.hypot(x - CX, y - CY); let ok = true;
  for (let i = 0; i < 24 && ok; i++) { const a = a0 + i * TAU / 24; ok = covered1(S, { x: CX + Math.cos(a) * R, y: CY + Math.sin(a) * R }); }
  return ok;
}
function covered1(S, cn) { // no reachable cell within the coin (plus a safety margin)
  const m = COIN + 30, i0 = Math.floor((cn.x - m) / CELL), i1 = Math.floor((cn.x + m) / CELL), j0 = Math.floor((cn.y - m) / CELL), j1 = Math.floor((cn.y + m) / CELL);
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (S.reach[j * GW + i] && Math.hypot((i + .5) * CELL - cn.x, (j + .5) * CELL - cn.y) < m) return false;
  return true;
}
function isGlass(S, x, y) { const i = Math.floor(x / CELL), j = Math.floor(y / CELL); return i >= 0 && j >= 0 && i < GW && j < GH && S.own[j * GW + i] === 1; }
function buildGlass(S) {
  const top = CY - AR - 40, bot = CY + AR + 40, L = CX - AR - 40, R = CX + AR + 40, ar = S.arcR, step = S.arcStep;
  S.gEdgeR = []; let polys, edge; // edge: points of the initial fracture front (for the initial cracks)
  if (S.lay === 'right') {
    const ex = CX + 30, P = [[ex, top]]; zig(P, ex, top, ex, bot, 26, 16); edge = P.slice(1); P.push([ex, bot], [R, bot], [R, top]); polys = [P];
  } else if (S.lay === 'bottom') {
    const yb = CY + ar[0] * .55, P = [[L, yb]]; zig(P, L, yb, R, yb, 26, 14); edge = P.slice(1); P.push([R, yb], [R, bot], [L, bot]); polys = [P];
  } else if (S.lay === 'ring') {
    const k = ar.length >= 5 ? 1 : 0, rA = ar[k] + step * .5, rB = ar[Math.min(ar.length - 2, k + 2)] + step * .5;
    const o = jagCircle(CX, CY, rB, 12), i = jagCircle(CX, CY, rA, 12); polys = [o, i]; edge = o.concat(i); S.gEdgeR = [rA, rB];
  } else { // core
    const rA = ar[Math.min(ar.length - 3, 2)] + step * .5, o = jagCircle(CX, CY, rA, 14); polys = [o]; edge = o; S.gEdgeR = [rA];
  }
  S.gpolys = polys;
  S.own = new Uint8Array(GW * GH); S.bc = new Uint16Array(BW * BH); let n = 0;
  const i0 = Math.floor((CX - AR) / CELL), i1 = Math.ceil((CX + AR) / CELL), j0 = Math.floor((CY - AR) / CELL), j1 = Math.ceil((CY + AR) / CELL);
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const x = (i + .5) * CELL, y = (j + .5) * CELL;
    if (Math.hypot(x - CX, y - CY) > AR || !inPolys(x, y, polys)) continue;
    S.own[j * GW + i] = 1; S.bc[(j >> 3) * BW + (i >> 3)]++; n++;
  }
  S.g0 = n; S.gn = n; S.gops = []; S.gdone = 0; S.hits = []; S.cracks = []; S.sh = [];
  const init = []; // initial cracks along the fracture front, pointing into the glass
  for (let q = 0; q < edge.length; q += 2) {
    const [x, y] = edge[q]; if (Math.hypot(x - CX, y - CY) > AR - 8) continue;
    let best = null;
    for (let t = 0; t < 8; t++) { const a = t * TAU / 8; if (isGlass(S, x + Math.cos(a) * 20, y + Math.sin(a) * 20)) { best = a; break; } }
    if (best !== null) for (let c = 0; c < 2; c++) init.push(...crack(x, y, best + rr(-.8, .8), rr(20, 110)));
  }
  S.gops.push({ t: 'cracks', cr: init });
}
function glassHit(S, p, b, e) {
  const r = b.r, x0 = Math.max(0, Math.floor((b.x - r) / CELL)), x1 = Math.min(GW - 1, Math.floor((b.x + r) / CELL));
  const y0 = Math.max(0, Math.floor((b.y - r) / CELL)), y1 = Math.min(GH - 1, Math.floor((b.y + r) / CELL));
  if (x0 > x1 || y0 > y1) return;
  let any = 0;
  for (let j = y0 >> 3; j <= y1 >> 3; j++) for (let i = x0 >> 3; i <= x1 >> 3; i++) any += S.bc[j * BW + i];
  if (!any) return;
  const own = S.own, r2 = r * r; let sx = 0, sy = 0, dm = 0;
  for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) {
    if (!own[j * GW + i]) continue;
    const qx = clamp(b.x, i * CELL, i * CELL + CELL), qy = clamp(b.y, j * CELL, j * CELL + CELL);
    let dx = b.x - qx, dy = b.y - qy; const d2 = dx * dx + dy * dy; if (d2 >= r2) continue;
    let d = Math.sqrt(d2), dep;
    if (d > 1e-6) { dx /= d; dy /= d; dep = r - d; }
    else { dx = b.x - (i + .5) * CELL; dy = b.y - (j + .5) * CELL; d = Math.hypot(dx, dy); if (d < 1e-6) { dx = -b.vx; dy = -b.vy; d = Math.hypot(dx, dy) || 1; } dx /= d; dy /= d; dep = r; }
    sx += dx * dep; sy += dy * dep; if (dep > dm) dm = dep;
  }
  if (!dm) return;
  const l = Math.hypot(sx, sy); if (l < 1e-9) return;
  const nx = sx / l, ny = sy / l, vn = b.vx * nx + b.vy * ny;
  b.x += nx * dm; b.y += ny * dm;
  if (vn < 0) {
    b.vx -= (1 + e) * vn * nx; b.vy -= (1 + e) * vn * ny;
    if (-vn > CHIPV && b.cd <= 0 && !S.fin) { b.cd = .08; hitGlass(S, p, b.x - nx * r, b.y - ny * r, nx, ny); }
  }
}
/* A hit at contact point (px,py); (nx,ny) points from the glass to the ball. After `hard` hits near the same spot
   a jagged chunk polygon with the area of chip% of the original sheet, centred a bit inside the glass, breaks out. */
function hitGlass(S, p, px, py, nx, ny) {
  const tA = S.g0 * CELL * CELL * p.chip / 100, r0 = Math.sqrt(tA / Math.PI), hard = Math.max(1, Math.round(p.hard));
  if (hard > 1) {
    let cr = null;
    for (const q of S.cracks) if (Math.hypot(q.x - px, q.y - py) < r0) { cr = q; break; }
    if (!cr) { cr = { x: px, y: py, n: 0 }; S.cracks.push(cr); }
    if (++cr.n < hard) {
      const lines = []; for (let k = 0; k < 5; k++) lines.push(...crack(px, py, Math.atan2(-ny, -nx) + rr(-1.2, 1.2), rr(.5, 1.2) * r0));
      S.gops.push({ t: 'cracks', cr: lines }); S.hits.push({ x: px, y: py, rem: 0 });
      S.sfx(12, .06); shards(S, px, py, nx, ny, 3); return;
    }
    S.cracks.splice(S.cracks.indexOf(cr), 1);
  }
  const cx = px - nx * r0 * .55, cy = py - ny * r0 * .55, nv = 9 + ((rnd() * 6) | 0), a0 = rnd() * TAU, P = [];
  for (let k = 0; k < nv; k++) { const a = a0 + (k + rr(-.35, .35)) * TAU / nv, f = k % 2 ? rr(.45, .8) : rr(.95, 1.5); P.push([Math.cos(a) * f, Math.sin(a) * f]); }
  const sc = Math.sqrt(tA / polyArea(P));
  for (const q of P) { q[0] = cx + q[0] * sc; q[1] = cy + q[1] * sc; }
  let mx = 1e9, Mx = -1e9, my = 1e9, My = -1e9; for (const q of P) { mx = Math.min(mx, q[0]); Mx = Math.max(Mx, q[0]); my = Math.min(my, q[1]); My = Math.max(My, q[1]); }
  const own = S.own, polys = [P]; let rem = 0, sx = 0, sy = 0;
  for (let j = Math.max(0, Math.floor(my / CELL)); j <= Math.min(GH - 1, Math.floor(My / CELL)); j++)
    for (let i = Math.max(0, Math.floor(mx / CELL)); i <= Math.min(GW - 1, Math.floor(Mx / CELL)); i++) {
      const k = j * GW + i; if (!own[k]) continue;
      const x = (i + .5) * CELL, y = (j + .5) * CELL; if (!inPolys(x, y, polys)) continue;
      own[k] = 0; S.bc[(j >> 3) * BW + (i >> 3)]--; rem++; sx += x; sy += y;
    }
  S.gn -= rem;
  S.hits.push({ x: px, y: py, cx, cy, r0, poly: P, rem, tgt: tA / (CELL * CELL), mx: rem ? sx / rem : cx, my: rem ? sy / rem : cy });
  if (!rem) return;
  const lines = [];
  for (const q of P) for (let c = 0; c < 2; c++) if (rnd() < .8) lines.push(...crack(q[0], q[1], Math.atan2(q[1] - cy, q[0] - cx) + rr(-.7, .7), rr(.3, 1.1) * r0));
  S.gops.push({ t: 'chunk', poly: P, cr: lines });
  shards(S, cx, cy, nx, ny, 10 + Math.min(14, rem / 40));
  S.sfx(11 + ((rnd() * 5) | 0), .16);
}
function shards(S, x, y, nx, ny, n) {
  for (let q = 0; q < n && S.sh.length < 500; q++) {
    const s = rr(120, 520), a = Math.atan2(ny, nx) + rr(-1.4, 1.4);
    S.sh.push({ x: x + rr(-14, 14), y: y + rr(-14, 14), vx: Math.cos(a) * s, vy: Math.sin(a) * s, a: rnd() * TAU, va: rr(-12, 12), s: rr(3, 9), k: rr(.3, .8), l: rr(.6, 1.1) });
  }
}

/* ---------- balls & coins ---------- */
function mk(S, p, x, y, vx, vy, mask) { return { x, y, px: x, py: y, vx, vy, r: p.ballR, c: S.ballC, mask, cd: 0, tr: [] }; }
const room = (S, p) => Math.max(0, p.maxBalls - S.balls.length);
function coinPos(S, cn) { const a = (S.ride ? S.arcRot[cn.k] : 0) + cn.th, R = S.arcR[cn.k]; cn.x = CX + Math.cos(a) * R; cn.y = CY + Math.sin(a) * R; }
/* The ball that hits a xN coin is replaced by exactly N balls fired out of the coin in an upward fan
   (fewer only when the cap leaves no room: N is capped at room + 1). */
function multiply(S, p, b, cn) {
  const rm = room(S, p), out = Math.min(cn.m, rm + 1);
  const L = { m: cn.m, out, room: rm, glass: cn.glass, cn, t: S.t, kids: [] }; S.log.push(L);
  cn.f = 1; cn.n++; S.muls++; S.idle = 0; b.dead = true; cn.cool = COOL * Math.min(4, Math.max(.2, S.lag || 1));
  let ox = (b.x + cn.x) / 2, oy = (b.y + cn.y) / 2; if (isGlass(S, ox, oy)) { ox = b.x; oy = b.y; }
  const up = Math.atan2(CY - cn.y, CX - cn.x) * .25 - Math.PI / 2 * .75, fan = Math.min(2.4, .5 + out * .22);
  for (let i = 0; i < out; i++) {
    const a = up + (out > 1 ? (i / (out - 1) - .5) * fan : 0) + rr(-.06, .06), s = p.burst * rr(.9, 1.1);
    let sx = ox + Math.cos(a) * 3, sy = oy + Math.sin(a) * 3; if (isGlass(S, sx, sy)) { sx = b.x; sy = b.y; }
    const o = mk(S, p, sx, sy, Math.cos(a) * s, Math.sin(a) * s, cn.bit); S.balls.push(o); L.kids.push(o); // fresh balls: every coin but the one that fired them
  }
  for (let i = 0; i < 12 && S.parts.length < 3000; i++) {
    const a = rnd() * TAU, s = rr(150, 480);
    S.parts.push({ x: cn.x + Math.cos(a) * COIN, y: cn.y + Math.sin(a) * COIN, vx: Math.cos(a) * s, vy: Math.sin(a) * s, c: COINC[cn.m] || '#fff', s: rr(5, 9), l: .5, m: .5 });
  }
  S.sfx(clamp(4 + cn.m, 0, 15), cn.m >= 5 ? .3 : .16);
}
/* Fly a test ball from the launcher (rings at their future angles, no other balls) and report the first coin it
   would pass through, or null. Used to aim the launcher so a shot visibly reaches a multiplier. */
function simShot(S, p, ang, sp) {
  const L = S.launch, b = { x: L.x, y: L.y, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp, r: p.ballR }, h = 1 / 120, n = S.arcR.length, rot = [];
  for (let t = 0; t < 1.8; t += h) {
    for (let k = 0; k < n; k++) rot[k] = S.ride ? S.arcRot[k] + S.arcW[k] * t : p.sway * Math.sin((S.t + t) * (1.1 + k * .13) + S.arcPh[k]);
    b.vy += p.grav * h; b.x += b.vx * h; b.y += b.vy * h;
    for (let k = 0; k < n; k++) arcHit(b, CX, CY, S.arcR[k], ATH, rot[k], S.gaps, p.bounce);
    wallIn(b, CX, CY, AR, p.bounce);
    if (isGlass(S, b.x, b.y)) return null;
    for (const cn of S.coins) {
      if (cn.glass) continue;
      const a = (S.ride ? rot[cn.k] : 0) + cn.th, x = CX + Math.cos(a) * S.arcR[cn.k], y = CY + Math.sin(a) * S.arcR[cn.k];
      if (Math.hypot(b.x - x, b.y - y) < COIN * .8) return cn;
    }
  }
  return null;
}
/* The launcher on the rim shoots one ball, aimed at an open coin when a test flight finds one. */
function launch(S, p) {
  const L = S.launch, ok = [];
  for (let a = -1.45; a <= .25; a += .035) for (const k of [.9, 1, 1.1]) {
    const ang = L.side > 0 ? a : Math.PI - a, cn = simShot(S, p, ang, p.shot * k); if (cn) ok.push([ang, p.shot * k, cn.m]);
  }
  if (S.lag < .3 && ok.length) { const top = Math.max(...ok.map(o => o[2])); ok.splice(0, ok.length, ...ok.filter(o => o[2] === top)); } // far behind: aim at the biggest open coin
  const [ang, sp] = ok.length ? ok[(rnd() * ok.length) | 0] : [L.side > 0 ? rr(-1.2, -.3) : Math.PI - rr(-1.2, -.3), p.shot];
  L.ang = ang; L.f = 1; S.shots++; S.idle = 0;
  S.balls.push(mk(S, p, L.x, L.y, Math.cos(ang) * sp, Math.sin(ang) * sp, 0));
  S.sfx(2, .3);
}

/* ---------- engine ---------- */
const E = {
  interp: true,
  CELL, GW, GH, AR, COIN,
  params: [
    S_('layout', 'Где стекло', [['right', 'Правая половина'], ['bottom', 'Низ'], ['ring', 'Кольцо'], ['core', 'Центр']]),
    R_('arcs', 'Полуколец', 4, 6, 1), R_('sway', 'Качание полуколец', 0, .6, .01), R_('spin', 'Вращение полуколец', 0, 1.2, .05),
    S_('vals', 'Множители', [['low', 'x2…x7'], ['mid', 'x2…x10'], ['high', 'x3…x15']]), R_('coins', 'Монет-множителей', 4, 10, 1),
    S_('side', 'Пушка', [['auto', 'Случайно'], ['left', 'Слева'], ['right', 'Справа']]), R_('shot', 'Сила выстрела', 600, 1300, 10), R_('burst', 'Скорость вылета из множителя', 300, 1100, 10),
    R_('chip', 'Размер осколка, % стекла', 1, 10, .5), R_('hard', 'Ударов на один откол', 1, 3, 1),
    R_('ballR', 'Размер шарика', 9, 18, 1), R_('grav', 'Гравитация', 700, 2200, 10), R_('bounce', 'Упругость', .1, .8, .01),
    R_('maxBalls', 'Максимум шариков', 100, 800, 10),
    S_('ball', 'Цвет шариков', BALLS), S_('neon', 'Цвет арены', NEON), TRAIL,
  ],
  init(S, p) {
    S.lay = ['right', 'bottom', 'ring', 'core'].includes(p.layout) ? p.layout : 'right';
    S.ballC = BALLS.some(o => o[0] === p.ball) ? p.ball : BALLS[0][0];
    S.neon = NEON.some(o => o[0] === p.neon) ? p.neon : NEON[0][0];
    const n = clamp(Math.round(p.arcs), S.lay === 'ring' ? 5 : 4, 7), r0 = AR * .165, r1 = AR * .88;
    S.arcStep = (r1 - r0) / (n - 1); S.arcR = []; S.arcRot = []; S.arcW = [];
    S.ride = p.spin > 0; S.arcPh = [];
    for (let k = 0; k < n; k++) { S.arcR.push(r0 + k * S.arcStep); S.arcRot.push(0); S.arcW.push(p.spin * (k % 2 ? -1 : 1) * (1 - k * .08)); S.arcPh.push(rnd() * TAU); }
    S.gaps = [{ c: -Math.PI / 2, h: Math.PI / 2 }]; // ring-local: the top half is open
    const side = S.lay === 'right' ? 1 : p.side === 'right' ? -1 : p.side === 'left' ? 1 : (rnd() < .5 ? 1 : -1), la = side > 0 ? Math.PI + .32 : -.32;
    S.launch = { side, x: CX + Math.cos(la) * (AR - p.ballR - 16), y: CY + Math.sin(la) * (AR - p.ballR - 16), rimA: la, ang: 0, f: 0 };
    S.spawn = S.launch;
    buildGlass(S); S.reach = reach(S, p.ballR);
    // coins on the rings; the ones that start under glass get the big values
    const vals = VALS[p.vals] || VALS.low, cand = [];
    for (let k = 0; k < n; k++) {
      const m = Math.max(1, Math.floor(Math.PI * S.arcR[k] / (COIN * 2.3)));
      for (let q = 0; q < m; q++) cand.push({ k, th: (q + .5) * Math.PI / m + rr(-.08, .08) });
    }
    for (let i = cand.length - 1; i > 0; i--) { const j = (rnd() * (i + 1)) | 0; [cand[i], cand[j]] = [cand[j], cand[i]]; }
    S.coins = []; const want = clamp(Math.round(p.coins), 2, 24);
    const pick = need => {
      for (const cn of cand) {
        if (S.coins.length >= want || cn.used) continue; coinPos(S, cn);
        const g = covered(S, cn); if (need !== null && g !== need) continue;
        if (S.coins.some(o => Math.hypot(o.x - cn.x, o.y - cn.y) < COIN * 2 + 4)) continue;
        cn.used = true; S.coins.push(cn);
        if (need !== null && S.coins.filter(o => covered(S, o) === need).length >= Math.ceil(want / 2)) return;
      }
    };
    pick(true); pick(false); pick(null);
    S.coins.forEach((cn, i) => {
      cn.glass = covered(S, cn); const set = vals[cn.glass ? 1 : 0];
      cn.m = set[(rnd() * set.length) | 0]; cn.bit = 2 ** i; cn.cool = 0; cn.f = 0; cn.n = 0; delete cn.used;
    });
    if (S.lay === 'core' || S.lay === 'ring') { // the innermost glass coin holds the biggest value
      let best = null; for (const cn of S.coins) if (cn.glass && (!best || cn.k < best.k)) best = cn;
      if (best) best.m = vals[1][vals[1].length - 1];
    }
    S.main = S.coins.reduce((a, c) => (!a || c.m > a.m ? c : a), null);
    S.log = []; S.muls = 0; S.fin = 0; S.shots = 0; S.idle = 0;
    launch(S, p);
    S.reach = null; S.gcv = undefined;
  },
  step(S, p, h) {
    const B = S.balls, e = p.bounce;
    S.launch.f = Math.max(0, S.launch.f - h * 3);
    // pacing: compare the count with an exponential curve that reaches the cap at ~PACE s; a run that lags gets
    // quicker relaunches and coins that recharge at once, a run that races ahead gets slower-recharging coins
    S.lag = B.length / Math.exp(Math.log(p.maxBalls) * Math.min(1, S.t / PACE));
    S.lt = S.lag < .3 ? (S.lt || 0) + h : 0;
    if (!S.fin && ((S.idle += h) > IDLE || S.lt > .9) && B.length < p.maxBalls) { launch(S, p); S.lt = 0; } // nothing happened for a while, or far behind: fire again
    for (let k = 0; k < S.arcR.length; k++) { // rings rotate (coins ride along) or sway like pendulums (coins stay put)
      if (S.ride) S.arcRot[k] += S.arcW[k] * h;
      else S.arcRot[k] = p.sway * Math.sin((S.t + h) * (1.1 + k * .13) + S.arcPh[k]);
    }
    for (const cn of S.coins) { coinPos(S, cn); cn.f = Math.max(0, cn.f - h * 3); cn.cool -= h; }
    const gv = p.grav * h;
    for (const b of B) {
      b.px = b.x; b.py = b.y; b.vy += gv;
      const s = Math.hypot(b.vx, b.vy); if (s > VMAX) { b.vx *= VMAX / s; b.vy *= VMAX / s; }
      b.x += b.vx * h; b.y += b.vy * h; b.cd -= h;
    }
    collideAll(B, .25);
    for (const b of B) {
      for (let k = 0; k < S.arcR.length; k++) arcHit(b, CX, CY, S.arcR[k], ATH, S.arcRot[k], S.gaps, e);
      wallIn(b, CX, CY, AR, e);
      glassHit(S, p, b, e);
      // safety net: never end a step with the centre inside intact glass (e.g. squeezed by a rotating ring)
      if (isGlass(S, b.x, b.y)) { b.x = b.px; b.y = b.py; b.vx *= -.3; b.vy *= -.3; }
    }
    if (!S.fin) {
      const n0 = B.length;
      for (let i = 0; i < n0; i++) {
        const b = B[i];
        for (const cn of S.coins) {
          if (b.mask & cn.bit || cn.cool > 0) continue; // a coin that just fired reloads for a moment
          const dx = b.x - cn.x, dy = b.y - cn.y; if (dx * dx + dy * dy > COIN * COIN) continue;
          b.mask |= cn.bit; multiply(S, p, b, cn); break;
        }
      }
      if (S.balls.some(b => b.dead)) S.balls = S.balls.filter(b => !b.dead);
      if (B.length >= p.maxBalls || S.t > MAXT) E.finale(S);
    } else {
      const k = (S.t - S.fin - .5) / 1.3;
      if (k > 0) {
        const n = Math.ceil(S.popN * Math.min(1, k));
        while (S.popped < n) {
          const b = S.popL[S.popped++]; b.dead = true;
          for (let q = 0; q < 3 && S.parts.length < 4200; q++) { const a = rnd() * TAU, s = rr(150, 520); S.parts.push({ x: b.x, y: b.y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, c: b.c, s: rr(6, b.r), l: .9, m: .9 }); }
          if (S.popped % 8 === 0) S.sfx((S.popped / 8) % 16, .1);
        }
        S.balls = S.balls.filter(b => !b.dead);
      }
    }
    for (const s of S.sh) { s.vy += 1400 * h; s.x += s.vx * h; s.y += s.vy * h; s.a += s.va * h; s.l -= h; }
    if (S.sh.length) S.sh = S.sh.filter(s => s.l > 0 && s.y < H + 20);
  },
  finale(S) {
    if (S.fin) return; S.fin = S.t || 1e-6;
    const own = S.own, idx = []; // the remaining glass bursts into shards
    for (let k = 0; k < own.length; k++) if (own[k]) idx.push(k);
    for (let q = 0; q < 160 && idx.length; q++) {
      const k = idx[(rnd() * idx.length) | 0], x = (k % GW + .5) * CELL, y = (Math.floor(k / GW) + .5) * CELL, a = Math.atan2(y - CY, x - CX) + rr(-.6, .6), s = rr(200, 700);
      S.sh.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 200, a: rnd() * TAU, va: rr(-12, 12), s: rr(5, 13), k: rr(.3, .8), l: rr(.8, 1.4) });
    }
    own.fill(0); S.bc.fill(0); S.gn = 0;
    const m = S.main || { x: CX, y: CY };
    S.popL = S.balls.slice().sort((a, b) => Math.hypot(a.x - m.x, a.y - m.y) - Math.hypot(b.x - m.x, b.y - m.y));
    S.popN = S.popL.length; S.popped = 0;
    S.sfx(15, .5);
  },
  done: S => !!S.fin && S.balls.length === 0 && S.t - S.fin > 2,
  count: S => `Шариков: ${S.balls.length}`,
  draw(c, S, p) {
    c.fillStyle = '#000'; c.fillRect(0, 0, W, H);
    const neon = S.neon;
    c.lineCap = 'round'; c.strokeStyle = neon; // half-rings
    c.beginPath();
    for (let k = 0; k < S.arcR.length; k++) { c.moveTo(CX + Math.cos(S.arcRot[k]) * S.arcR[k], CY + Math.sin(S.arcRot[k]) * S.arcR[k]); c.arc(CX, CY, S.arcR[k], S.arcRot[k], S.arcRot[k] + Math.PI); }
    c.globalAlpha = .18; c.lineWidth = ATH * 3; c.stroke(); c.globalAlpha = 1; c.lineWidth = ATH; c.stroke();
    for (const cn of S.coins) drawCoin(c, cn);
    drawGlass(c, S);
    c.strokeStyle = neon; c.globalAlpha = .22; c.lineWidth = 16; c.beginPath(); c.arc(CX, CY, AR + 4, 0, TAU); c.stroke();
    c.globalAlpha = 1; c.lineWidth = 6; c.stroke();
    { // launcher on the rim: a white barrel pointing along the last shot + an arrow
      const L = S.launch, a = L.ang, k = 1 - L.f * .25, bx = CX + Math.cos(L.rimA) * (AR + 2), by = CY + Math.sin(L.rimA) * (AR + 2);
      c.save(); c.translate(bx, by); c.rotate(a); c.fillStyle = '#fff';
      c.beginPath(); c.arc(0, 0, 20, 0, TAU); c.fill();
      c.fillRect(0, -9, 42 * k, 18);
      c.beginPath(); c.moveTo(48 * k + 4, -16); c.lineTo(48 * k + 30, 0); c.lineTo(48 * k + 4, 16); c.closePath(); c.fill();
      c.restore();
    }
    if (+p.trail) for (const b of S.balls) trail(c, b);
    c.fillStyle = S.ballC; c.beginPath(); // balls: flat, solid
    for (const b of S.balls) { c.moveTo(b.x + b.r, b.y); c.arc(b.x, b.y, b.r, 0, TAU); }
    c.fill();
    for (const s of S.sh) {
      c.globalAlpha = clamp(s.l * 1.5, 0, 1) * .9; c.fillStyle = `rgb(${150 + s.k * 100 | 0},${200 + s.k * 50 | 0},255)`;
      const co = Math.cos(s.a) * s.s, si = Math.sin(s.a) * s.s;
      c.beginPath(); c.moveTo(s.x + co, s.y + si); c.lineTo(s.x - si * .5 - co * .7, s.y + co * .5 - si * .7); c.lineTo(s.x + si * .3 - co * .2, s.y - co * .3 - si * .2); c.closePath(); c.fill();
    }
    c.globalAlpha = 1;
    drawParts(c, S);
  },
};

/* ---------- drawing ---------- */
function drawCoin(c, cn) {
  const R = COIN * (1 + cn.f * .28);
  c.globalAlpha = .3 + cn.f * .4; c.fillStyle = '#ffe36a'; c.beginPath(); c.arc(cn.x, cn.y, R + 9, 0, TAU); c.fill();
  c.globalAlpha = 1; c.fillStyle = COINC[cn.m] || '#eee'; c.beginPath(); c.arc(cn.x, cn.y, R, 0, TAU); c.fill();
  c.strokeStyle = '#e9c13f'; c.lineWidth = 5; c.stroke();
  c.strokeStyle = 'rgba(255,248,200,.8)'; c.lineWidth = 1.5; c.beginPath(); c.arc(cn.x, cn.y, R - 5, 0, TAU); c.stroke();
  c.fillStyle = '#23222b'; c.font = `800 ${Math.round(R * .78)}px system-ui, -apple-system, "Segoe UI", sans-serif`;
  c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('x' + cn.m, cn.x, cn.y + 1);
}
function strokeLines(g, lines) { g.beginPath(); for (const L of lines) { g.moveTo(L[0][0], L[0][1]); for (let i = 1; i < L.length; i++) g.lineTo(L[i][0], L[i][1]); } g.stroke(); }
function polyPath(g, P) { g.moveTo(P[0][0], P[0][1]); for (let i = 1; i < P.length; i++) g.lineTo(P[i][0], P[i][1]); g.closePath(); }
function baseGlass(g, S) {
  g.save(); g.beginPath(); g.arc(CX, CY, AR, 0, TAU); g.clip();
  g.beginPath(); for (const P of S.gpolys) polyPath(g, P);
  const gr = g.createLinearGradient(CX - AR, CY - AR, CX + AR, CY + AR);
  gr.addColorStop(0, 'rgba(66,128,200,.7)'); gr.addColorStop(.5, 'rgba(50,108,178,.66)'); gr.addColorStop(1, 'rgba(60,120,192,.7)');
  g.fillStyle = gr; g.fill('evenodd');
  g.globalCompositeOperation = 'source-atop';
  g.strokeStyle = 'rgba(235,248,255,.9)'; g.lineWidth = 2.5; g.lineJoin = 'miter'; g.beginPath(); for (const P of S.gpolys) polyPath(g, P); g.stroke();
  g.restore();
}
function applyOp(g, o) {
  g.save(); g.beginPath(); g.arc(CX, CY, AR, 0, TAU); g.clip();
  if (o.t === 'chunk') {
    g.globalCompositeOperation = 'destination-out'; g.beginPath(); polyPath(g, o.poly); g.fill();
    g.globalCompositeOperation = 'source-atop'; // the new fracture edge, only where glass remains
    g.strokeStyle = 'rgba(235,248,255,.95)'; g.lineWidth = 3; g.lineJoin = 'miter'; g.beginPath(); polyPath(g, o.poly); g.stroke();
  }
  g.globalCompositeOperation = 'source-atop';
  g.strokeStyle = 'rgba(235,248,255,.5)'; g.lineWidth = 1.1; strokeLines(g, o.cr);
  g.restore();
}
function drawGlass(c, S) {
  if (S.gcv === undefined) { // offscreen cache, updated only when the glass changes (guarded for Node)
    S.gcv = null;
    try {
      if (typeof document !== 'undefined' && document.createElement) { S.gcv = document.createElement('canvas'); S.gcv.width = AR * 2 + 8; S.gcv.height = AR * 2 + 8; }
      else if (typeof OffscreenCanvas !== 'undefined') S.gcv = new OffscreenCanvas(AR * 2 + 8, AR * 2 + 8);
      S.gcx = S.gcv && S.gcv.getContext('2d');
    } catch (e) { S.gcv = null; }
    if (!S.gcx) { S.gcv = null; return; }
    S.gcx.translate(-(CX - AR - 4), -(CY - AR - 4)); baseGlass(S.gcx, S); S.gdone = 0;
  }
  if (!S.gcv) return;
  while (S.gdone < S.gops.length) applyOp(S.gcx, S.gops[S.gdone++]);
  const a = S.fin ? clamp(1 - (S.t - S.fin) / .15, 0, 1) : 1;
  if (a > 0) { c.globalAlpha = a; c.drawImage(S.gcv, CX - AR - 4, CY - AR - 4); c.globalAlpha = 1; }
}

/* ---------- randomize ---------- */
E.randomize = (card, rng) => {
  const R = (a, b, s = 1) => +(Math.round((a + (b - a) * rng()) / s) * s).toFixed(3), pick = a => a[Math.floor(rng() * a.length)];
  const d = card.def, p = { ...d };
  p.arcs = R(4, 6); p.vals = pick(['low', 'low', 'mid', 'high']); p.coins = R(5, 9);
  p.chip = R(3, 6, .5); p.hard = pick([1, 1, 1, 2]); p.ballR = R(12, 16); p.grav = R(900, 1200, 50); p.bounce = R(.25, .5, .05);
  p.shot = R(760, 900, 10); p.burst = R(580, 780, 10); p.side = pick(['auto', 'left', 'right']); p.maxBalls = R(260, 450, 10);
  p.spin = d.spin > 0 ? R(.15, .5, .05) : 0; p.sway = d.spin > 0 ? 0 : R(.2, .45, .01);
  p.ball = pick(BALLS.map(o => o[0])); p.neon = pick(NEON.map(o => o[0])); p.trail = pick(['0', '0', '0', '10']);
  return p;
};

const base = { layout: 'right', arcs: 5, sway: .3, spin: 0, vals: 'low', coins: 9, side: 'auto', shot: 820, burst: 680, chip: 5, hard: 1, ballR: 15, grav: 1000,
  bounce: .55, maxBalls: 360, ball: '#ff2a2a', neon: '#4fd9ea', trail: '0' };
Z.register('glass', E, [
  { id: 'glass', title: 'Разбей стекло — там x7', name: 'Стекло: половина',
    desc: 'Один шарик вылетает сбоку. Монета xN превращает его в N шариков, а правая половина арены закрыта стеклом — шарики откалывают куски и добираются до крупных множителей.',
    def: { ...base } },
  { id: 'glassfloor', title: 'Стеклянное дно', name: 'Стекло: дно',
    desc: 'Пушка сбоку стреляет одним шариком. Множители размножают шарики, а самые крупные лежат под стеклом на дне — его выкалывают по кусочку.',
    def: { ...base, layout: 'bottom', vals: 'mid', coins: 8, ball: '#ffd23a', neon: '#b38bff', chip: 4, maxBalls: 560 } },
  { id: 'glassring', title: 'Кольцо из стекла', name: 'Стекло: кольцо',
    desc: 'Один выстрел сбоку, полукольца вращаются, середину опоясывает стеклянное кольцо. Каждая монета xN выпускает N шариков, внутри — самый большой множитель.',
    def: { ...base, layout: 'ring', arcs: 6, spin: .3, sway: 0, vals: 'mid', coins: 8, ball: '#ffffff', ballR: 12, chip: 4, hard: 1, maxBalls: 500 } },
  { id: 'glasscore', title: 'Стеклянное ядро', name: 'Стекло: ядро',
    desc: 'Один шарик вылетает сбоку, монеты xN размножают его. Центр арены — стеклянный диск с самым крупным множителем внутри.',
    def: { ...base, layout: 'core', arcs: 6, spin: .3, sway: 0, vals: 'mid', coins: 10, ball: '#6dff6a', neon: '#ffcf5a', ballR: 12, chip: 4, hard: 1, maxBalls: 500 } },
]);
})(globalThis.Z);
