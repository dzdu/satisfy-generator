/* Mode: grow (Рост).
   Balls bounce inside a container and keep GROWING. Overlaps are resolved with mass-weighted
   position-based relaxation (several passes over a per-step pair list); a ball that is squeezed
   stops growing, so the pack fills the space without explosions. When the fill target is reached
   (or growth stalls) the pack is "jammed": a tense moment of wobbling, then the container collapses
   (implode-and-burst / glass shatter / bubble pop / splits open and everything falls) and all balls
   fly off screen. One run = one grow -> jam -> collapse story; then the container re-forms (loop).
   No text is drawn on the canvas; the fill indicator is a progress stroke along the outline. */
(function (Z) {
'use strict';
const { W, H, CX, CY, TAU, rnd, rr, clamp, pal, palOpts, kick, burst, drawParts, trail, R_, S_, C_, TRAIL } = Z;

/* ---------- container shapes: exact signed distance (px, negative inside), local coords ---------- */
const SQ_A = 420, SQ_RC = 46, HEX_R = 425, HEART_S = 760, HEART_C = .56;
function sdHeart(x, y) { // IQ heart: y up, tip at origin, top ~1.104
  x = Math.abs(x);
  if (y + x > 1) return Math.hypot(x - .25, y - .75) - Math.SQRT2 / 4;
  const m = .5 * Math.max(x + y, 0), a = x * x + (y - 1) * (y - 1), b = (x - m) * (x - m) + (y - m) * (y - m);
  return Math.sqrt(Math.min(a, b)) * Math.sign(x - y);
}
const SDF = {
  circle: (u, v) => Math.hypot(u, v) - Z.ARENA,
  square: (u, v) => {
    const qx = Math.abs(u) - SQ_A + SQ_RC, qy = Math.abs(v) - SQ_A + SQ_RC;
    return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - SQ_RC;
  },
  hex: (u, v) => { // pointy top/bottom (flat sides left/right), inradius HEX_R
    let px = Math.abs(v), py = Math.abs(u); const kx = -.866025404, ky = .5, kz = .577350269;
    const d = 2 * Math.min(kx * px + ky * py, 0); px -= d * kx; py -= d * ky;
    px -= clamp(px, -kz * HEX_R, kz * HEX_R); py -= HEX_R;
    return Math.hypot(px, py) * Math.sign(py);
  },
  heart: (u, v) => sdHeart(u / HEART_S, HEART_C - v / HEART_S) * HEART_S,
};
const boxCache = {};
function makeBox(shape) {
  if (!SDF[shape]) shape = 'circle';
  if (boxCache[shape]) return boxCache[shape];
  const f = SDF[shape], N = 720, pts = new Float32Array(N * 2);
  let maxR = 0;
  for (let i = 0; i < N; i++) { // boundary by bisection along rays from the centre (all shapes are star-shaped)
    const a = -Math.PI / 2 + i * TAU / N, ux = Math.cos(a), uy = Math.sin(a);
    let lo = 0, hi = 700;
    for (let k = 0; k < 34; k++) { const m = (lo + hi) / 2; if (f(ux * m, uy * m) < 0) lo = m; else hi = m; }
    pts[i * 2] = ux * lo; pts[i * 2 + 1] = uy * lo; maxR = Math.max(maxR, lo);
  }
  let area = 0, per = 0;
  for (let i = 0; i < N; i++) {
    const j = (i + 1) % N, x1 = pts[i * 2], y1 = pts[i * 2 + 1], x2 = pts[j * 2], y2 = pts[j * 2 + 1];
    area += x1 * y2 - x2 * y1; per += Math.hypot(x2 - x1, y2 - y1);
  }
  return (boxCache[shape] = { shape, f, pts, N, area: Math.abs(area) / 2, per, maxR });
}
// signed distance + outward unit normal (numeric gradient), screen coords
function wallN(box, x, y) {
  const u = x - CX, v = y - CY, d = box.f(u, v), e = .5;
  let nx = box.f(u + e, v) - box.f(u - e, v), ny = box.f(u, v + e) - box.f(u, v - e);
  const l = Math.hypot(nx, ny);
  if (l > 1e-6) { nx /= l; ny /= l; } else { const q = Math.hypot(u, v) || 1; nx = u / q; ny = v / q; }
  return [d, nx, ny];
}

/* ---------- growth curves: target fill (relative to the fill target) at u = t / T ---------- */
const beats = p => Math.max(4, Math.round(p.time * .75));
function curve(p, u) {
  if (u >= 1) return p.curve === 'accel' ? 1 + 2 * (u - 1) : u;
  if (p.curve === 'accel') return u * u;
  if (p.curve === 'pulse') {
    const nb = beats(p), w = u * nb, j = Math.floor(w), f = w - j;
    return (j + (f < .32 ? 1 - (1 - f / .32) ** 3 : 1)) / nb;
  }
  return u;
}

/* ---------- pair relaxation ---------- */
const GX0 = -300, GY0 = -300, GW = W + 600, GH = H + 600;
function buildPairs(S, B, margin) {
  let mr = 4; for (const b of B) if (b.r > mr) mr = b.r;
  const cs = Math.max(12, 2 * mr + margin + 1), gw = Math.ceil(GW / cs), gh = Math.ceil(GH / cs), nc = gw * gh, n = B.length;
  if (!S.head || S.head.length < nc) S.head = new Int32Array(nc);
  if (!S.next || S.next.length < n) { S.next = new Int32Array(n * 2 + 64); S.cxs = new Int32Array(n * 2 + 64); S.cys = new Int32Array(n * 2 + 64); }
  const head = S.head, next = S.next, cxs = S.cxs, cys = S.cys; head.fill(-1, 0, nc);
  for (let i = 0; i < n; i++) {
    const b = B[i], gx = clamp(Math.floor((b.x - GX0) / cs), 0, gw - 1), gy = clamp(Math.floor((b.y - GY0) / cs), 0, gh - 1);
    cxs[i] = gx; cys[i] = gy; const c = gy * gw + gx; next[i] = head[c]; head[c] = i;
  }
  let np = 0, pr = S.pr && S.pr.length >= n * 8 ? S.pr : (S.pr = new Int32Array(n * 24 + 256));
  for (let i = 0; i < n; i++) {
    const b = B[i], gx = cxs[i], gy = cys[i];
    for (let oy = -1; oy <= 1; oy++) {
      const yy = gy + oy; if (yy < 0 || yy >= gh) continue;
      for (let ox = -1; ox <= 1; ox++) {
        const xx = gx + ox; if (xx < 0 || xx >= gw) continue;
        for (let j = head[yy * gw + xx]; j >= 0; j = next[j]) {
          if (j <= i) continue; const o = B[j], m = b.r + o.r + margin, dx = o.x - b.x, dy = o.y - b.y;
          if (dx * dx + dy * dy >= m * m) continue;
          if (np * 2 + 2 > pr.length) { const q = new Int32Array(pr.length * 2); q.set(pr); pr = S.pr = q; }
          pr[np * 2] = i; pr[np * 2 + 1] = j; np++;
        }
      }
    }
  }
  return np;
}
/* `iters` passes: pair overlaps (mass-weighted position correction; restitution impulse on pass 0) + walls.
   Records b.ov = max penetration / r seen in the final pass (the "pressure" that gates growth). */
function relax(S, B, iters, e, box, ew) {
  const np = buildPairs(S, B, 3), pr = S.pr;
  for (const b of B) { b.w = 1 / b.r; b.ov = 0; } // inverse mass ~ 1/r: big balls dominate, but corrections still converge
  S.ovMax = 0;
  for (let it = 0; it < iters; it++) {
    const last = it === iters - 1, rel = it === 0 ? 1 : .9;
    for (let k = 0; k < np; k++) {
      const b = B[pr[k * 2]], o = B[pr[k * 2 + 1]], dx = o.x - b.x, dy = o.y - b.y, mm = b.r + o.r, d2 = dx * dx + dy * dy;
      if (d2 >= mm * mm) continue;
      let d = Math.sqrt(d2), nx, ny;
      if (d < 1e-6) { const a = rnd() * TAU; nx = Math.cos(a); ny = Math.sin(a); d = 0; } else { nx = dx / d; ny = dy / d; }
      const pen = mm - d, ws = b.w + o.w, cb = pen * rel * b.w / ws, co = pen * rel * o.w / ws;
      if (last) { const q1 = pen / b.r, q2 = pen / o.r; if (q1 > b.ov) b.ov = q1; if (q2 > o.ov) o.ov = q2; }
      b.x -= nx * cb; b.y -= ny * cb; o.x += nx * co; o.y += ny * co;
      if (it === 0) {
        const vn = (o.vx - b.vx) * nx + (o.vy - b.vy) * ny;
        if (vn < 0) { const j = -(1 + e) * vn / ws; b.vx -= j * b.w * nx; b.vy -= j * b.w * ny; o.vx += j * o.w * nx; o.vy += j * o.w * ny; }
      }
    }
    if (box) for (const b of B) {
      if (box.f(b.x - CX, b.y - CY) + b.r <= 0) continue;
      const [d, nx, ny] = wallN(box, b.x, b.y), pen = d + b.r;
      if (last && pen / b.r > b.ov) b.ov = pen / b.r;
      b.x -= nx * pen; b.y -= ny * pen;
      if (it === 0) { const vn = b.vx * nx + b.vy * ny; if (vn > 0) { b.vx -= (1 + ew) * vn * nx; b.vy -= (1 + ew) * vn * ny; } }
    }
  }
  for (const b of B) if (b.ov > S.ovMax) S.ovMax = b.ov;
}
// hard wall projection after relaxation: guarantees every ball is inside the container
function clampIn(box, B) {
  for (const b of B) {
    if (box.f(b.x - CX, b.y - CY) + b.r <= 0) continue;
    for (let k = 0; k < 3; k++) { const [d, nx, ny] = wallN(box, b.x, b.y); if (d + b.r <= 0) break; b.x -= nx * (d + b.r + .05); b.y -= ny * (d + b.r + .05); }
  }
}

/* ---------- helpers ---------- */
const OVG = .03; // growth stops for a ball squeezed by more than this fraction of its radius
function fillOf(S) { let a = 0; for (const b of S.balls) a += Math.PI * b.r * b.r; return a / S.box.area; }
function spawnBall(S, p, tries) {
  const box = S.box, g = S.gw[S.made % S.gw.length], r = Math.max(4, g * S.rho * .2);
  for (let k = 0; k < tries; k++) {
    const x = CX + rr(-box.maxR, box.maxR), y = CY + rr(-box.maxR, box.maxR);
    if (box.f(x - CX, y - CY) > -(r + 3)) continue;
    let ok = true; for (const o of S.balls) { const m = o.r + r + 2; if ((o.x - x) ** 2 + (o.y - y) ** 2 < m * m) { ok = false; break; } }
    if (!ok) continue;
    const a = rnd() * TAU, sp = p.speed * rr(.7, 1.1);
    const b = { x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, r, g, ct: S.gc[S.made % S.gc.length], ub: S.u, ph: rnd() * TAU, tr: [], ov: 0, w: 1 };
    S.balls.push(b); S.made++; return b;
  }
  return null;
}
function colOf(S, p, b) {
  const t = p.color === 'size' ? clamp(b.r / (S.rho * S.gmax), 0, 1) : b.ct, k = Math.round(t * 47);
  return S.cc[k] || (S.cc[k] = pal(p.palette, k / 47));
}
function startCollapse(S) {
  S.phase = 'col'; S.pt = 0; S.sfx(0, .9);
  for (const b of S.balls) b.r0 = b.r;
}
function release(S, p) { // end of the collapse animation: send everything flying
  const st = p.collapse, box = S.box; S.phase = 'out'; S.pt = 0; S.flash = 1; S.sfx(15, .7);
  if (st !== 'fall') S.rings.push({ x: CX, y: CY, t: 0, c: '#ffffff', sp: 2600 }, { x: CX, y: CY, t: -.08, c: pal(p.palette, .5), sp: 1900 });
  if (st === 'implode') {
    burst(S, CX, CY, 120, '#ffffff', 2200, 12, 1.1); burst(S, CX, CY, 80, pal(p.palette, .3), 1600, 14, 1.2);
    for (const b of S.balls) {
      const dx = b.x - CX, dy = b.y - CY, a = (Math.hypot(dx, dy) < 1e-3 ? rnd() * TAU : Math.atan2(dy, dx)) + rr(-.25, .25), s = rr(1500, 2700);
      b.vx = Math.cos(a) * s; b.vy = Math.sin(a) * s; b.rT = b.r0 * rr(.55, .85);
    }
  } else if (st === 'shatter') {
    S.shards = []; const n = 22, N = box.N; let i0 = 0;
    while (i0 < N) {
      const i1 = Math.min(N, i0 + Math.max(8, Math.round(N / n * rr(.6, 1.4))));
      const pts = []; let mx = 0, my = 0;
      for (let i = i0; i <= i1; i++) { const q = i % N; pts.push(box.pts[q * 2], box.pts[q * 2 + 1]); mx += box.pts[q * 2]; my += box.pts[q * 2 + 1]; }
      const m = pts.length / 2; mx /= m; my /= m;
      for (let k = 0; k < pts.length; k += 2) { pts[k] -= mx; pts[k + 1] -= my; }
      const d = Math.hypot(mx, my) || 1, sp = rr(500, 1300);
      S.shards.push({ x: CX + mx, y: CY + my, vx: mx / d * sp + rr(-150, 150), vy: my / d * sp - rr(200, 600), a: 0, va: rr(-9, 9), pts, l: 1 });
      i0 = i1;
    }
    for (let i = 0; i < box.N; i += 12) burst(S, CX + box.pts[i * 2], CY + box.pts[i * 2 + 1], 2, '#e8f6ff', 900, 9, 1.2);
    for (const b of S.balls) {
      const dx = b.x - CX, dy = b.y - CY, d = Math.hypot(dx, dy) || 1, s = rr(150, 400) + 750 * d / box.maxR;
      b.vx = dx / d * s + rr(-150, 150); b.vy = dy / d * s - rr(500, 1000);
    }
  } else if (st === 'pop') {
    for (let i = 0; i < box.N; i += 8) {
      const x = box.pts[i * 2], y = box.pts[i * 2 + 1], d = Math.hypot(x, y) || 1;
      for (let k = 0; k < 2; k++) S.parts.push({ x: CX + x, y: CY + y, vx: x / d * rr(300, 1100) + rr(-100, 100), vy: y / d * rr(300, 1100) - 200, c: k ? '#ffffff' : pal(p.palette, i / box.N), s: rr(6, 13), l: rr(.5, .9), m: .9 });
    }
    for (const b of S.balls) {
      const dx = b.x - CX, dy = b.y - CY, d = Math.hypot(dx, dy) || 1, k = rr(1.5, 2.1);
      b.vx = dx * k + dx / d * 260; b.vy = dy * k + dy / d * 260; b.rT = b.r * rr(.8, 1);
    }
  } else { // fall: the container splits in two halves that swing away; gravity pours the pack down
    S.flash = .55;
    for (const b of S.balls) { b.vx = (b.x - CX) * rr(.2, .5) + rr(-60, 60); b.vy = rr(-60, 20); }
  }
}

/* ---------- engine ---------- */
const E = {
  params: [
    S_('shape', 'Форма', [['circle', 'Круг'], ['square', 'Квадрат'], ['hex', 'Шестиугольник'], ['heart', 'Сердце']]),
    R_('n', 'Шаров', 6, 300, 1),
    S_('spawn', 'Появление', [['all', 'Все сразу'], ['stream', 'По одному']]),
    S_('sizes', 'Размеры', [['equal', 'Одинаковые'], ['random', 'Разные'], ['group', 'По цвету']]),
    S_('curve', 'Рост', [['linear', 'Равномерный'], ['accel', 'С ускорением'], ['pulse', 'Пульсами']]),
    R_('time', 'Время заполнения, с', 6, 40, 1),
    R_('fill', 'Плотность заполнения', .6, .88, .01),
    R_('speed', 'Скорость шаров', 0, 600, 10),
    R_('jamT', 'Напряжение перед взрывом, с', .5, 4, .1),
    S_('collapse', 'Финал', [['implode', 'Схлопывание и взрыв'], ['shatter', 'Стекло вдребезги'], ['pop', 'Лопается пузырь'], ['fall', 'Раскрывается, всё падает']]),
    S_('palette', 'Палитра', palOpts),
    S_('color', 'Цвет шаров', [['rand', 'Случайный'], ['size', 'По размеру']]),
    C_('ring', 'Индикатор заполнения по контуру'),
    TRAIL,
  ],
  init(S, p) {
    const box = S.box = makeBox(p.shape);
    S.phase = 'grow'; S.pt = 0; S.u = 0; S.k = 1; S.flash = 0; S.pulse = 0; S.rings = []; S.shards = []; S.cc = [];
    S.phiT = p.fill; S.phi = 0; S.hist = []; S.note = -1; S.beat = -1; S.tick = 0; S.made = 0; S.spT = 0; S.split = 0;
    const n = Math.round(p.n);
    // growth weights and colours
    S.gw = []; S.gc = [];
    if (p.sizes === 'group') {
      const ng = n < 12 ? 2 : n < 40 ? 3 : 4, ws = [1.5, 1.05, .78, .58].slice(0, ng);
      for (let i = ws.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [ws[i], ws[j]] = [ws[j], ws[i]]; }
      for (let i = 0; i < n; i++) { const k = Math.floor(rnd() * ng); S.gw.push(ws[k]); S.gc.push(ng > 1 ? k / (ng - 1) : 0); }
    } else for (let i = 0; i < n; i++) { S.gw.push(p.sizes === 'random' ? rr(.55, 1.5) : 1); S.gc.push(rnd()); }
    let g2 = 0; for (const g of S.gw) g2 += g * g;
    S.gmax = Math.max(...S.gw);
    S.rho = Math.sqrt(S.phiT * box.area / (Math.PI * g2)); // all balls at g*rho => exactly the fill target
    S.balls = []; S.nT = n;
    const n0 = p.spawn === 'stream' ? Math.max(2, Math.round(n * .12)) : n;
    for (let i = 0; i < n0; i++) if (!spawnBall(S, p, 400)) break;
    if (p.spawn !== 'stream') S.nT = S.made;
  },
  step(S, p, h) {
    const box = S.box, B = S.balls, ph = S.phase;
    S.pt += h; S.flash = Math.max(0, S.flash - h * 2.2); S.pulse = Math.max(0, S.pulse - h * 4);
    for (const q of S.rings) q.t += h; if (S.rings.length) S.rings = S.rings.filter(q => q.t < 1.1);
    if (ph === 'grow' || ph === 'jam') {
      const T = p.time; S.u += h / T;
      const prog = clamp(S.phi / S.phiT, 0, 1), cap = (p.curve === 'pulse' ? 7 : 3.2) * S.rho / T;
      // spawning (stream mode): new balls appear in free spots during the first 60% of the fill time
      if (p.spawn === 'stream' && ph === 'grow' && S.made < S.nT && S.u < .6) {
        S.spT -= h;
        if (S.spT <= 0) { S.spT = .55 * T / S.nT; const b = spawnBall(S, p, 40); if (b) { burst(S, b.x, b.y, 6, colOf(S, p, b), 260, 7, .35); S.sfx(3 + S.made % 5, .05); } }
      }
      // velocities: lively when sparse, calm when packed, still during the jam
      const vs = ph === 'jam' ? 0 : p.speed * Math.max(.05, (1 - prog) ** 1.5) * clamp(1 - ((S.ovMax || 0) - .04) / .04, 0, 1);
      for (const b of B) {
        const s = Math.hypot(b.vx, b.vy), sMax = Math.min(1.6 * Math.max(vs, 40), .35 * b.r / h);
        if (b.ov > .025) { b.vx *= .9; b.vy *= .9; } // squeezed: stop pushing
        else if (s < vs) kick(b, Math.min(vs, sMax));
        else if (s > vs) { const f = Math.min(sMax / s, Math.max(vs / s, 1 - h * (ph === 'jam' ? 6 : 3))); b.vx *= f; b.vy *= f; }
        b.x += b.vx * h; b.y += b.vy * h;
      }
      // growth (never shrinks); squeezed balls stop growing
      const c = curve(p, S.u), gG = clamp(1 - (S.ovMax - .02) / .02, 0, 1) * (ph === 'jam' ? .35 : 1);
      if (gG > 0) for (const b of B) {
        const tgt = b.g * S.rho * Math.sqrt(Math.max(.04, c - (p.spawn === 'stream' ? curve(p, b.ub) * .85 : 0)));
        const free = clamp(1 - b.ov / OVG, 0, 1);
        if (tgt > b.r && free > 0) b.r += Math.min(tgt - b.r, cap * h) * free * gG;
      }
      relax(S, B, prog < .5 ? 4 : prog < .8 ? 6 : S.ovMax > .05 ? 12 : 8, 1 - .7 * clamp((prog - .6) / .4, 0, 1), box, 1);
      clampIn(box, B);
      for (const b of B) { // speed cap after collisions: light balls must not tunnel or get rammed into neighbours
        const s = Math.hypot(b.vx, b.vy), m = Math.min(1.6 * Math.max(vs, 40), .25 * b.r / h);
        if (s > m) { b.vx *= m / s; b.vy *= m / s; }
      }
      S.phi = fillOf(S);
      // sound: a rising note per 1/16 of the fill; beats in pulse mode
      const nt = Math.min(15, Math.floor(clamp(S.phi / S.phiT, 0, 1) * 16));
      if (nt > S.note) { S.note = nt; S.sfx(nt, .13); }
      if (p.curve === 'pulse' && S.u < 1) { const bt = Math.floor(S.u * beats(p)); if (bt > S.beat) { S.beat = bt; S.sfx(2 + bt % 3, .1); S.pulse = 1; } }
      if (ph === 'grow') {
        const win = Math.round((p.curve === 'pulse' ? 1.2 + 1.5 * p.time / beats(p) : 1.2) / h);
        S.hist.push(S.phi); if (S.hist.length > win) S.hist.shift();
        const stall = S.hist.length >= win && S.phi - S.hist[0] < .0025 && S.u > .6;
        if (S.phi >= S.phiT || stall || S.u > 2.6) { S.phase = 'jam'; S.pt = 0; S.tick = 0; }
      } else {
        // heartbeat ticks accelerating toward the collapse
        const q = S.pt / p.jamT; S.tick -= h;
        if (S.tick <= 0) { S.tick = .42 - .32 * q; S.sfx(12 + Math.floor(q * 3.99), .16); S.pulse = 1; }
        if (S.pt >= p.jamT) startCollapse(S);
      }
      return;
    }
    if (ph === 'col') {
      const st = p.collapse;
      if (st === 'implode') {
        const D = .55, u0 = clamp((S.pt - h) / D, 0, 1), u1 = clamp(S.pt / D, 0, 1), k0 = 1 - .86 * u0 ** 2.4, k1 = 1 - .86 * u1 ** 2.4, f = k1 / k0;
        S.k = k1;
        for (const b of B) { b.x = CX + (b.x - CX) * f; b.y = CY + (b.y - CY) * f; b.r *= f; }
        if (S.pt >= D) release(S, p);
      } else if (S.pt >= (st === 'shatter' ? .18 : st === 'pop' ? .12 : .22)) release(S, p);
      return;
    }
    if (ph === 'out') {
      const st = p.collapse, g = st === 'shatter' ? 2100 : st === 'fall' ? 2600 : 0;
      for (const b of B) {
        b.vy += g * h; b.x += b.vx * h; b.y += b.vy * h;
        if (b.rT) b.r += (b.rT - b.r) * Math.min(1, h * 10);
      }
      if (st === 'fall') { S.split += h * (300 + 2400 * S.pt); relax(S, B, 2, .2, null, 0); }
      for (const s of S.shards) { s.vy += 1700 * h; s.x += s.vx * h; s.y += s.vy * h; s.a += s.va * h; s.l -= h * .7; }
      if (S.shards.length) S.shards = S.shards.filter(s => s.l > 0 && s.y < H + 200);
      S.balls = B.filter(b => b.x > -b.r - 60 && b.x < W + b.r + 60 && b.y < H + b.r + 60 && (g > 0 || b.y > -b.r - 60));
      if (!S.balls.length || S.pt > 6) { S.balls = []; S.phase = 'reform'; S.pt = 0; S.k = 0; }
      return;
    }
    if (ph === 'reform') {
      const u = clamp(S.pt / 1.1, 0, 1); S.k = 1 + Math.sin(u * Math.PI * 2.5) * Math.exp(-u * 4) * .35 - Math.exp(-u * 9);
      if (u >= 1) { S.phase = 'end'; S.k = 1; S.sfx(5, .08); }
    }
  },
  done(S) { return S.phase === 'end'; },
  count(S) {
    if (S.phase === 'grow' || S.phase === 'jam') return Math.round(clamp(S.phi / S.phiT, 0, 1) * 100) + '%';
    return S.phase === 'end' || S.phase === 'reform' ? '' : '100%';
  },
  draw(c, S, p) {
    const box = S.box, ph = S.phase, t = S.t, jam = ph === 'jam' ? clamp(S.pt / p.jamT, 0, 1) : 0;
    const prog = ph === 'grow' ? clamp(S.phi / S.phiT, 0, 1) : 1;
    // container
    const showBox = !(ph === 'out' && p.collapse !== 'fall') && S.k > .01;
    let tx = 0, ty = 0;
    if (jam > 0) { const a = 1.5 + 7 * jam * jam; tx = Math.sin(t * 61) * a; ty = Math.cos(t * 47) * a; }
    if (showBox) {
      const wob = p.collapse === 'pop' ? (ph === 'jam' ? 5 + 22 * jam : ph === 'col' ? 34 : 2 + 4 * prog) : 0;
      const path = () => {
        c.beginPath();
        for (let i = 0; i < box.N; i++) {
          let x = box.pts[i * 2], y = box.pts[i * 2 + 1];
          if (wob) { const a = i / box.N * TAU, m = 1 + wob / box.maxR * (Math.sin(a * 5 + t * 7) * .6 + Math.sin(a * 3 - t * 5) * .4); x *= m; y *= m; }
          if (i) c.lineTo(x, y); else c.moveTo(x, y);
        }
        c.closePath();
      };
      const halves = p.collapse === 'fall' && (ph === 'out' || ph === 'col') ? [[-1, -W, CX], [1, CX, 2 * W]] : [[0]];
      for (const hv of halves) {
        c.save();
        if (hv[0]) {
          c.beginPath(); c.rect(hv[1], -H, hv[2] - hv[1], 3 * H); c.clip();
          const px = CX + hv[0] * box.maxR * .78, py = CY - box.maxR * .72; // doors hinged at the top corners swing open
          c.translate(px + hv[0] * S.split * .15, py); c.rotate(-hv[0] * Math.min(1.9, S.split / 700)); c.translate(-px, -py);
        }
        c.translate(CX + tx, CY + ty); c.scale(S.k, S.k);
        path();
        c.fillStyle = `rgba(255,255,255,${.035 + .05 * jam})`; c.fill();
        c.lineJoin = 'round';
        const hot = jam > 0 ? .5 + .5 * S.pulse : S.pulse * .4;
        c.strokeStyle = '#ffffff'; c.globalAlpha = .1 + .12 * hot; c.lineWidth = 26; c.stroke();
        c.globalAlpha = .55 + .4 * hot; c.lineWidth = 5 + 3 * hot; c.stroke(); c.globalAlpha = 1;
        if (p.ring && (ph === 'grow' || ph === 'jam')) {
          const L = box.per * (wob ? 1.03 : 1);
          c.setLineDash([L * prog + .01, L * 3]); c.lineDashOffset = 0; c.lineCap = 'round';
          c.strokeStyle = pal(p.palette, .15 + .7 * prog); c.lineWidth = 10 + 4 * hot; c.stroke(); c.setLineDash([]);
        }
        c.restore();
      }
      if (ph === 'col' && p.collapse === 'shatter') { // cracks spreading from the centre
        c.strokeStyle = '#ffffff'; c.lineWidth = 3; c.globalAlpha = .9; c.beginPath();
        const n = 9, u = clamp(S.pt / .18, 0, 1);
        for (let i = 0; i < n; i++) {
          const a = i * TAU / n + .3, R = box.maxR * u;
          c.moveTo(CX, CY); c.lineTo(CX + Math.cos(a + .15) * R * .5, CY + Math.sin(a + .15) * R * .5); c.lineTo(CX + Math.cos(a) * R, CY + Math.sin(a) * R);
        }
        c.stroke(); c.globalAlpha = 1;
      }
      if (ph === 'col' && p.collapse === 'fall') { c.globalAlpha = 1 - S.pt / .22; c.fillStyle = '#fff'; c.fillRect(CX - 3, CY - box.maxR - 40, 6, box.maxR * 2 + 80); c.globalAlpha = 1; }
    }
    // glass shards
    if (S.shards.length) {
      c.strokeStyle = '#e8f6ff'; c.lineJoin = 'round'; c.lineCap = 'round'; c.lineWidth = 7;
      for (const s of S.shards) {
        c.save(); c.translate(s.x, s.y); c.rotate(s.a); c.globalAlpha = clamp(s.l, 0, 1);
        c.beginPath(); for (let k = 0; k < s.pts.length; k += 2) { if (k) c.lineTo(s.pts[k], s.pts[k + 1]); else c.moveTo(s.pts[k], s.pts[k + 1]); }
        c.stroke(); c.restore();
      }
      c.globalAlpha = 1;
    }
    // balls
    const B = S.balls;
    if (ph === 'out' && +p.trail) for (const b of B) { b.tc = colOf(S, p, b); trail(c, b); }
    const wob = jam > 0 ? .015 + .055 * jam * jam : 0, squeeze = ph === 'col' && p.collapse !== 'implode' ? .04 : 0;
    for (const b of B) {
      let r = b.r; if (wob) r *= 1 + wob * Math.sin(t * 38 + b.ph * 3); if (squeeze) r *= 1 + squeeze;
      r = Math.max(1, r - 1.2);
      c.fillStyle = colOf(S, p, b); c.beginPath(); c.arc(b.x, b.y, r, 0, TAU); c.fill();
    }
    c.fillStyle = 'rgba(255,255,255,.42)'; c.beginPath();
    for (const b of B) { const r = b.r * .3; if (r < 1.2) continue; const x = b.x - b.r * .32, y = b.y - b.r * .32; c.moveTo(x + r, y); c.arc(x, y, r, 0, TAU); }
    c.fill();
    if (jam > 0) { // pressure sheen on the pack, pulsing with the heartbeat
      c.globalAlpha = .2 * jam * S.pulse; c.fillStyle = '#fff'; c.beginPath();
      for (const b of B) { c.moveTo(b.x + b.r, b.y); c.arc(b.x, b.y, b.r, 0, TAU); }
      c.fill(); c.globalAlpha = 1;
    }
    drawParts(c, S);
    for (const q of S.rings) {
      if (q.t < 0) continue; const k = q.t / 1.1;
      c.globalAlpha = (1 - k) * .85; c.strokeStyle = q.c; c.lineWidth = 30 * (1 - k) + 2;
      c.beginPath(); c.arc(q.x, q.y, 30 + q.t * q.sp, 0, TAU); c.stroke();
    }
    c.globalAlpha = 1;
    if (S.flash > 0) { c.globalAlpha = S.flash * .28; c.fillStyle = '#fff'; c.fillRect(0, 0, W, H); c.globalAlpha = 1; }
  },
};
E.sdf = (S, x, y) => S.box.f(x - CX, y - CY);

/* ---------- randomize: complete, varied, watchable params for a card ---------- */
E.randomize = (card, rng) => {
  const R = (a, b, s = 1) => Math.round((a + (b - a) * rng()) / s) * s, pick = a => a[Math.floor(rng() * a.length)];
  const p = { ...card.def };
  p.shape = card.id === 'growheart' ? 'heart' : pick(['circle', 'circle', 'square', 'hex', 'heart']);
  p.spawn = card.id === 'growheart' ? 'stream' : pick(['all', 'all', 'stream']);
  p.n = pick([R(12, 40), R(40, 110), R(60, 160), R(120, 260)]);
  p.sizes = card.id === 'growpulse' ? 'group' : pick(['equal', 'random', 'random', 'group']);
  p.curve = card.id === 'growpulse' ? 'pulse' : pick(['linear', 'linear', 'accel', 'pulse']);
  p.time = R(10, 22); p.fill = R(p.sizes === 'equal' ? .72 : .76, p.sizes === 'equal' ? .8 : .84, .01);
  p.speed = R(120, 420, 10); p.jamT = R(1.2, 2.6, .1);
  p.collapse = card.id === 'growglass' ? 'shatter' : card.id === 'growpulse' ? 'fall' : pick(['implode', 'implode', 'shatter', 'pop', 'fall']);
  p.palette = pick(['rainbow', 'rainbow', 'candy', 'sunset', 'ice', 'lime']);
  p.color = p.sizes === 'group' ? 'rand' : pick(['rand', 'size']);
  p.ring = rng() < .75; p.trail = pick(['0', '10', '10', '36']);
  return p;
};

const base = { shape: 'circle', n: 70, spawn: 'all', sizes: 'random', curve: 'linear', time: 16, fill: .8, speed: 300, jamT: 1.8,
  collapse: 'implode', palette: 'rainbow', color: 'rand', ring: true, trail: '10' };
Z.register('grow', E, [
  { id: 'grow', title: 'Шары растут, пока не взорвутся', name: 'Рост: взрыв', desc: 'Шары растут, пока не займут весь круг. Пространство схлопывается в точку — и всё разлетается.',
    def: { ...base } },
  { id: 'growheart', title: 'Сердце наполняется до краёв', name: 'Рост: сердце', desc: 'Шарики появляются по одному и растут внутри сердца, цвет меняется с размером. Когда места не остаётся — сердце лопается, как пузырь.',
    def: { ...base, shape: 'heart', spawn: 'stream', n: 110, sizes: 'random', color: 'size', palette: 'candy', collapse: 'pop', time: 18, fill: .8 } },
  { id: 'growglass', title: 'Стекло не выдержит', name: 'Рост: стекло', desc: 'Шестиугольная колба, рост с ускорением. На пике давления стекло разлетается вдребезги.',
    def: { ...base, shape: 'hex', n: 140, curve: 'accel', palette: 'ice', collapse: 'shatter', time: 15, fill: .8, jamT: 2.2 } },
  { id: 'growpulse', title: 'Растут в такт', name: 'Рост: пульс', desc: 'Квадрат, цвет — это размер. Шары растут толчками, как сердцебиение, а в конце коробка раскрывается и всё высыпается.',
    def: { ...base, shape: 'square', n: 60, sizes: 'group', curve: 'pulse', palette: 'sunset', collapse: 'fall', time: 16, fill: .82, speed: 240 } },
]);
})(globalThis.Z);
