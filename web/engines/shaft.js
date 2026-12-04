/* Mode: shaft with spikes (Шахта с шипами).
   A vertical shaft with spiked walls; shapes fall / float between the spikes. Every shape that leaves through
   an exit at the bottom spawns N new shapes at the top (N = exit multiplier) until the total cap is reached.
   Physics: rigid bodies (position, velocity, angle, angular velocity) with polygon-aware contacts:
   - wall faces vs the body's support point (exact for convex & star shapes against flat walls);
   - wall vertices (spike tips) vs the body's radial boundary;
   - body vs body via radial boundary distance along the centre line.
   Sub-stepping keeps per-substep motion below the body's inner radius (no tunnelling), and a point-in-polygon
   safety net puts a body back to its last valid position if anything ever pushed its centre out of the shaft. */
(function (Z) {
'use strict';
const { CX, TAU, rnd, rr, clamp, pal, palOpts, burst, drawParts, trail, R_, S_, C_, TRAIL } = Z;

/* ===== Shapes (local vertices in units of r; null = circle) ===== */
const POLY = (n, R, a0) => Array.from({ length: n }, (_, i) => [Math.cos(a0 + i * TAU / n) * R, Math.sin(a0 + i * TAU / n) * R]);
const SHP = {
  circle: { v: null, ro: 1, ri: 1, k: .5 },
  tri: { v: POLY(3, 1.38, -Math.PI / 2), ro: 1.38, ri: .69, k: .33 },
  square: { v: POLY(4, 1.25, -Math.PI / 4), ro: 1.25, ri: .884, k: .33, a0: -Math.PI / 4 },
  star: { v: Array.from({ length: 10 }, (_, i) => { const a = -Math.PI / 2 + i * TAU / 10, q = i % 2 ? .62 : 1.4; return [Math.cos(a) * q, Math.sin(a) * q]; }), ro: 1.4, ri: .6, k: .3 },
};
const SHAPES = ['circle', 'tri', 'square', 'star'];
for (const k of SHAPES) { // outward unit normals of the (convex hull) edges
  const d = SHP[k]; if (!d.v) continue; const h = k === 'star' ? d.v.filter((_, i) => i % 2 === 0) : d.v;
  d.en = h.map(([x, y], i) => { const [x2, y2] = h[(i + 1) % h.length], l = Math.hypot(y2 - y, x - x2); return [(y2 - y) / l, (x - x2) / l]; });
}
const VMAX = 2600, BAND = 24;

// distance from the body centre to its boundary along unit direction (ux,uy) (world)
function rho(b, ux, uy) {
  const v = b.v; if (!v) return b.r;
  const lx = ux * b.ca + uy * b.sa, ly = -ux * b.sa + uy * b.ca, n = v.length;
  let a = Math.atan2(ly, lx) - b.a0; a = ((a % TAU) + TAU) % TAU;
  const k = Math.min(n - 1, Math.floor(a / (TAU / n))), p = v[k], q = v[(k + 1) % n];
  const ex = q[0] - p[0], ey = q[1] - p[1], den = lx * ey - ly * ex;
  return den > 1e-9 ? (p[0] * q[1] - p[1] * q[0]) / den : b.ro;
}
// support: max extent along world direction (nx,ny); sets SX,SY = world offset of that vertex
let SX = 0, SY = 0;
function support(b, nx, ny) {
  const v = b.v; if (!v) { SX = nx * b.r; SY = ny * b.r; return b.r; }
  let best = -1e9;
  for (const [x, y] of v) {
    const wx = x * b.ca - y * b.sa, wy = x * b.sa + y * b.ca, d = wx * nx + wy * ny;
    if (d > best) { best = d; SX = wx; SY = wy; }
  }
  return best;
}
// rigid contact: push out by pen along n, impulse at offset (rx,ry) against a wall moving with (wvx,wvy)
function contact(b, nx, ny, pen, rx, ry, wvx, wvy, e, mu) {
  b.x += nx * pen; b.y += ny * pen;
  const vcx = b.vx - b.w * ry - wvx, vcy = b.vy + b.w * rx - wvy, vn = vcx * nx + vcy * ny;
  if (vn >= 0) return 0;
  const im = 1 / b.m, iI = 1 / b.I, rn = rx * ny - ry * nx, ee = vn > -70 ? 0 : e;
  const jn = -(1 + ee) * vn / (im + rn * rn * iI);
  b.vx += jn * nx * im; b.vy += jn * ny * im; b.w += rn * jn * iI;
  const tx = -ny, ty = nx, vt = (b.vx - b.w * ry - wvx) * tx + (b.vy + b.w * rx - wvy) * ty, rt = rx * ty - ry * tx;
  const jt = clamp(-vt / (im + rt * rt * iI), -mu * jn, mu * jn);
  b.vx += jt * tx * im; b.vy += jt * ty * im; b.w = clamp(b.w + rt * jt * iI, -30, 30);
  return -vn;
}
// body vs a point (spike tip, bar end cap, bumper) of radius th
function vertHit(b, px, py, th, wvx, wvy, e, mu) {
  const dx = b.x - px, dy = b.y - py, d = Math.hypot(dx, dy);
  if (d >= b.ro + th || d < 1e-6) return -1;
  const nx = dx / d, ny = dy / d, r = rho(b, -nx, -ny), pen = r + th - d;
  if (pen <= 0) return -1;
  return contact(b, nx, ny, pen, -nx * r, -ny * r, wvx, wvy, e, mu);
}
// polygon vs a convex wall corner P (spike tip, floor peak, exit edge) = the wedge behind both faces (inward normals n1, n2).
// Separating-axis test on the two face normals + the shape's (hull) edge normals that point into the wedge's normal cone,
// so a thin tip can never skewer a shape and get stuck poking out of its far side.
function wedgeHit(b, px, py, n1x, n1y, n2x, n2y, wvx, e, mu) {
  if (Math.hypot(b.x - px, b.y - py) >= b.ro) return -1;
  const V = b.v, ca = b.ca, sa = b.sa;
  let o1 = -1e9, o2 = -1e9, c1x = 0, c1y = 0, c2x = 0, c2y = 0;
  for (const [x, y] of V) {
    const wx = x * ca - y * sa, wy = x * sa + y * ca, rx = b.x + wx - px, ry = b.y + wy - py;
    const d1 = -(rx * n1x + ry * n1y), d2 = -(rx * n2x + ry * n2y);
    if (d1 > o1) { o1 = d1; c1x = wx; c1y = wy; } if (d2 > o2) { o2 = d2; c2x = wx; c2y = wy; }
  }
  if (o1 <= 0 || o2 <= 0) return -1;
  let best = o1, ax = n1x, ay = n1y, cx = c1x, cy = c1y;
  if (o2 < best) { best = o2; ax = n2x; ay = n2y; cx = c2x; cy = c2y; }
  const det = n1x * n2y - n1y * n2x;
  if (Math.abs(det) > 1e-9) for (const [lx, ly] of b.en) {
    const wx = lx * ca - ly * sa, wy = lx * sa + ly * ca, al = (wx * n2y - wy * n2x) / det, be = (n1x * wy - n1y * wx) / det;
    if (al < -1e-9 || be < -1e-9) continue; // wedge unbounded along this axis
    let mn = 1e9; for (const [x, y] of V) { const q = (b.x + x * ca - y * sa - px) * wx + (b.y + x * sa + y * ca - py) * wy; if (q < mn) mn = q; }
    const ov = -mn; if (ov <= 0) return -1;
    if (ov < best) { best = ov; ax = wx; ay = wy; cx = px - b.x; cy = py - b.y; }
  }
  return contact(b, ax, ay, best, cx, cy, wvx, 0, e, mu);
}
// body vs the face of a segment (thickness th); returns impact speed or -1.
// With an inward normal (inx,iny) the face is one-sided: a centre behind it is left to the safety net.
// Polygons: the deepest of the vertices that project onto the segment; corners past the ends are left to vertHit.
function faceHit(b, x1, y1, x2, y2, th, wv1x, wv1y, wv2x, wv2y, e, mu, inx, iny) {
  const ex = x2 - x1, ey = y2 - y1, l2 = ex * ex + ey * ey; if (l2 < 1e-6) return -1;
  const t = ((b.x - x1) * ex + (b.y - y1) * ey) / l2, sl = (b.ro + th) / Math.sqrt(l2);
  if (t <= -sl || t >= 1 + sl) return -1;
  let nx, ny, d;
  if (inx !== undefined) {
    d = (b.x - x1) * inx + (b.y - y1) * iny; if (d >= b.ro + th) return -1;
    // centre behind the face: inside the face's slab means it tunnelled (safety net); outside the slab a corner of the
    // shape may still be stuck in the wall next to a convex corner (e.g. the exit edge): handled below if really in the wall
    if (d <= 0 && (!b.v || d <= -b.ro || (t >= 0 && t <= 1))) return -1;
    nx = inx; ny = iny;
  }
  else {
    const tc = clamp(t, 0, 1), dx = b.x - x1 - ex * tc, dy = b.y - y1 - ey * tc; d = Math.hypot(dx, dy);
    if (d >= b.ro + th || d < 1e-6 || t <= 0 || t >= 1) return -1; nx = dx / d; ny = dy / d;
  }
  let best = -1e9, cx = 0, cy = 0;
  if (!b.v) { if (t <= 0 || t >= 1) return -1; best = b.r; cx = -nx * b.r; cy = -ny * b.r; }
  else for (const [x, y] of b.v) {
    const wx = x * b.ca - y * b.sa, wy = x * b.sa + y * b.ca, tv = ((b.x + wx - x1) * ex + (b.y + wy - y1) * ey) / l2;
    if (tv < 0 || tv > 1) continue;
    const s = -(wx * nx + wy * ny); if (s <= best) continue;
    if (d <= 0 && (s + th - d <= 0 || INSIDE(b.x + wx, b.y + wy))) continue;
    best = s; cx = wx; cy = wy;
  }
  const pen = best + th - d;
  if (pen <= 0) return -1;
  const tt = clamp(t, 0, 1);
  return contact(b, nx, ny, pen, cx, cy, wv1x + (wv2x - wv1x) * tt, wv1y + (wv2y - wv1y) * tt, e, mu);
}
let INSIDE = () => true; // set per step: point-in-free-region test
// two bodies
function pairHit(a, b, e, mu) {
  const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
  if (d >= a.ro + b.ro || d < 1e-6) return 0;
  const ux = dx / d, uy = dy / d, ra = rho(a, ux, uy), rb = rho(b, -ux, -uy);
  if (ra + rb - d <= 0) return 0;
  const pen = Math.min(ra + rb - d, .35 * Math.min(a.ri, b.ri)); // capped: never shove a centre through a wall
  const ima = 1 / a.m, imb = 1 / b.m, sm = ima + imb;
  a.x -= ux * pen * ima / sm; a.y -= uy * pen * ima / sm; b.x += ux * pen * imb / sm; b.y += uy * pen * imb / sm;
  const rax = ux * ra, ray = uy * ra, rbx = -ux * rb, rby = -uy * rb;
  let rvx = (b.vx - b.w * rby) - (a.vx - a.w * ray), rvy = (b.vy + b.w * rbx) - (a.vy + a.w * rax);
  const vn = rvx * ux + rvy * uy; if (vn >= 0) return 0;
  const jn = -(1 + (vn > -70 ? 0 : e)) * vn / sm;
  a.vx -= jn * ux * ima; a.vy -= jn * uy * ima; b.vx += jn * ux * imb; b.vy += jn * uy * imb;
  const tx = -uy, ty = ux;
  rvx = (b.vx - b.w * rby) - (a.vx - a.w * ray); rvy = (b.vy + b.w * rbx) - (a.vy + a.w * rax);
  const vt = rvx * tx + rvy * ty, rat = rax * ty - ray * tx, rbt = rbx * ty - rby * tx;
  const jt = clamp(-vt / (sm + rat * rat / a.I + rbt * rbt / b.I), -mu * jn, mu * jn);
  a.vx -= jt * tx * ima; a.vy -= jt * ty * ima; a.w = clamp(a.w - rat * jt / a.I, -30, 30);
  b.vx += jt * tx * imb; b.vy += jt * ty * imb; b.w = clamp(b.w + rbt * jt / b.I, -30, 30);
  return -vn;
}

/* ===== Spike profiles: points after the wall point (0,y0), ending at (0,y1); x is towards the shaft (×s) ===== */
function profile(style, s, y0, y1, dep) {
  const seg = y1 - y0, mid = (y0 + y1) / 2;
  if (style === 'saw') return [[s * dep, y1 - seg * .14], [0, y1]];
  if (style === 'teeth') { const th = seg * .62, rise = dep * .42; return [[s * dep, y0 + rise], [s * dep, y0 + th], [0, y0 + th], [0, y1]]; }
  if (style === 'round') { // triangle with a big fillet at the tip -> dome
    const T = [s * dep, mid], la = Math.hypot(dep, seg / 2), ua = [-s * dep / la, -seg / 2 / la], ub = [-s * dep / la, seg / 2 / la];
    const g = Math.acos(clamp(ua[0] * ub[0] + ua[1] * ub[1], -1, 1)) / 2, lt = la * .55, bl = Math.hypot(ua[0] + ub[0], ua[1] + ub[1]);
    const bx = (ua[0] + ub[0]) / bl, by = (ua[1] + ub[1]) / bl, oc = lt / Math.cos(g), O = [T[0] + bx * oc, T[1] + by * oc], rad = lt * Math.tan(g);
    const P1 = [T[0] + ua[0] * lt, T[1] + ua[1] * lt], P2 = [T[0] + ub[0] * lt, T[1] + ub[1] * lt];
    const a1 = Math.atan2(P1[1] - O[1], P1[0] - O[0]); let da = Math.atan2(P2[1] - O[1], P2[0] - O[0]) - a1;
    while (da > Math.PI) da -= TAU; while (da < -Math.PI) da += TAU;
    const out = [P1]; for (let k = 1; k < 7; k++) out.push([O[0] + Math.cos(a1 + da * k / 7) * rad, O[1] + Math.sin(a1 + da * k / 7) * rad]);
    out.push(P2, [0, y1]); return out;
  }
  return [[s * dep, mid], [0, y1]]; // tri
}
const maxDep = (style, seg) => style === 'teeth' ? (seg * .62 - 8) / .42 : style === 'saw' ? seg * 1.8 : seg * 1.4;

const MULTC = { 1: '#ffd23f', 2: '#4dff7a', 3: '#3fd8ff', 4: '#ff5cf0', 5: '#ff8a3d' };

const E = {
  params: [
    R_('teeth', 'Шипов на стене', 2, 14, 1), R_('depth', 'Глубина шипов', 20, 220, 2),
    S_('spike', 'Форма шипов', [['tri', 'Треугольники'], ['round', 'Полукруглые'], ['teeth', 'Зубья'], ['saw', 'Пила']]),
    C_('stagger', 'Шипы вразнобой (сдвиг справа)'),
    S_('wallMove', 'Стены', [['static', 'Неподвижные'], ['breathe', 'Сжимаются'], ['sway', 'Качаются']]),
    S_('obst', 'Внутри шахты', [['none', 'Пусто'], ['bars', 'Вертушки'], ['bumpers', 'Отбойники']]),
    R_('width', 'Ширина шахты', 320, 900, 5), R_('len', 'Длина шахты', 500, 1150, 10),
    R_('exits', 'Выходов', 1, 3, 1), S_('exitMode', 'Множители выходов', [['same', 'Одинаковые'], ['mixed', 'Разные (×1, ×2, ×3)']]),
    R_('exitW', 'Ширина выхода', 40, 300, 2), R_('spawn', 'Новых фигур за выход', 1, 4, 1), R_('start', 'Фигур в начале', 1, 6, 1),
    R_('maxObj', 'Всего фигур', 5, 400, 5), R_('ballR', 'Размер фигур', 8, 50, 1),
    S_('shape', 'Фигуры', [['circle', 'Круги'], ['tri', 'Треугольники'], ['square', 'Квадраты'], ['star', 'Звёздочки'], ['mix', 'Вперемешку']]),
    S_('medium', 'Среда', [['air', 'Воздух'], ['water', 'Вода (плавают)']]),
    R_('grav', 'Гравитация', 200, 3500, 10), R_('bounce', 'Упругость', .2, 1.05, .01),
    C_('collide', 'Фигуры сталкиваются'), TRAIL, S_('palette', 'Палитра', palOpts),
  ],
  init(S, p) {
    const r = p.ballR, roM = r * (p.shape === 'mix' ? 1.4 : (SHP[p.shape] || SHP.circle).ro);
    const w = p.width, L = CX - w / 2, R = CX + w / 2;
    let n = clamp(Math.round(p.exits) || 1, 1, 3);
    while (n > 1 && w / (2 * n) - 22 < 2.3 * roM) n--;
    const ex = clamp(Math.max(p.exitW / 2, 2.3 * roM), 0, w / (2 * n) - 22);
    const fd = clamp(.95 * (w / (2 * n) - ex), 80, 260), ch = 3 * roM + 24;
    const len = clamp(p.len, 400, 1250 - fd), top = Math.round(400 + (1250 - len - fd) / 2), bot = top + len, ey = bot + fd;
    const nt = clamp(Math.round(p.teeth), 2, 14), seg = len / nt, style = p.spike || 'tri';
    // wall motion amplitude & room for obstacles
    const mv = p.wallMove || 'static', Aw = mv === 'static' ? 0 : 38, bt = 9;
    const needObst = p.obst === 'bars' ? 2 * (2.4 * roM + bt + 55) : p.obst === 'bumpers' ? 2 * (2.6 * roM + 30) : 0;
    const dep = Math.max(0, Math.min(p.depth, maxDep(style, seg), (w - Math.max(3.3 * roM, needObst) - 2 * Aw) / 2));
    const A = Aw ? clamp((w - 2 * dep - 3.3 * roM) / 2, 0, Aw) : 0;
    // closed outline of the free region: left wall (top->bottom), floor with exits/chutes, right wall (bottom->top)
    const V = []; // [x, y, side(0 fixed,1 left,2 right), drawSegToNext, solidSegToNext]
    const wall = (s, X, spans) => { const pts = [[0, top]]; for (const [y0, y1, sp] of spans) { if (sp && dep > 2) pts.push(...profile(style, s, y0, y1, dep)); else pts.push([0, y1]); } return pts.map(([dx, y]) => [X + dx, y]); };
    const spansL = [], spansR = [];
    for (let i = 0; i < nt; i++) spansL.push([top + i * seg, top + (i + 1) * seg, 1]);
    if (p.stagger) { spansR.push([top, top + seg / 2, 0]); for (let i = 0; i < nt - 1; i++) spansR.push([top + seg / 2 + i * seg, top + seg / 2 + (i + 1) * seg, 1]); spansR.push([bot - seg / 2, bot, 0]); }
    else spansR.push(...spansL);
    for (const v of wall(1, L, spansL)) V.push([v[0], v[1], 1, 1, 1]);
    const exits = [], mults = this.mults(p, n);
    for (let i = 0; i < n; i++) {
      const xc = L + (i + .5) * w / n;
      V.push([xc - ex, ey, 0, 0, 1], [xc - ex, ey + ch, 0, 0, 0], [xc + ex, ey + ch, 0, 0, 1], [xc + ex, ey, 0, 1, 1]);
      if (i < n - 1) V.push([L + (i + 1) * w / n, bot + fd * .12, 0, 1, 1]);
      exits.push({ x: xc, hw: ex, m: mults[i], fl: 0, cnt: 0 });
    }
    for (const v of wall(-1, R, spansR).reverse()) V.push([v[0], v[1], 2, 1, 1]);
    const VV = V.filter((v, i) => { const q = V[(i + V.length - 1) % V.length]; return Math.hypot(v[0] - q[0], v[1] - q[1]) > .5; });
    const nv = VV.length;
    const g = S.g = {
      top, bot, ey, L, R, w, ex, ch, dep, seg, len, nt, A, mv, roM, nv, bt,
      bx: Float64Array.from(VV, v => v[0]), x: Float64Array.from(VV, v => v[0]), y: Float64Array.from(VV, v => v[1]), vx: new Float64Array(nv),
      side: Uint8Array.from(VV, v => v[2]), drawn: Uint8Array.from(VV, v => v[3]), solid: Uint8Array.from(VV, v => v[4]),
      y0: top - 40, bands: [], vbands: [], stamp: new Uint32Array(nv), q: 1,
    };
    const nb = Math.ceil((ey + ch + 60 - g.y0) / BAND); for (let i = 0; i < nb; i++) { g.bands.push([]); g.vbands.push([]); }
    const bi = g.bi = y => clamp(Math.floor((y - g.y0) / BAND), 0, nb - 1);
    for (let i = 0; i < nv; i++) {
      const j = (i + 1) % nv, a = bi(Math.min(g.y[i], g.y[j])), b = bi(Math.max(g.y[i], g.y[j]));
      for (let k = a; k <= b; k++) g.bands[k].push(i);
      g.vbands[bi(g.y[i])].push(i);
    }
    // inner free corridor (worst case) used for spawning and obstacles
    // inward normals (the free region is on the same side of every edge)
    let area = 0; for (let i = 0; i < nv; i++) { const j = (i + 1) % nv; area += g.x[i] * g.y[j] - g.x[j] * g.y[i]; }
    const sg = g.sg = area > 0 ? 1 : -1; g.mixed = []; g.nx = new Float64Array(nv); g.ny = new Float64Array(nv);
    for (let i = 0; i < nv; i++) { const j = (i + 1) % nv, ex = g.x[j] - g.x[i], ey = g.y[j] - g.y[i], l = Math.hypot(ex, ey) || 1; g.nx[i] = -sg * ey / l; g.ny[i] = sg * ex / l; if (g.side[i] !== g.side[j]) g.mixed.push(i); }
    // convex solid corners (the free region is reflex there): both neighbouring edges solid and turning away from the free side
    g.cvx = new Uint8Array(nv);
    for (let i = 0; i < nv; i++) {
      const h = (i + nv - 1) % nv, j = (i + 1) % nv; if (!g.solid[h] || !g.solid[i]) continue;
      const e1x = g.x[i] - g.x[h], e1y = g.y[i] - g.y[h], e2x = g.x[j] - g.x[i], e2y = g.y[j] - g.y[i];
      if ((e2x * g.nx[h] + e2y * g.ny[h]) < -1e-6) g.cvx[i] = 1; // next edge bends into the wall side
    }
    g.inL = L + dep + A; g.inR = R - dep - A;
    S.ex = exits; S.bars = []; S.bump = [];
    const half = (g.inR - g.inL) / 2, yMin = top + 6 * roM + 30, yMax = bot - 2.6 * roM;
    if (p.obst === 'bars') {
      const Lb = Math.min(half - 2.4 * roM - bt, 190);
      if (Lb >= 40) {
        const pitch = 2 * Lb + 2 * bt + 2.6 * roM, room = yMax - yMin - 2 * Lb - 2 * bt, nB = clamp(Math.floor(room / pitch) + 1, 0, 3);
        const dir = rnd() < .5 ? 1 : -1;
        for (let i = 0; i < nB; i++) {
          const y = nB === 1 ? (yMin + yMax) / 2 : yMin + Lb + bt + i * (room / (nB - 1));
          S.bars.push({ x: CX, y, L: Lb, a: rnd() * TAU, w: (i % 2 ? -1 : 1) * dir * rr(1.1, 2), fl: 0 });
        }
      }
    } else if (p.obst === 'bumpers') {
      const rb = clamp(half * .22, 22, 46), sx = half - 2.6 * roM - rb, pitch = 2 * rb + 2.8 * roM;
      if (sx >= 0) {
        const room = yMax - yMin - 2 * rb, nB = clamp(Math.floor(room / pitch) + 1, 0, 7), o = rnd() < .5 ? 1 : -1;
        for (let i = 0; i < nB; i++) {
          const y = nB === 1 ? (yMin + yMax) / 2 : yMin + rb + i * room / (nB - 1);
          S.bump.push({ x: CX + (i % 2 ? 1 : -1) * o * sx * .75, y, r: rb, fl: 0 });
        }
      }
    }
    S.total = 0; S.out = 0; S.multSum = 0; S.rescue = 0; S.kicks = 0; S.fin = 0; S.uid = 0;
    S.start = clamp(Math.round(p.start) || 1, 1, p.maxObj); S.pend = S.start;
    S.labs = []; S.rings = []; S.bub = []; S.water = p.medium === 'water';
    this.walls(S, 0);
    this.trySpawn(S, p);
  },
  mults(p, n) {
    const s = clamp(Math.round(p.spawn) || 2, 1, 4);
    if (p.exitMode !== 'mixed' || n === 1) return Array(n).fill(s);
    const base = n === 2 ? [Math.max(1, s - 1), s + 1] : [Math.max(1, s - 1), s, s + 1];
    for (let i = base.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [base[i], base[j]] = [base[j], base[i]]; }
    return base;
  },
  // move the walls to time t (breathe: both walls move in/out; sway: both move left/right together)
  walls(S, t) {
    const g = S.g; if (!g.A) return;
    const om = 1.3, oL = Math.sin(t * om) * g.A, vL = Math.cos(t * om) * g.A * om, k = g.mv === 'breathe' ? -1 : 1;
    for (let i = 0; i < g.nv; i++) { const s = g.side[i]; if (s === 1) { g.x[i] = g.bx[i] + oL; g.vx[i] = vL; } else if (s === 2) { g.x[i] = g.bx[i] + k * oL; g.vx[i] = k * vL; } }
    for (const i of g.mixed) { const j = (i + 1) % g.nv, ex = g.x[j] - g.x[i], ey = g.y[j] - g.y[i], l = Math.hypot(ex, ey) || 1; g.nx[i] = -g.sg * ey / l; g.ny[i] = g.sg * ex / l; }
  },
  newBody(S, p, x, y) {
    const k = p.shape === 'mix' ? SHAPES[Math.floor(rnd() * 4)] : (SHP[p.shape] ? p.shape : 'circle'), d = SHP[k], r = p.ballR, m = r * r / 400;
    return { id: ++S.uid, x, y, r, c: pal(p.palette, rnd()), vx: rr(-90, 90), vy: rr(0, 80), tr: [], shape: k, v: d.v ? d.v.map(([a, b]) => [a * r, b * r]) : null,
      en: d.en,
      ro: d.ro * r, ri: d.ri * r, a0: d.a0 === undefined ? -Math.PI / 2 : d.a0, ang: rnd() * TAU, w: rr(-3, 3), ca: 1, sa: 0, m, I: d.k * m * (d.ro * r) ** 2,
      bt: S.t, sx: x, sy: y, cx: x, cy: y, ct: 0, still: 0 };
  },
  trySpawn(S, p) {
    const g = S.g, ro = g.roM, y0 = g.top + ro + 10;
    for (let tries = 0; S.pend > 0 && tries < 8; tries++) {
      const x = g.inR - g.inL > 2 * ro + 12 ? rr(g.inL + ro + 6, g.inR - ro - 6) : CX, y = rr(y0, y0 + 2.5 * ro);
      let ok = true;
      for (const o of S.balls) if (Math.abs(o.y - y) < o.ro + ro + 112 && Math.hypot(o.x - x, o.y - y) < o.ro + ro + 6 + Math.hypot(o.vx, o.vy) * .04) { ok = false; break; }
      if (!ok) continue;
      const b = this.newBody(S, p, x, y); b.ca = Math.cos(b.ang); b.sa = Math.sin(b.ang);
      S.balls.push(b); S.pend--; S.total++;
      S.rings.push({ x, y, t: 0, c: b.c, r: b.ro });
    }
  },
  // point in the free region (ray cast to +x)
  inside(S, x, y) {
    const g = S.g; if (!(y >= g.y0 && y < g.y0 + g.bands.length * BAND)) return false;
    let c = false;
    for (const i of g.bands[g.bi(y)]) {
      const j = (i + 1) % g.nv, y1 = g.y[i], y2 = g.y[j];
      if ((y1 > y) !== (y2 > y)) { const xi = g.x[i] + (y - y1) / (y2 - y1) * (g.x[j] - g.x[i]); if (xi > x) c = !c; }
    }
    return c;
  },
  // centre ended up outside the shaft: put it back in front of the nearest wall face (or at its last valid spot)
  rescue(S, b) {
    const g = S.g; let best = 1e18, bi = -1, bt = 0;
    for (let i = 0; i < g.nv; i++) {
      if (!g.solid[i]) continue;
      const j = (i + 1) % g.nv, ex = g.x[j] - g.x[i], ey = g.y[j] - g.y[i], l2 = ex * ex + ey * ey || 1;
      const t = clamp(((b.x - g.x[i]) * ex + (b.y - g.y[i]) * ey) / l2, 0, 1), d = (b.x - g.x[i] - ex * t) ** 2 + (b.y - g.y[i] - ey * t) ** 2;
      if (d < best) { best = d; bi = i; bt = t; }
    }
    S.rescue++;
    if (bi >= 0) {
      const j = (bi + 1) % g.nv, nx = g.nx[bi], ny = g.ny[bi], qx = g.x[bi] + (g.x[j] - g.x[bi]) * bt, qy = g.y[bi] + (g.y[j] - g.y[bi]) * bt, s = support(b, -nx, -ny) + .5;
      const x = qx + nx * s, y = qy + ny * s;
      if (this.inside(S, x, y)) { b.x = x; b.y = y; const vn = b.vx * nx + b.vy * ny; if (vn < 0) { b.vx -= 1.3 * vn * nx; b.vy -= 1.3 * vn * ny; } b.sx = x; b.sy = y; return; }
    }
    b.x = b.sx; b.y = b.sy; b.vx *= -.4; b.vy *= -.4;
  },
  collideWalls(S, b, e, mu) {
    const g = S.g, a = g.bi(b.y - b.ro - 2), z = g.bi(b.y + b.ro + 2), q = ++g.q;
    let hit = 0;
    for (let k = a; k <= z; k++) {
      for (const i of g.bands[k]) {
        if (g.stamp[i] === q || !g.solid[i]) continue; g.stamp[i] = q;
        const j = (i + 1) % g.nv;
        const v = faceHit(b, g.x[i], g.y[i], g.x[j], g.y[j], 0, g.vx[i], 0, g.vx[j], 0, e, mu, g.nx[i], g.ny[i]); if (v > hit) hit = v;
      }
    }
    for (let k = a; k <= z; k++) for (const i of g.vbands[k]) {
      let v;
      if (!b.v) v = vertHit(b, g.x[i], g.y[i], 0, g.vx[i], 0, e, mu);
      else if (g.cvx[i]) { const h = (i + g.nv - 1) % g.nv; v = wedgeHit(b, g.x[i], g.y[i], g.nx[h], g.ny[h], g.nx[i], g.ny[i], g.vx[i], e, mu); }
      else continue;
      if (v > hit) hit = v;
    }
    for (const o of S.bars) {
      if (Math.abs(b.x - o.x) > o.L + b.ro + g.bt || Math.abs(b.y - o.y) > o.L + b.ro + g.bt) continue;
      const c = Math.cos(o.a) * o.L, s = Math.sin(o.a) * o.L, x1 = o.x - c, y1 = o.y - s, x2 = o.x + c, y2 = o.y + s;
      // velocity of a bar point = w x (P - pivot)
      let v = faceHit(b, x1, y1, x2, y2, g.bt, o.w * s, -o.w * c, -o.w * s, o.w * c, e, mu);
      v = Math.max(v, vertHit(b, x1, y1, g.bt, o.w * s, -o.w * c, e, mu), vertHit(b, x2, y2, g.bt, -o.w * s, o.w * c, e, mu));
      if (v > 0) { o.fl = 1; if (v > hit) hit = v; }
    }
    for (let i = 0; i < S.bump.length; i++) {
      const o = S.bump[i], v = vertHit(b, o.x, o.y, o.r, 0, 0, 1, .05);
      if (v >= 0) {
        const dx = b.x - o.x, dy = b.y - o.y, d = Math.hypot(dx, dy) || 1, kk = S.water ? 140 : 260;
        b.vx += dx / d * kk; b.vy += dy / d * kk; o.fl = 1;
        if (v > 60) S.sfx(5 + (i % 8), .12);
      }
    }
    return hit;
  },
  step(S, p, h) {
    const g = S.g, t = S.t, water = S.water;
    this.walls(S, t + h);
    INSIDE = (x, y) => this.inside(S, x, y);
    for (const o of S.bars) o.a += o.w * h;
    if (S.pend > 0) this.trySpawn(S, p);
    const geff = water ? Math.max(260, p.grav * .3) : p.grav, drag = water ? 2.2 : .04, e = clamp(water ? p.bounce * .45 : p.bounce, 0, 1.05), mu = .12;
    // per-body sub-stepping: each substep moves a body less than 40% of its inner radius (walls can't be skipped)
    let loud = 0, ly = 0;
    for (const b of S.balls) {
      const vm = Math.hypot(b.vx, b.vy) + b.ro * Math.abs(b.w) * .5 + Math.abs(g.A * 1.3);
      const ns = clamp(Math.ceil((vm + 160) * h / (.4 * b.ri)), 1, 12), dt = h / ns, dmp = 1 / (1 + drag * dt);
      for (let k = 0; k < ns; k++) {
        let ax = 0, ay = geff;
        if (water) { ax += 230 * Math.sin(b.y / 140 + t * .9 + b.id); ay += 70 * Math.cos(b.x / 110 - t * .7); }
        b.vx = (b.vx + ax * dt) * dmp; b.vy = (b.vy + ay * dt) * dmp; b.w *= water ? 1 - 1.5 * dt : 1 - .2 * dt;
        const sp = Math.hypot(b.vx, b.vy); if (sp > VMAX) { b.vx *= VMAX / sp; b.vy *= VMAX / sp; }
        b.x += b.vx * dt; b.y += b.vy * dt; b.ang += b.w * dt; b.ca = Math.cos(b.ang); b.sa = Math.sin(b.ang);
        const v = this.collideWalls(S, b, e, mu); if (v > loud) { loud = v; ly = b.y; }
      }
    }
    if (p.collide && S.balls.length > 1) {
      const B = S.balls, cs = 2 * g.roM + 1, m = new Map();
      for (let i = 0; i < B.length; i++) { const kk = Math.floor(B[i].x / cs) * 4096 + Math.floor(B[i].y / cs); let a = m.get(kk); if (!a) m.set(kk, a = []); a.push(i); }
      for (let i = 0; i < B.length; i++) {
        const b = B[i], gx = Math.floor(b.x / cs), gy = Math.floor(b.y / cs);
        for (let ox = -1; ox <= 1; ox++) for (let oy = -1; oy <= 1; oy++) {
          const a = m.get((gx + ox) * 4096 + gy + oy); if (!a) continue;
          for (const j of a) if (j > i) pairHit(b, B[j], e * .9, .08);
        }
      }
      for (const b of B) this.collideWalls(S, b, e, mu);
    }
    if (loud > 260) S.sfx(clamp(Math.floor((ly - g.top) / (g.ey - g.top) * 10), 0, 9), clamp(loud / 9000, .03, .14));
    // safety net, exits, anti-stuck
    let born = 0;
    for (const b of S.balls) {
      if (!Number.isFinite(b.x + b.y + b.vx + b.vy + b.w)) { b.x = b.sx; b.y = b.sy; b.vx = b.vy = b.w = 0; }
      if (this.inside(S, b.x, b.y)) { b.sx = b.x; b.sy = b.y; }
      else { if (S.dbg) S.dbg.push({ id: b.id, sh: b.shape, x: b.x, y: b.y, sx: b.sx, sy: b.sy, vx: b.vx, vy: b.vy, t: S.t }); this.rescue(S, b); }
      if (b.y > g.ey + b.ro * .5) {
        let ei = 0; for (let i = 1; i < S.ex.length; i++) if (Math.abs(S.ex[i].x - b.x) < Math.abs(S.ex[ei].x - b.x)) ei = i;
        const X = S.ex[ei], add = Math.max(0, Math.min(X.m, p.maxObj - S.total - S.pend));
        b.dead = true; S.out++; X.cnt++; X.fl = 1; S.multSum += X.m; S.pend += add; born++;
        if (S.parts.length < 700) burst(S, b.x, g.ey, 12, MULTC[X.m] || '#4dff7a', 520, 9, .7);
        if (add > 0) S.labs.push({ x: X.x + rr(-X.hw * .3, X.hw * .3), y: g.ey - 30, t: 0, n: add, c: MULTC[X.m] || '#4dff7a' });
        S.sfx(9 + Math.min(6, X.m + (S.out % 3)), .22);
        continue;
      }
      b.ct += h;
      if (b.ct >= .5) {
        if (Math.hypot(b.x - b.cx, b.y - b.cy) < .25 * b.r + 1) b.still += b.ct; else b.still = 0;
        b.cx = b.x; b.cy = b.y; b.ct = 0;
        if (b.still >= 1.5) { // nudge a resting / jammed shape loose
          const kk = water ? .9 : 1; b.vx += rr(-1, 1) * 260 * kk; b.vy -= rr(200, 420) * kk; b.w += rr(-6, 6); b.still = 0; S.kicks++;
        }
      }
    }
    if (born) S.balls = S.balls.filter(b => !b.dead);
    // fx
    for (const X of S.ex) X.fl = Math.max(0, X.fl - h * 2.5);
    for (const o of S.bars) o.fl = Math.max(0, o.fl - h * 3);
    for (const o of S.bump) o.fl = Math.max(0, o.fl - h * 3);
    for (const l of S.labs) { l.t += h; l.y -= 90 * h; }
    if (S.labs.length) S.labs = S.labs.filter(l => l.t < 1.1);
    for (const r of S.rings) r.t += h;
    if (S.rings.length) S.rings = S.rings.filter(r => r.t < .45);
    if (water) {
      if (S.bub.length < 36 && rnd() < h * 14) S.bub.push({ x: rr(g.inL, g.inR), y: g.ey - rr(0, 60), r: rr(3, 9), ph: rnd() * TAU });
      for (const u of S.bub) { u.y -= (40 + u.r * 9) * h; u.ph += h * 3; }
      S.bub = S.bub.filter(u => u.y > g.top + 14);
    }
    if (!S.fin && !S.balls.length && !S.pend) {
      S.fin = S.t + h;
      for (const X of S.ex) { X.fl = 1; burst(S, X.x, g.ey, 40, MULTC[X.m] || '#4dff7a', 900, 11, 1.2); }
      for (let i = 0; i < 6; i++) burst(S, rr(g.L, g.R), g.top + 40, 14, pal(p.palette, rnd()), 700, 10, 1.4);
      S.sfx(15, .3);
    }
  },
  done: S => !S.balls.length && !S.pend,
  count: (S, p) => `Вылетело: ${S.out} из ${p.maxObj}`,
  draw(c, S, p) {
    const g = S.g, fin = S.fin ? clamp(1 - (S.t - S.fin) / 2, 0, 1) : 0;
    c.lineJoin = 'round'; c.lineCap = 'round';
    if (S.water) {
      c.beginPath(); for (let i = 0; i < g.nv; i++) i ? c.lineTo(g.x[i], Math.min(g.y[i], g.ey + 8)) : c.moveTo(g.x[i], g.y[i]); c.closePath();
      const gr = c.createLinearGradient(0, g.top, 0, g.ey); gr.addColorStop(0, 'rgba(40,150,230,.10)'); gr.addColorStop(1, 'rgba(20,90,200,.28)');
      c.fillStyle = gr; c.fill();
      c.strokeStyle = 'rgba(170,225,255,.45)'; c.lineWidth = 2.5;
      for (const u of S.bub) { c.beginPath(); c.arc(u.x + Math.sin(u.ph) * 5, u.y, u.r, 0, TAU); c.stroke(); }
    }
    for (const X of S.ex) if (X.fl > 0) {
      const hh = 60 + 120 * X.fl, gr = c.createLinearGradient(0, g.ey - hh, 0, g.ey + 6);
      gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, MULTC[X.m] || '#4dff7a');
      c.globalAlpha = X.fl * .55; c.fillStyle = gr; c.fillRect(X.x - X.hw, g.ey - hh, X.hw * 2, hh + 6); c.globalAlpha = 1;
    }
    // walls
    const wc = fin > 0 ? '#9dffb0' : (S.water ? '#bfe6ff' : '#f4e9b8');
    c.beginPath(); let open = false;
    for (let i = 0; i < g.nv; i++) {
      if (!g.drawn[i]) { open = false; continue; }
      const j = (i + 1) % g.nv;
      if (!open) { c.moveTo(g.x[i], g.y[i]); open = true; }
      c.lineTo(g.x[j], g.y[j]);
    }
    c.strokeStyle = wc; c.globalAlpha = .12 + fin * .25; c.lineWidth = 22; c.stroke(); c.globalAlpha = 1; c.lineWidth = 6; c.stroke();
    // exit pads; the multiplier is shown as pips (one dot per new shape), no text
    for (const X of S.ex) {
      const col = MULTC[X.m] || '#4dff7a', pr = 10 + X.fl * 5, gap = 32;
      c.fillStyle = col; c.fillRect(X.x - X.hw + 6, g.ey + 2, X.hw * 2 - 12, 10 + X.fl * 8);
      for (let i = 0; i < X.m; i++) { c.beginPath(); c.arc(X.x + (i - (X.m - 1) / 2) * gap, g.ey + 46, pr, 0, TAU); c.fill(); }
    }
    for (const o of S.bars) {
      const cx = Math.cos(o.a) * o.L, sy = Math.sin(o.a) * o.L;
      c.strokeStyle = o.fl > 0 ? '#ffe0b0' : '#ff9d3d'; c.lineWidth = g.bt * 2; c.beginPath(); c.moveTo(o.x - cx, o.y - sy); c.lineTo(o.x + cx, o.y + sy); c.stroke();
      c.fillStyle = '#2a2230'; c.beginPath(); c.arc(o.x, o.y, 6, 0, TAU); c.fill();
    }
    for (const o of S.bump) {
      c.globalAlpha = .16 + o.fl * .4; c.fillStyle = '#ff4fa3'; c.beginPath(); c.arc(o.x, o.y, o.r + 8 + o.fl * 12, 0, TAU); c.fill(); c.globalAlpha = 1;
      c.strokeStyle = o.fl > .2 ? '#fff' : '#ff4fa3'; c.lineWidth = 6; c.beginPath(); c.arc(o.x, o.y, o.r - 3, 0, TAU); c.stroke();
      c.fillStyle = 'rgba(255,79,163,.35)'; c.beginPath(); c.arc(o.x, o.y, Math.max(4, o.r - 12), 0, TAU); c.fill();
    }
    drawParts(c, S);
    if (+p.trail) for (const b of S.balls) trail(c, b);
    for (const r of S.rings) { const k = r.t / .45; c.globalAlpha = 1 - k; c.strokeStyle = r.c; c.lineWidth = 4; c.beginPath(); c.arc(r.x, r.y, r.r * (1 + k * 1.6), 0, TAU); c.stroke(); }
    c.globalAlpha = 1;
    for (const b of S.balls) {
      const sc = clamp((S.t - b.bt) / .18, .2, 1);
      c.save(); c.translate(b.x, b.y); c.rotate(b.ang); c.scale(sc, sc); c.fillStyle = b.c; c.beginPath();
      if (b.v) { b.v.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y)); c.closePath(); } else c.arc(0, 0, b.r, 0, TAU);
      c.fill(); c.strokeStyle = 'rgba(255,255,255,.55)'; c.lineWidth = 3; c.stroke();
      c.fillStyle = 'rgba(255,255,255,.45)'; c.beginPath(); c.arc(b.r * .38, 0, b.r * .2, 0, TAU); c.fill();
      c.restore();
    }
    // "+N" without text: N bright dots rising from the exit
    for (const l of S.labs) {
      c.globalAlpha = clamp(1.4 - l.t * 1.3, 0, 1); c.fillStyle = l.c;
      const pr = 7 + 5 * Math.min(1, l.t * 6);
      for (let i = 0; i < l.n; i++) { c.beginPath(); c.arc(l.x + (i - (l.n - 1) / 2) * pr * 2.6, l.y, pr, 0, TAU); c.fill(); }
    }
    c.globalAlpha = 1;
    if (S.fin) { // finale: the shaft fills with a green pulse and rings spread from every exit
      const k = S.t - S.fin;
      c.beginPath(); for (let i = 0; i < g.nv; i++) i ? c.lineTo(g.x[i], Math.min(g.y[i], g.ey)) : c.moveTo(g.x[i], g.y[i]); c.closePath();
      c.globalAlpha = clamp(.3 - k * .12, 0, .3); c.fillStyle = '#4dff7a'; c.fill();
      c.lineWidth = 6;
      for (const X of S.ex) for (let j = 0; j < 3; j++) {
        const q = k - j * .25; if (q < 0 || q > 1.4) continue;
        c.globalAlpha = clamp(1 - q / 1.4, 0, 1); c.strokeStyle = MULTC[X.m] || '#4dff7a'; c.beginPath(); c.arc(X.x, g.ey, 30 + q * 420, Math.PI, TAU); c.stroke();
      }
      c.globalAlpha = 1;
    }
  },
  randomize(card, rng) {
    const pick = a => a[Math.floor(rng() * a.length)], ri = (a, b) => Math.round(a + (b - a) * rng()), rf = (a, b, s) => +(Math.round((a + (b - a) * rng()) / s) * s).toFixed(2);
    const p = { ...card.def };
    p.palette = pick(palOpts.map(o => o[0]));
    p.shape = pick(['circle', 'tri', 'square', 'star', 'mix', 'mix']);
    p.spike = pick(['tri', 'tri', 'round', 'teeth', 'saw']);
    p.stagger = rng() < .4;
    p.teeth = ri(3, 9); p.width = rf(440, 820, 5); p.len = rf(760, 1150, 10); p.ballR = ri(13, 28);
    p.depth = rf(50, 170, 2); p.exitW = rf(90, 180, 2); p.bounce = rf(.55, .95, .01); p.grav = rf(900, 2200, 10);
    p.spawn = rng() < .8 ? 2 : 3; p.start = ri(1, 3); p.maxObj = rf(40, 140, 5); p.collide = rng() < .85;
    p.trail = pick(['0', '0', '10']); p.wallMove = 'static'; p.obst = 'none'; p.medium = 'air'; p.exits = 1; p.exitMode = 'same';
    if (rng() < .25) p.wallMove = pick(['breathe', 'sway']);
    if (rng() < .25) p.obst = pick(['bars', 'bumpers']);
    if (card.id === 'shaftwater') { p.medium = 'water'; p.spike = pick(['round', 'round', 'tri', 'saw']); p.maxObj = rf(30, 90, 5); p.bounce = rf(.5, .9, .01); }
    if (card.id === 'shaftspin') { p.obst = 'bars'; p.width = rf(640, 880, 5); p.ballR = ri(12, 20); p.depth = rf(40, 110, 2); p.teeth = ri(4, 9); if (rng() < .5) p.wallMove = pick(['breathe', 'sway']); }
    if (card.id === 'shaftmulti') { p.exits = ri(2, 3); p.exitMode = 'mixed'; p.width = rf(700, 900, 5); p.ballR = ri(12, 20); p.exitW = rf(80, 120, 2); p.spawn = 2; p.maxObj = rf(80, 200, 10); if (rng() < .5) p.obst = 'bumpers'; }
    if (p.obst === 'bars' && p.width < 600) p.width = rf(600, 800, 5);
    return p;
  },
};

