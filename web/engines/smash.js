/* Mode: smash a field of balls (Разбивашка).
   A hex-packed field of coloured cells inside the arena; heavy wrecker ball(s) bounce with gravity and destroy them.
   Variations: field shape, colour pattern, pop effect (sparks / fall / pile / vanish), wrecker grows or splits,
   colour race (each wrecker breaks only its own colour), chain reactions.
   Endgame: a wrecker that has not broken anything for a while is gently pulled to the nearest target; if it still
   cannot reach it, it zaps the nearest target cell. A hard safety finale guarantees the field is cleared. */
(function (Z) {
'use strict';
const { W, H, CX, CY, TAU, ARENA, rnd, rr, clamp, pal, palOpts, PAL, kick, wallIn, pointHit, collideAll,
  burst, drawParts, trail, drawBall, R_, S_, C_, TRAIL } = Z;

const SHAPES = [['circle', 'Круг'], ['hex', 'Шестиугольник'], ['square', 'Квадрат'], ['heart', 'Сердце'], ['ring', 'Бублик (кольцо)']];
const PATTERNS = [['spiral', 'Спираль'], ['stripes', 'Полосы'], ['waves', 'Волны'], ['rings', 'Кольца'], ['sectors', 'Сектора'],
  ['radial', 'Градиент от центра'], ['angle', 'Радуга по кругу'], ['diag', 'Диагональ'], ['checker', 'Шахматка'], ['random', 'Случайно']];
const RACE_PAT = ['spiral', 'stripes', 'waves', 'rings', 'sectors', 'diag'];
const FX = [['shatter', 'Разлетаются искрами'], ['fall', 'Падают вниз'], ['pile', 'Падают в кучу'], ['vanish', 'Лопаются']];
const TEAM = ['hsl(355,92%,60%)', 'hsl(205,95%,58%)', 'hsl(50,100%,55%)', 'hsl(130,78%,50%)', 'hsl(285,85%,66%)', 'hsl(25,100%,57%)'];
const TEAM_NAME = ['красный', 'синий', 'жёлтый', 'зелёный', 'фиолетовый', 'оранжевый'];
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
    const s = Math.hypot(b.vx, b.vy) || 600, a = Math.atan2(b.vy, b.vx), nx = -Math.sin(a), ny = Math.cos(a);
    const o = { ...b, tr: [], x: b.x + nx * b.r * .6, y: b.y + ny * b.r * .6, vx: Math.cos(a + .45) * s, vy: Math.sin(a + .45) * s, st: 0, tgt: null, tgtT: -9, zt: -9 };
    b.x -= nx * b.r * .6; b.y -= ny * b.r * .6; b.vx = Math.cos(a - .45) * s; b.vy = Math.sin(a - .45) * s;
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

/* ---------- engine ---------- */
const E = {
  params: [
    R_('cell', 'Размер шариков поля', 7, 30, 1), S_('shape', 'Форма поля', SHAPES), S_('pattern', 'Раскраска поля', PATTERNS),
    R_('bands', 'Полос / колец / цветов', 2, 16, 1), S_('palette', 'Палитра', palOpts),
    R_('wreckers', 'Разрушителей', 1, 6, 1), R_('wR', 'Размер разрушителя', 10, 80, 1),
    S_('mode', 'Разрушитель', [['bounce', 'Отскакивает от шариков'], ['through', 'Пробивает насквозь']]),
    S_('evolve', 'С каждым ударом', [['none', 'Не меняется'], ['grow', 'Растёт'], ['split', 'Делится на части']]),
    C_('race', 'Цветная гонка: каждый бьёт только свой цвет'),
    R_('chain', 'Цепная реакция (соседи того же цвета)', 0, .6, .05), S_('popfx', 'Разбитые шарики', FX),
    R_('grav', 'Гравитация', 0, 3000, 10), R_('kick', 'Минимальная скорость отскока', 0, 2500, 10),
    R_('power', 'Пробивная сила (насколько глубоко врезается)', 0, 300, 10), TRAIL,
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
    S.chq = []; S.er = []; S.deb = []; S.van = []; S.zaps = []; S.viol = 0; S.forced = 0; S.split = 0; S.fin = -1;
    S.pileH = new Float32Array(Math.ceil((PX1 - PX0) / (2 * c))); S.pile = []; S.pileNew = [];
    for (let i = 0; i < nw; i++) {
      const slot = spawns[i % spawns.length], team = race ? i : -1, col = race ? TEAM[i] : '#ffffff';
      let vx, vy;
      if (race || p.shape === 'ring') { const a = rnd() * TAU, s = 750; vx = Math.cos(a) * s; vy = Math.sin(a) * s; }
      else { vx = rr(-260, 260); vy = p.grav > 200 ? rr(0, 150) : rr(550, 800); }
      const rel = race ? .6 : .35 + Math.floor(i / spawns.length) * .45 + (i % spawns.length) * .12;
      S.balls.push({ x: slot.x, y: slot.y, r, c: col, tc: col, vx, vy, tr: [], team, on: false, rel, slot: i % spawns.length, st: 0, tgt: null, tgtT: -9, zt: -9, win: 0, pow: +p.power || 0 });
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
      // endgame: pull toward the nearest target when nothing has been broken for a while, then zap it
      // last few cells: home in right away so the ending never drags
      const few = live && (S.race ? S.tl[b.team] <= Math.max(6, S.tt[b.team] * .05) : S.left <= Math.max(12, S.total * .05));
      if (few && b.st < 3.2) b.st = 3.2;
      if (live && b.st > 1.2) {
        if (!b.tgt || !b.tgt.alive || S.t - b.tgtT > .2) { b.tgt = nearest(S, b); b.tgtT = S.t; }
        const q = b.tgt;
        if (q) {
          const dx = q.x - b.x, dy = q.y - b.y, d = Math.hypot(dx, dy) || 1, a = (g + 900) * Math.min(1, (b.st - 1.2) / 2);
          b.vx += dx / d * a * h; b.vy += dy / d * a * h;
          if (b.st > 5 && S.t - b.zt > .12) {
            b.zt = S.t; S.zaps.push({ x1: b.x, y1: b.y, x2: q.x, y2: q.y, t: S.t, c: b.tc });
            const st = b.st; pop(S, p, q, b); b.st = st; b.tgt = null;
          }
        }
      }
      b.vy += g * h; b.x += b.vx * h; b.y += b.vy * h; let hit = false, smashed = false, bq = null;
      near(S, b.x, b.y, b.r + c, q => {
        if (S.race && q.g !== b.team) { if (pointHit(b, q.x, q.y, c, 1)) { hit = true; b.pow = pw; } return; }
        pop(S, p, q, b); hit = smashed = true; if (!bq) bq = q;
      });
      // heavy wrecker ploughs through `power` px of cells, then rebounds off the next one (through mode: never rebounds)
      if (smashed && !through) {
        b.pow -= Math.hypot(b.vx, b.vy) * h;
        if (b.pow <= 0) { pointHit(b, bq.x, bq.y, c, 1); b.pow = pw; }
      }
      if (wallIn(b, CX, CY, ARENA, 1)) { hit = true; b.pow = pw; S.sfx(0, .06); }
      if (hit) kick(b, p.kick);
      const s = Math.hypot(b.vx, b.vy); if (s > MAXV) { b.vx *= MAXV / s; b.vy *= MAXV / s; }
      if (live) b.st += h;
    }
    if (S.balls.length > 1) {
      const A = S.balls.filter(b => b.on); if (A.length > 1) { collideAll(A, 1); for (const b of A) wallIn(b, CX, CY, ARENA, 1); }
    }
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
    if (S.zaps.length && S.t - S.zaps[0].t > .25) S.zaps = S.zaps.filter(z => S.t - z.t <= .25);
    if (S.pileNew.length > 4000) S.pileNew.length = 0, S.L && (S.L.full = true);
  },
  done: S => S.left <= 0,
  count(S) {
    if (S.left > 0) return `Осталось: ${S.left}`;
    return S.race && S.rank.length ? `Победил ${TEAM_NAME[S.rank[0]]}!` : 'Поле расчищено!';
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
    if (S.zaps.length) {
      c.lineCap = 'round';
      for (const z of S.zaps) { c.globalAlpha = clamp(1 - (S.t - z.t) / .25, 0, 1); c.strokeStyle = z.c; c.lineWidth = 4; c.beginPath(); c.moveTo(z.x1, z.y1); c.lineTo(z.x2, z.y2); c.stroke(); }
      c.globalAlpha = 1;
    }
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
    // Build several candidates and keep one whose quick headless run lasts a watchable 12–45 s.
    let best = null, bd = Infinity;
    for (let k = 0; k < 6; k++) {
      const p = candidate(card, rng), S = Z.makeSim(card.id, p, 1 + Math.floor(rng() * 1e6), true);
      while (S.left > 0 && S.t < 50) Z.advance(S, 1 / 30);
      const t = S.t, d = t < 12 ? 12 - t : t > 45 ? t - 45 : 0;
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
    mode: rng() < .75 ? 'bounce' : 'through', evolve: rng() < .5 ? 'none' : rng() < .5 ? 'grow' : 'split', race: false,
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
function teamBar(c, S) {
  const n = S.tl.length, sp = Math.min(200, 960 / n), y = 1540;
  c.textAlign = 'left'; c.textBaseline = 'middle'; c.font = '700 36px Manrope, system-ui, sans-serif';
  for (let k = 0; k < n; k++) {
    const x = CX + (k - (n - 1) / 2) * sp - 34, pl = S.rank.indexOf(k);
    c.fillStyle = TEAM[k]; c.beginPath(); c.arc(x, y, 18, 0, TAU); c.fill();
    if (pl >= 0) { crown(c, x + 46, y + 12, 18, pl + 1); c.fillStyle = '#fff'; c.fillText(`${pl + 1}`, x + 72, y); }
    else { c.fillStyle = 'rgba(255,255,255,.9)'; c.fillText(String(S.tl[k]), x + 28, y); }
  }
}

Z.register('smash', E, [
  { id: 'smash', title: 'Разобьёт всё поле?', name: 'Разбивашка', desc: 'Тяжёлый шар крушит поле из сотен цветных шариков.',
    def: { cell: 15, shape: 'circle', pattern: 'stripes', bands: 7, palette: 'rainbow', wreckers: 1, wR: 32, mode: 'bounce', evolve: 'none', race: false, chain: 0, popfx: 'shatter', grav: 1100, kick: 1300, power: 90, trail: '10' } },
  { id: 'smashspiral', title: 'Спиральное поле', name: 'Спиральное поле', desc: 'Радужная спираль в бублике: шар делится при ударах, осколки падают вниз.',
    lock: { pattern: 'spiral' },
    def: { cell: 10, shape: 'ring', pattern: 'spiral', bands: 8, palette: 'rainbow', wreckers: 1, wR: 30, mode: 'bounce', evolve: 'split', race: false, chain: 0, popfx: 'fall', grav: 900, kick: 1300, power: 40, trail: '10' } },
  { id: 'smashrace', title: 'Какой цвет победит?', name: 'Цветная гонка', desc: 'Каждый шар бьёт только свой цвет. Кто первым расчистит свою часть?',
    lock: { race: true },
    def: { cell: 12, shape: 'circle', pattern: 'sectors', bands: 4, palette: 'rainbow', wreckers: 4, wR: 26, mode: 'bounce', evolve: 'none', race: true, chain: 0, popfx: 'shatter', grav: 700, kick: 1200, power: 60, trail: '10' } },
  { id: 'smashheart', title: 'Разобьёт сердце?', name: 'Сердце', desc: 'Поле-сердце из колец: шар растёт с каждым ударом, осколки копятся внизу.',
    lock: { shape: 'heart', evolve: 'grow' },
    def: { cell: 10, shape: 'heart', pattern: 'rings', bands: 6, palette: 'candy', wreckers: 1, wR: 22, mode: 'bounce', evolve: 'grow', race: false, chain: 0, popfx: 'pile', grav: 1100, kick: 1300, power: 90, trail: '10' } },
  { id: 'smashchain', title: 'Цепная реакция', name: 'Цепная реакция', desc: 'Соседи того же цвета лопаются цепочкой — целые пятна исчезают разом.',
    lock: { chain: true },
    def: { cell: 9, shape: 'hex', pattern: 'waves', bands: 7, palette: 'rainbow', wreckers: 1, wR: 30, mode: 'bounce', evolve: 'none', race: false, chain: .42, popfx: 'vanish', grav: 1000, kick: 1300, power: 90, trail: '10' } },
]);
})(globalThis.Z);