const BASE = { teeth: 6, depth: 110, spike: 'tri', stagger: false, wallMove: 'static', obst: 'none', width: 560, len: 1000, exits: 1, exitMode: 'same',
  exitW: 120, spawn: 2, start: 1, maxObj: 100, ballR: 22, shape: 'mix', medium: 'air', grav: 1300, bounce: .8, collide: true, trail: '0', palette: 'rainbow' };
Z.register('shaft', E, [
  { id: 'shaft', title: 'Дойдут ли все до выхода?', name: 'Шахта с шипами', desc: 'Фигуры летят между шипами, вылет через выход — две новые сверху.', def: { ...BASE } },
  { id: 'shaftwater', title: 'Сколько их выплывет?', name: 'Подводная шахта', desc: 'Фигуры медленно плавают между круглыми шипами, течение качает их из стороны в сторону.',
    def: { ...BASE, medium: 'water', spike: 'round', stagger: true, teeth: 5, depth: 120, width: 600, ballR: 20, bounce: .7, grav: 1400, maxObj: 60, start: 3, palette: 'ice' } },
  { id: 'shaftspin', title: 'Проскочат ли через вертушки?', name: 'Шахта с вертушками', desc: 'Внутри крутятся планки и отбивают фигуры, стены с зубьями медленно сжимаются.',
    def: { ...BASE, obst: 'bars', spike: 'teeth', wallMove: 'breathe', width: 780, depth: 70, teeth: 7, ballR: 15, shape: 'square', maxObj: 120, exitW: 110, palette: 'sunset', grav: 1500 } },
  { id: 'shaftmulti', title: 'Какой выход умножит больше?', name: 'Шахта с тремя выходами', desc: 'Три выхода с разными множителями ×1, ×2, ×3, отбойники внутри и пила по стенам.',
    def: { ...BASE, exits: 3, exitMode: 'mixed', obst: 'bumpers', spike: 'saw', stagger: true, width: 860, depth: 90, teeth: 6, ballR: 18, start: 3, shape: 'star', maxObj: 200, exitW: 100, palette: 'candy', bounce: .75 } },
]);
})(globalThis.Z);
