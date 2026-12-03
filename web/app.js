{
'use strict';
/* ===== Basics ===== */
const W = 1080, H = 1920, CX = 540, CY = 1010, TAU = Math.PI * 2, D = Math.PI / 180;
function mulberry(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
let rnd = Math.random;
const rr = (a, b) => a + (b - a) * rnd();
const wrap = a => { a = (a + Math.PI) % TAU; if (a < 0) a += TAU; return a - Math.PI; };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

const PAL = {
  sunset: ['Закат', t => `hsl(${8 + t * 42},100%,${54 + t * 6}%)`],
  rainbow: ['Радуга', t => `hsl(${t * 320},95%,60%)`],
  lime: ['Лайм', t => `hsl(${72 + t * 80},95%,55%)`],
  ice: ['Лёд', t => `hsl(${180 + t * 80},90%,62%)`],
  candy: ['Конфета', t => `hsl(${290 + t * 75},90%,64%)`],
  mono: ['Белый', t => `hsl(40,25%,${94 - t * 32}%)`],
};
const palOpts = Object.entries(PAL).map(([k, v]) => [k, v[0]]);
const pal = (k, t) => (PAL[k] || PAL.rainbow)[1](clamp(t, 0, 1));

/* ===== Physics helpers ===== */
function reflect(b, nx, ny, e) { const vn = b.vx * nx + b.vy * ny; if (vn < 0) { b.vx -= (1 + e) * vn * nx; b.vy -= (1 + e) * vn * ny; return true; } return false; }
function kick(b, min) {
  if (!(min > 0)) return; const s = Math.hypot(b.vx, b.vy);
  if (s >= min) return; if (s < 1e-3) { const a = rnd() * TAU; b.vx = Math.cos(a) * min; b.vy = Math.sin(a) * min; } else { b.vx *= min / s; b.vy *= min / s; }
}
function wallIn(b, cx, cy, R, e) {
  const dx = b.x - cx, dy = b.y - cy, d = Math.hypot(dx, dy) || 1e-6;
  if (d + b.r <= R) return false;
  const ux = dx / d, uy = dy / d; b.x = cx + ux * (R - b.r); b.y = cy + uy * (R - b.r);
  return reflect(b, -ux, -uy, e);
}
function pointHit(b, px, py, rad, e) {
  const dx = b.x - px, dy = b.y - py, d = Math.hypot(dx, dy), m = b.r + rad;
  if (d >= m || d < 1e-6) return false;
  const nx = dx / d, ny = dy / d; b.x = px + nx * m; b.y = py + ny * m; return reflect(b, nx, ny, e);
}
function segHit(b, x1, y1, x2, y2, e) {
  const ex = x2 - x1, ey = y2 - y1, l2 = ex * ex + ey * ey;
  const t = clamp(((b.x - x1) * ex + (b.y - y1) * ey) / l2, 0, 1);
  return pointHit(b, x1 + ex * t, y1 + ey * t, 0, e);
}
/* Arc (ring with gaps). gaps: [{c,h}] in ring-local angles. */
function arcHit(b, cx, cy, R, th, rot, gaps, e) {
  const dx = b.x - cx, dy = b.y - cy, d = Math.hypot(dx, dy) || 1e-6, ht = th / 2;
  if (Math.abs(d - R) > ht + b.r) return false;
  const a = Math.atan2(dy, dx) - rot;
  for (const g of gaps) if (Math.abs(wrap(a - g.c)) < g.h) {
    let hit = false;
    for (const s of [-1, 1]) { const ea = g.c + s * g.h + rot; if (pointHit(b, cx + Math.cos(ea) * R, cy + Math.sin(ea) * R, ht, e)) hit = true; }
    return hit;
  }
  const inside = d < R, ux = dx / d, uy = dy / d, td = inside ? R - ht - b.r : R + ht + b.r;
  b.x = cx + ux * td; b.y = cy + uy * td;
  return reflect(b, inside ? -ux : ux, inside ? -uy : uy, e);
}
function collideAll(B, e) {
  let mr = 4; for (const b of B) if (b.r > mr) mr = b.r;
  const cs = mr * 2 + 1, m = new Map(), key = (x, y) => (x + 512) * 4096 + (y + 512);
  for (let i = 0; i < B.length; i++) { const b = B[i], k = key(Math.floor(b.x / cs), Math.floor(b.y / cs)); let a = m.get(k); if (!a) m.set(k, a = []); a.push(i); }
  for (let i = 0; i < B.length; i++) {
    const b = B[i], gx = Math.floor(b.x / cs), gy = Math.floor(b.y / cs);
    for (let ox = -1; ox <= 1; ox++) for (let oy = -1; oy <= 1; oy++) {
      const a = m.get(key(gx + ox, gy + oy)); if (!a) continue;
      for (const j of a) {
        if (j <= i) continue; const o = B[j], dx = o.x - b.x, dy = o.y - b.y, d = Math.hypot(dx, dy), mm = b.r + o.r;
        if (d >= mm || d < 1e-6) continue;
        const nx = dx / d, ny = dy / d, ov = (mm - d) / 2;
        b.x -= nx * ov; b.y -= ny * ov; o.x += nx * ov; o.y += ny * ov;
        const vn = (o.vx - b.vx) * nx + (o.vy - b.vy) * ny;
        if (vn < 0) { const j2 = -(1 + e) * vn / 2; b.vx -= j2 * nx; b.vy -= j2 * ny; o.vx += j2 * nx; o.vy += j2 * ny; }
      }
    }
  }
}
function ball(x, y, r, c, sp) { const a = rnd() * TAU; return { x, y, r, c, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, tr: [] }; }

/* ===== Particles & drawing helpers ===== */
function burst(S, x, y, n, col, sp, size, life) {
  if (S.parts.length > 5000) return;
  for (let i = 0; i < n; i++) { const a = rnd() * TAU, s = rr(.15, 1) * sp; S.parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, c: col, s: size * rr(.5, 1), l: life * rr(.6, 1), m: life }); }
}
function stepParts(S, dt) {
  for (const p of S.parts) { p.vy += 1500 * dt; p.vx *= 1 - dt * .6; p.x += p.vx * dt; p.y += p.vy * dt; p.l -= dt; }
  if (S.parts.length) S.parts = S.parts.filter(p => p.l > 0 && p.y < H + 50);
}
function drawParts(c, S) {
  for (const p of S.parts) { c.globalAlpha = clamp(p.l / p.m, 0, 1); c.fillStyle = p.c; c.fillRect(p.x - p.s / 2, p.y - p.s / 2, p.s, p.s); }
  c.globalAlpha = 1;
}
function trail(c, b) {
  const t = b.tr; if (t.length < 2) return; c.lineCap = 'round'; c.strokeStyle = b.tc || b.c;
  for (let i = 1; i < t.length; i++) { const k = i / t.length; c.globalAlpha = k * .55; c.lineWidth = b.r * 2 * k; c.beginPath(); c.moveTo(t[i - 1][0], t[i - 1][1]); c.lineTo(t[i][0], t[i][1]); c.stroke(); }
  c.globalAlpha = 1;
}
function drawBall(c, b, glow) {
  if (glow) { c.globalAlpha = .25; c.fillStyle = b.c; c.beginPath(); c.arc(b.x, b.y, b.r * 2, 0, TAU); c.fill(); c.globalAlpha = 1; }
  c.fillStyle = b.c; c.beginPath(); c.arc(b.x, b.y, b.r, 0, TAU); c.fill();
  c.fillStyle = 'rgba(255,255,255,.5)'; c.beginPath(); c.arc(b.x - b.r * .32, b.y - b.r * .32, b.r * .34, 0, TAU); c.fill();
}
function strokeArc(c, cx, cy, R, from, to, w, col, glow) {
  c.strokeStyle = col;
  if (glow) { c.globalAlpha = .22; c.lineWidth = w * 3.2; c.beginPath(); c.arc(cx, cy, R, from, to); c.stroke(); c.globalAlpha = 1; }
  c.lineWidth = w; c.beginPath(); c.arc(cx, cy, R, from, to); c.stroke();
}
function shape(c, b) {
  const k = b.shape; c.save(); c.translate(b.x, b.y); c.rotate(b.ang || 0); c.fillStyle = b.c; c.beginPath();
  if (k === 'tri') { for (let i = 0; i < 3; i++) { const a = i * TAU / 3 - Math.PI / 2; c.lineTo(Math.cos(a) * b.r * 1.2, Math.sin(a) * b.r * 1.2); } }
  else if (k === 'square') c.rect(-b.r * .85, -b.r * .85, b.r * 1.7, b.r * 1.7);
  else if (k === 'star') { for (let i = 0; i < 10; i++) { const a = i * TAU / 10 - Math.PI / 2, q = i % 2 ? b.r * .5 : b.r * 1.25; c.lineTo(Math.cos(a) * q, Math.sin(a) * q); } }
  else c.arc(0, 0, b.r, 0, TAU);
  c.closePath(); c.fill(); c.restore();
}

/* ===== Common params ===== */
const R_ = (k, l, min, max, s) => ({ k, l, t: 'r', min, max, s });
const S_ = (k, l, o) => ({ k, l, t: 's', o });
const C_ = (k, l) => ({ k, l, t: 'c' });
const TRAIL = S_('trail', 'След шарика', [['0', 'Нет'], ['10', 'Короткий'], ['36', 'Длинный']]);

/* ===== Engines ===== */
const ENG = {};

/* --- Rings: escape / neon / cascade --- */
ENG.rings = {
  params: [
    R_('rings', 'Колец', 1, 40, 1), R_('outerR', 'Внешний радиус', 250, 520, 5), R_('innerR', 'Внутренний радиус', 40, 260, 5),
    R_('th', 'Толщина кольца', 2, 40, 1), R_('gap', 'Размер прохода, °', 8, 120, 1), R_('gaps', 'Проходов в кольце', 1, 4, 1),
    R_('shift', 'Сдвиг проходов (спираль), °', 0, 60, 1), R_('spin', 'Скорость вращения', 0, 4, .05), C_('alt', 'Соседние кольца крутятся навстречу'),
    R_('ballR', 'Размер шарика', 5, 60, 1), R_('balls', 'Шариков в начале', 1, 8, 1), R_('grav', 'Гравитация', 0, 3000, 10),
    R_('kick', 'Минимальная скорость отскока', 0, 2000, 10),
    S_('action', 'Когда шарик проходит кольцо', [['shatter', 'Кольцо осыпается'], ['split', 'Шарик делится'], ['none', 'Ничего']]),
    R_('maxBalls', 'Максимум шариков', 10, 800, 10), S_('palette', 'Палитра', palOpts), C_('glow', 'Неоновое свечение'), TRAIL,
  ],
  init(S, p) {
    const n = p.rings, ir0 = Math.max(p.innerR, p.th + 30), or = Math.max(p.outerR, ir0 + 10 * n), sp = n > 1 ? (or - ir0) / (n - 1) : 0;
    let br = Math.min(p.ballR, ir0 - p.th / 2 - 3); if (n > 1) br = Math.min(br, (sp - p.th) / 2 - 2); br = Math.max(4, br);
    S.br = br; S.or = or; S.rings = [];
    for (let i = 0; i < n; i++) {
      const gaps = []; for (let j = 0; j < p.gaps; j++) gaps.push({ c: i * p.shift * D + j * TAU / p.gaps - Math.PI / 2, h: p.gap * D / 2 });
      S.rings.push({ R: ir0 + sp * i, rot: 0, w: p.spin * (p.alt && i % 2 ? -1 : 1) * (1 + i * .015), gaps, alive: true, c: pal(p.palette, n > 1 ? i / (n - 1) : .5) });
    }
    const split = p.action === 'split';
    for (let k = 0; k < p.balls; k++) {
      const b = ball(CX + rr(-4, 4), CY + rr(-4, 4), br, split ? pal(p.palette, rnd()) : '#fbf7ee', 500);
      b.tc = pal(p.palette, .5); b.level = 0; b.best = 0; S.balls.push(b);
    }
  },
  step(S, p, h) {
    const n = S.rings.length, ht = p.th / 2, add = [];
    for (const r of S.rings) r.rot += r.w * h;
    for (const b of S.balls) {
      if (b.out) continue;
      if (p.action === 'shatter') while (b.level < n && !S.rings[b.level].alive) b.level++;
      b.vy += p.grav * h; b.x += b.vx * h; b.y += b.vy * h;
      const L = b.level, d = Math.hypot(b.x - CX, b.y - CY); let hit = false;
      if (L < n) {
        const r = S.rings[L];
        if (arcHit(b, CX, CY, r.R, p.th, r.rot, r.gaps, 1)) { hit = true; S.sfx(n - L); }
        if (d > r.R + ht + b.r * .6) {
          b.level++;
          if (p.action === 'shatter') { if (r.alive) { r.alive = false; this.shatter(S, p, r); S.sfx(n - L + 4, .3); } }
          else if (b.level > b.best) {
            b.best = b.level;
            if (p.action === 'split' && S.balls.length + add.length < p.maxBalls) {
              const c = ball(b.x, b.y, b.r, pal(p.palette, rnd()), Math.hypot(b.vx, b.vy)); c.tc = c.c; c.level = b.level; c.best = b.best; add.push(c);
            }
            S.sfx(n - L + 2, .2);
          }
        }
      }
      if (p.action !== 'shatter' && b.level > 0) {
        const q = S.rings[b.level - 1];
        if (arcHit(b, CX, CY, q.R, p.th, q.rot, q.gaps, 1)) { hit = true; S.sfx(n - b.level); }
        if (Math.hypot(b.x - CX, b.y - CY) < q.R - ht - b.r * .6) b.level--;
      }
      if (b.level >= n) {
        if (p.action === 'shatter') { if (b.y > H + 80 || b.y < -400 || b.x < -100 || b.x > W + 100) b.out = true; }
        else if (wallIn(b, CX, CY, S.or + p.th + b.r * 2 + 24, 1)) { hit = true; S.sfx(0, .08); }
      }
      if (hit) kick(b, p.kick);
    }
    if (add.length) S.balls.push(...add);
  },
  shatter(S, p, r) {
    const per = clamp(Math.round(r.R / 22), 10, 40);
    for (let i = 0; i < per; i++) {
      const a = i / per * TAU, la = a - r.rot;
      if (r.gaps.some(g => Math.abs(wrap(la - g.c)) < g.h)) continue;
      const x = CX + Math.cos(a) * r.R, y = CY + Math.sin(a) * r.R;
      for (let k = 0; k < 3; k++) { const s = rr(80, 420); S.parts.push({ x: x + rr(-6, 6), y: y + rr(-6, 6), vx: Math.cos(a) * s + rr(-120, 120), vy: Math.sin(a) * s + rr(-200, 60), c: r.c, s: Math.max(4, p.th * rr(.5, 1)), l: rr(.9, 1.8), m: 1.8 }); }
    }
  },
  done(S, p) {
    if (p.action === 'shatter') return S.balls.every(b => b.out);
    if (p.action === 'split') return S.balls.length >= p.maxBalls || S.balls.every(b => b.level >= S.rings.length);
    return S.balls.every(b => b.level >= S.rings.length);
  },
  count(S, p) {
    if (p.action === 'split') return `Шариков: ${S.balls.length}`;
    if (p.action === 'shatter') return `Колец: ${S.rings.filter(r => r.alive).length} / ${S.rings.length}`;
    return '';
  },
  draw(c, S, p) {
    c.lineCap = 'butt';
    if (p.action !== 'shatter') { c.strokeStyle = 'rgba(255,255,255,.14)'; c.lineWidth = 3; c.beginPath(); c.arc(CX, CY, S.or + p.th + S.br * 2 + 24, 0, TAU); c.stroke(); }
    for (const r of S.rings) {
      if (!r.alive) continue; const k = r.gaps.length, step = TAU / k;
      for (const g of r.gaps) strokeArc(c, CX, CY, r.R, g.c + g.h + r.rot, g.c + step - g.h + r.rot, p.th, r.c, p.glow);
    }
    drawParts(c, S);
    for (const b of S.balls) { if (b.out) continue; trail(c, b); drawBall(c, b, p.glow); }
  },
};

/* --- Traps: two rotating C-arcs that multiply balls --- */
const ARENA = 470;
ENG.traps = {
  params: [
    R_('trapR', 'Радиус ловушки', 60, 220, 2), R_('offset', 'Расстояние между ловушками', 0, 260, 2), R_('th', 'Толщина', 3, 30, 1),
    R_('gap', 'Вход в ловушку, °', 30, 200, 1), R_('spin', 'Скорость вращения', 0, 5, .05), R_('ballR', 'Размер шарика', 5, 40, 1),
    R_('grav', 'Гравитация', 0, 3000, 10), R_('kick', 'Минимальная скорость отскока', 0, 2000, 10), R_('maxBalls', 'Максимум шариков', 10, 800, 10),
    C_('collide', 'Шарики сталкиваются'), S_('palette', 'Палитра', palOpts), C_('glow', 'Неоновое свечение'), TRAIL,
  ],
  init(S, p) {
    S.traps = [{ x: CX - p.offset, y: CY, rot: 0, w: p.spin }, { x: CX + p.offset, y: CY, rot: Math.PI, w: -p.spin }];
    S.gaps = [{ c: 0, h: p.gap * D / 2 }];
    const b = ball(CX + rr(-30, 30), CY - ARENA + p.ballR + 40, p.ballR, pal(p.palette, rnd()), 300); b.in = [false, false]; S.balls.push(b);
  },
  step(S, p, h) {
    for (const t of S.traps) t.rot += t.w * h;
    const add = [], ht = p.th / 2;
    for (const b of S.balls) {
      b.vy += p.grav * h; b.x += b.vx * h; b.y += b.vy * h; let hit = false;
      if (wallIn(b, CX, CY, ARENA, 1)) { hit = true; S.sfx(0, .06); }
      S.traps.forEach((t, k) => {
        if (arcHit(b, t.x, t.y, p.trapR, p.th, t.rot, S.gaps, 1)) { hit = true; S.sfx(3 + k * 2, .08); }
        const d = Math.hypot(b.x - t.x, b.y - t.y);
        if (!b.in[k] && d < p.trapR - ht - b.r * .3) {
          b.in[k] = true;
          if (S.balls.length + add.length < p.maxBalls) {
            const c = ball(b.x, b.y, b.r, pal(p.palette, rnd()), Math.max(400, Math.hypot(b.vx, b.vy))); c.in = b.in.slice(); add.push(c);
            S.sfx(7 + (S.balls.length % 7), .18);
          }
        } else if (b.in[k] && d > p.trapR + ht) b.in[k] = false;
      });
      if (hit) kick(b, p.kick);
    }
    if (add.length) S.balls.push(...add);
    if (p.collide) collideAll(S.balls, .95);
  },
  done: (S, p) => S.balls.length >= p.maxBalls,
  count: S => `Шариков: ${S.balls.length}`,
  draw(c, S, p) {
    c.strokeStyle = 'rgba(255,255,255,.75)'; c.lineWidth = 4; c.beginPath(); c.arc(CX, CY, ARENA, 0, TAU); c.stroke();
    c.lineCap = 'round';
    S.traps.forEach((t, k) => strokeArc(c, t.x, t.y, p.trapR, t.rot + S.gaps[0].h, t.rot + TAU - S.gaps[0].h, p.th, pal(p.palette, k ? .85 : .15), p.glow));
    drawParts(c, S);
    for (const b of S.balls) { trail(c, b); drawBall(c, b, p.glow); }
  },
};

/* --- Shaft with spikes --- */
ENG.shaft = {
  params: [
    R_('teeth', 'Шипов на стене', 2, 14, 1), R_('depth', 'Глубина шипов', 20, 220, 2), R_('width', 'Ширина шахты', 320, 900, 5),
    R_('exitW', 'Ширина выхода', 40, 300, 2), R_('ballR', 'Размер фигур', 8, 50, 1), R_('grav', 'Гравитация', 200, 3500, 10),
    R_('bounce', 'Упругость', .2, 1.1, .01), R_('spawn', 'Новых фигур за выход', 1, 4, 1), R_('maxObj', 'Всего фигур', 5, 400, 5),
    S_('shape', 'Фигуры', [['circle', 'Круги'], ['tri', 'Треугольники'], ['square', 'Квадраты'], ['star', 'Звёздочки'], ['mix', 'Вперемешку']]),
    C_('collide', 'Фигуры сталкиваются'), S_('palette', 'Палитра', palOpts),
  ],
  init(S, p) {
    const top = 420, bot = 1400, ey = 1630, L = CX - p.width / 2, R = CX + p.width / 2, seg = (bot - top) / p.teeth, dep = Math.min(p.depth, p.width / 2 - p.ballR * 2 - 10);
    const lw = [[L, top]], rw = [[R, top]];
    for (let i = 0; i < p.teeth; i++) { lw.push([L + dep, top + (i + .5) * seg], [L, top + (i + 1) * seg]); rw.push([R - dep, top + (i + .5) * seg], [R, top + (i + 1) * seg]); }
    const ex = Math.max(p.exitW, p.ballR * 2.4) / 2;
    lw.push([CX - ex, ey]); rw.push([CX + ex, ey]);
    S.segs = [[L, top, R, top]];
    for (const w of [lw, rw]) for (let i = 1; i < w.length; i++) S.segs.push([w[i - 1][0], w[i - 1][1], w[i][0], w[i][1]]);
    S.geo = { top, L, R, ey, ex, lw, rw }; S.total = 0; S.out = 0;
    this.spawn(S, p, 1);
  },
  spawn(S, p, n) {
    const g = S.geo, shapes = ['circle', 'tri', 'square', 'star'];
    for (let i = 0; i < n && S.total < p.maxObj; i++) {
      const b = ball(rr(g.L + p.ballR + 60, g.R - p.ballR - 60), g.top + p.ballR + 30, p.ballR, pal(p.palette, rnd()), 200);
      b.shape = p.shape === 'mix' ? shapes[(rnd() * 4) | 0] : p.shape; b.ang = 0; b.av = rr(-3, 3); S.balls.push(b); S.total++;
    }
  },
  step(S, p, h) {
    let born = 0;
    for (const b of S.balls) {
      b.vy += p.grav * h; b.x += b.vx * h; b.y += b.vy * h; b.ang += b.av * h;
      for (const s of S.segs) {
        const v = Math.hypot(b.vx, b.vy);
        if (segHit(b, s[0], s[1], s[2], s[3], p.bounce)) { b.av = clamp(b.vx / b.r, -12, 12); if (v > 350) S.sfx(Math.floor((b.y - 300) / 120), clamp(v / 9000, .03, .16)); }
      }
      if (b.y > S.geo.ey + b.r * 2) { b.dead = true; S.out++; born += p.spawn; S.sfx(10 + (S.out % 5), .25); burst(S, b.x, S.geo.ey, 14, '#4dff7a', 500, 9, .8); }
    }
    if (born) { S.balls = S.balls.filter(b => !b.dead); this.spawn(S, p, born); }
    if (p.collide) collideAll(S.balls, p.bounce * .9);
  },
  done: S => S.balls.length === 0,
  count: (S, p) => `Вылетело: ${S.out} · Осталось: ${p.maxObj - S.out}`,
  draw(c, S, p) {
    const g = S.geo; c.strokeStyle = '#f4e9b8'; c.lineWidth = 6; c.lineJoin = 'round'; c.lineCap = 'round';
    for (const w of [g.lw, g.rw]) { c.beginPath(); w.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y)); c.stroke(); }
    c.beginPath(); c.moveTo(g.L, g.top); c.lineTo(g.R, g.top); c.stroke();
    c.strokeStyle = '#4dff7a'; c.lineWidth = 16; c.beginPath(); c.moveTo(CX - g.ex + 8, g.ey + 10); c.lineTo(CX + g.ex - 8, g.ey + 10); c.stroke();
    drawParts(c, S);
    for (const b of S.balls) shape(c, b);
  },
};

/* --- Smash: wrecking ball through a hex field of balls --- */
ENG.smash = {
  params: [
    R_('cell', 'Размер шариков поля', 7, 30, 1), R_('wreckers', 'Разрушителей', 1, 6, 1), R_('wR', 'Размер разрушителя', 10, 80, 1),
    R_('grav', 'Гравитация', 0, 3000, 10), R_('kick', 'Минимальная скорость отскока', 0, 2500, 10),
    S_('mode', 'Разрушитель', [['bounce', 'Отскакивает от шариков'], ['through', 'Пробивает насквозь']]),
    S_('pattern', 'Раскраска поля', [['stripes', 'Полосы'], ['rings', 'Кольца'], ['angle', 'По кругу'], ['diag', 'Диагональ'], ['random', 'Случайно']]),
    R_('stripes', 'Полос / колец', 2, 16, 1), S_('palette', 'Палитра', palOpts), TRAIL,
  ],
  init(S, p) {
    const c = p.cell, dy = Math.sqrt(3) * c, lim = ARENA - c - 6, n = p.stripes; S.cells = []; S.hash = new Map(); S.hs = c * 4;
    for (let j = 0, y = -lim; y <= lim; j++, y += dy) for (let x = -lim + (j % 2) * c; x <= lim; x += 2 * c) {
      const d = Math.hypot(x, y); if (d > lim) continue; let t;
      switch (p.pattern) {
        case 'rings': t = Math.floor(d / (lim + 1) * n) / Math.max(1, n - 1); break;
        case 'angle': t = (Math.atan2(y, x) + Math.PI) / TAU; break;
        case 'diag': t = Math.floor(((x + y) / (2 * lim) + 1) / 2 * n * .999) / Math.max(1, n - 1); break;
        case 'random': t = rnd(); break;
        default: t = Math.floor((y + lim) / (2 * lim) * n * .999) / Math.max(1, n - 1);
      }
      const cell = { x: CX + x, y: CY + y, c: pal(p.palette, t), alive: true }; S.cells.push(cell);
      const k = Math.floor(cell.x / S.hs) * 1000 + Math.floor(cell.y / S.hs); let a = S.hash.get(k); if (!a) S.hash.set(k, a = []); a.push(cell);
    }
    S.left = S.cells.length;
    for (let i = 0; i < p.wreckers; i++) { const b = ball(CX + rr(-60, 60), CY + rr(-60, 60), p.wR, '#ffffff', 900); b.tc = '#ffffff'; S.balls.push(b); }
  },
  step(S, p, h) {
    for (const b of S.balls) {
      b.vy += p.grav * h; b.x += b.vx * h; b.y += b.vy * h; let hit = false;
      if (wallIn(b, CX, CY, ARENA, 1)) { hit = true; S.sfx(0, .08); }
      const gx = Math.floor(b.x / S.hs), gy = Math.floor(b.y / S.hs), m = b.r + p.cell, rng = Math.ceil(m / S.hs);
      let bounced = false;
      for (let ox = -rng; ox <= rng; ox++) for (let oy = -rng; oy <= rng; oy++) {
        const a = S.hash.get((gx + ox) * 1000 + gy + oy); if (!a) continue;
        for (const q of a) {
          if (!q.alive || Math.hypot(q.x - b.x, q.y - b.y) >= m) continue;
          q.alive = false; S.left--; burst(S, q.x, q.y, 4, q.c, 420, p.cell * .9, .9); S.sfx(S.left % 14, .1);
          if (p.mode === 'bounce' && !bounced) { bounced = pointHit(b, q.x, q.y, p.cell, 1); hit = true; }
        }
      }
      if (hit) kick(b, p.kick);
    }
  },
  done: S => S.left <= 0,
  count: S => `Осталось: ${S.left}`,
  draw(c, S, p) {
    c.strokeStyle = 'rgba(255,240,200,.85)'; c.lineWidth = 6; c.beginPath(); c.arc(CX, CY, ARENA, 0, TAU); c.stroke();
    const r = p.cell * .94;
    for (const q of S.cells) { if (!q.alive) continue; c.fillStyle = q.c; c.beginPath(); c.arc(q.x, q.y, r, 0, TAU); c.fill(); }
    drawParts(c, S);
    for (const b of S.balls) { trail(c, b); drawBall(c, b, true); }
  },
};

/* --- Laser battle --- */
ENG.lasers = {
  params: [
    R_('n', 'Бойцов', 2, 6, 1), R_('fR', 'Размер бойца', 14, 60, 1), R_('speed', 'Скорость', 100, 1400, 10),
    R_('beamSpin', 'Вращение лазера', .2, 5, .05), R_('dps', 'Урон в секунду', 5, 150, 1), C_('sweep', 'Шлейф луча'), S_('palette', 'Палитра', palOpts),
  ],
  init(S, p) {
    S.f = [];
    for (let i = 0; i < p.n; i++) {
      let x, y, tries = 0;
      do { const a = rnd() * TAU, d = rr(0, ARENA - p.fR - 20); x = CX + Math.cos(a) * d; y = CY + Math.sin(a) * d; tries++; } while (tries < 50 && S.f.some(o => Math.hypot(o.x - x, o.y - y) < p.fR * 3));
      const b = ball(x, y, p.fR, pal(p.palette, p.n > 1 ? i / p.n : 0), p.speed);
      Object.assign(b, { hp: 100, a: rnd() * TAU, s: rnd() < .5 ? -1 : 1, len: 0, alive: true, hitT: 0 }); S.f.push(b);
    }
    S.balls = S.f;
  },
  step(S, p, h) {
    const al = S.f.filter(f => f.alive);
    for (const f of al) {
      f.x += f.vx * h; f.y += f.vy * h; if (wallIn(f, CX, CY, ARENA, 1)) S.sfx(1, .05);
      const s = Math.hypot(f.vx, f.vy) || 1; f.vx *= p.speed / s; f.vy *= p.speed / s;
      f.a += f.s * p.beamSpin * h; f.hitT = Math.max(0, f.hitT - h);
    }
    collideAll(al, 1);
    for (const f of al) {
      const ux = Math.cos(f.a), uy = Math.sin(f.a), px = f.x - CX, py = f.y - CY, pu = px * ux + py * uy;
      let len = -pu + Math.sqrt(Math.max(0, pu * pu - (px * px + py * py - ARENA * ARENA))), tgt = null;
      for (const g of al) {
        if (g === f) continue; const t = (g.x - f.x) * ux + (g.y - f.y) * uy; if (t <= 0 || t > len) continue;
        const qx = f.x + ux * t - g.x, qy = f.y + uy * t - g.y; if (qx * qx + qy * qy < g.r * g.r) { len = t; tgt = g; }
      }
      f.len = len;
      if (tgt) {
        const before = tgt.hp; tgt.hp -= p.dps * h; tgt.hitT = .08;
        if (Math.floor(before / 20) !== Math.floor(tgt.hp / 20)) S.sfx(2 + Math.floor(tgt.hp / 20), .12);
        if (tgt.hp <= 0 && tgt.alive) { tgt.alive = false; burst(S, tgt.x, tgt.y, 70, tgt.c, 900, 12, 1.6); S.sfx(12, .35); }
      }
    }
  },
  done: S => S.f.filter(f => f.alive).length <= 1,
  count(S) { const al = S.f.filter(f => f.alive); return al.length === 1 ? 'Победитель!' : `В строю: ${al.length}`; },
  draw(c, S, p) {
    c.save(); c.beginPath(); c.arc(CX, CY, ARENA, 0, TAU); c.clip();
    const al = S.f.filter(f => f.alive), L = ARENA * 2.2;
    if (p.sweep) for (const f of al) {
      c.globalAlpha = .16; c.fillStyle = f.c; c.beginPath(); c.moveTo(f.x, f.y);
      for (let k = 0; k <= 8; k++) { const a = f.a - f.s * .45 * k / 8; c.lineTo(f.x + Math.cos(a) * L, f.y + Math.sin(a) * L); }
      c.closePath(); c.fill();
    }
    c.globalAlpha = 1; c.lineCap = 'round';
    for (const f of al) {
      const ex = f.x + Math.cos(f.a) * f.len, ey = f.y + Math.sin(f.a) * f.len;
      c.strokeStyle = f.c; c.globalAlpha = .35; c.lineWidth = 18; c.beginPath(); c.moveTo(f.x, f.y); c.lineTo(ex, ey); c.stroke();
      c.globalAlpha = 1; c.lineWidth = 6; c.stroke(); c.strokeStyle = '#fff'; c.lineWidth = 2; c.stroke();
      c.fillStyle = '#fff'; c.beginPath(); c.arc(ex, ey, 7, 0, TAU); c.fill();
    }
    c.restore();
    c.strokeStyle = 'rgba(255,240,200,.85)'; c.lineWidth = 6; c.beginPath(); c.arc(CX, CY, ARENA, 0, TAU); c.stroke();
    drawParts(c, S);
    for (const f of al) {
      drawBall(c, { x: f.x, y: f.y, r: f.r, c: f.hitT > 0 ? '#ffffff' : f.c }, true);
      c.strokeStyle = '#fff'; c.lineWidth = 5; c.beginPath(); c.arc(f.x, f.y, f.r + 9, -Math.PI / 2, -Math.PI / 2 + TAU * clamp(f.hp / 100, 0, 1)); c.stroke();
    }
  },
};

/* ===== Scenes (cards) ===== */
const CARDS = [
  { id: 'escape', title: 'Сможет ли шарик выбраться?', eng: 'rings', name: 'Побег из колец', desc: 'Шарик пробивает кольца по одному, кольцо осыпается.',
    def: { rings: 12, outerR: 480, innerR: 90, th: 14, gap: 38, gaps: 1, shift: 14, spin: 1, alt: false, ballR: 20, balls: 1, grav: 900, kick: 950, action: 'shatter', maxBalls: 100, palette: 'sunset', glow: false, trail: '10' } },
  { id: 'neon', title: 'Сколько колец он пробьёт?', eng: 'rings', name: 'Неоновые кольца', desc: 'Много тонких колец со сдвигом в спираль, шарик выбирается через просветы.',
    def: { rings: 26, outerR: 500, innerR: 70, th: 6, gap: 26, gaps: 1, shift: 9, spin: .7, alt: true, ballR: 11, balls: 1, grav: 1100, kick: 1000, action: 'shatter', maxBalls: 100, palette: 'lime', glow: true, trail: '36' } },
  { id: 'cascade', title: 'Сколько шариков будет в конце?', eng: 'rings', name: 'Каскад-множитель', desc: 'Каждое пройденное кольцо делит шарик надвое. Сколько их будет к краю?',
    def: { rings: 7, outerR: 430, innerR: 90, th: 10, gap: 46, gaps: 2, shift: 20, spin: 1.2, alt: true, ballR: 10, balls: 1, grav: 700, kick: 800, action: 'split', maxBalls: 400, palette: 'rainbow', glow: true, trail: '0' } },
  { id: 'traps', title: 'Ловушки размножают шарики', eng: 'traps', name: 'Ловушки-размножители', desc: 'Две ловушки на общей оси крутятся навстречу; шарик, залетевший внутрь, размножается.',
    def: { trapR: 120, offset: 135, th: 10, gap: 110, spin: 1.4, ballR: 12, grav: 900, kick: 750, maxBalls: 250, collide: false, palette: 'candy', glow: true, trail: '0' } },
  { id: 'shaft', title: 'Дойдут ли все до выхода?', eng: 'shaft', name: 'Шахта с шипами', desc: 'Фигуры летят между шипами, вылет через выход — две новые сверху.',
    def: { teeth: 6, depth: 90, width: 560, exitW: 110, ballR: 22, grav: 1500, bounce: .85, spawn: 2, maxObj: 120, shape: 'mix', collide: true, palette: 'rainbow' } },
  { id: 'smash', title: 'Разобьёт всё поле?', eng: 'smash', name: 'Разбивашка', desc: 'Тяжёлый шар крушит поле из сотен цветных шариков.',
    def: { cell: 15, wreckers: 1, wR: 32, grav: 1100, kick: 1300, mode: 'bounce', pattern: 'stripes', stripes: 7, palette: 'rainbow', trail: '10' } },
  { id: 'lasers', title: 'Кто останется последним?', eng: 'lasers', name: 'Лазерная битва', desc: 'Шарики с вращающимися лазерами. Остаётся только один.',
    def: { n: 4, fR: 30, speed: 450, beamSpin: 1.3, dps: 35, sweep: true, palette: 'rainbow' } },
];
const GPARAMS = [
  R_('speed', 'Скорость симуляции', .25, 3, .05),
  { k: 'title', l: 'Свой заголовок (пусто — по сцене)', t: 't' },
  C_('counter', 'Счётчик внизу'), C_('sound', 'Звук'), C_('auto', 'Автоперезапуск'),
  S_('bg', 'Фон', [['dark', 'Тёмный'], ['black', 'Чёрный'], ['violet', 'Фиолетовая дымка'], ['teal', 'Морская дымка']]),
];
const GDEF = { speed: 1, title: '', counter: true, sound: true, auto: true, bg: 'dark' };
const cardById = id => CARDS.find(c => c.id === id) || CARDS[0];

/* ===== State ===== */
let st = { cur: 'escape', P: {}, G: { ...GDEF } };
try { const s = JSON.parse(localStorage.getItem('zlp') || 'null'); if (s && s.P) st = { ...st, ...s, G: { ...GDEF, ...s.G } }; } catch (e) { }
const save = () => { try { localStorage.setItem('zlp', JSON.stringify(st)); } catch (e) { } };
const params = id => ({ ...cardById(id).def, ...(st.P[id] || {}) });

/* ===== Audio ===== */
let AC = null, master = null, dest = null, lastT = 0;
const SCALE = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24, 26, 28, 31, 33, 36];
function ensureAudio() {
  if (AC) { if (AC.state === 'suspended') AC.resume(); return; }
  try {
    AC = new (window.AudioContext || window.webkitAudioContext)(); master = AC.createGain(); master.gain.value = .8; master.connect(AC.destination);
    if (AC.createMediaStreamDestination) { dest = AC.createMediaStreamDestination(); master.connect(dest); }
  } catch (e) { AC = null; }
}
function blip(i, vol = .12) {
  if (!AC || !st.G.sound || paused) return; const now = AC.currentTime; if (now - lastT < 1 / 45) return; lastT = now;
  const o = AC.createOscillator(), g = AC.createGain(), n = SCALE[((i | 0) % SCALE.length + SCALE.length) % SCALE.length];
  o.type = 'triangle'; o.frequency.value = 220 * 2 ** (n / 12);
  g.gain.setValueAtTime(0, now); g.gain.linearRampToValueAtTime(vol, now + .004); g.gain.exponentialRampToValueAtTime(.0001, now + .28);
  o.connect(g); g.connect(master); o.start(now); o.stop(now + .3);
}

/* ===== Simulation runner ===== */
const HSTEP = 1 / 240;
function makeSim(id, p, seed, mute) {
  const card = cardById(id), eng = ENG[card.eng];
  const S = { id, eng, p, seed, balls: [], parts: [], t: 0, doneT: 0, acc: 0, sfx: mute ? () => { } : blip };
  const prev = rnd; rnd = mulberry(seed); S.rnd = rnd; eng.init(S, p); rnd = prev; return S;
}
function advance(S, dt) {
  const prev = rnd; rnd = S.rnd;
  S.acc += dt; let n = 0;
  while (S.acc >= HSTEP && n < 40) { S.eng.step(S, S.p, HSTEP); S.acc -= HSTEP; S.t += HSTEP; n++; }
  if (n >= 40) S.acc = 0;
  stepParts(S, dt);
  const tl = +S.p.trail || 0;
  for (const b of S.balls) { if (!tl) { b.tr.length = 0; continue; } b.tr.push([b.x, b.y]); if (b.tr.length > tl) b.tr.shift(); }
  if (S.eng.done(S, S.p) || S.t > 150) S.doneT += dt;
  rnd = prev;
}
const BG = {
  dark: c => { const g = c.createRadialGradient(CX, CY, 100, CX, CY, 1300); g.addColorStop(0, '#1c1824'); g.addColorStop(1, '#09080c'); return g; },
  black: () => '#000',
  violet: c => { const g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#24123d'); g.addColorStop(.55, '#120a20'); g.addColorStop(1, '#07050c'); return g; },
  teal: c => { const g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#0b2c33'); g.addColorStop(.55, '#071a1f'); g.addColorStop(1, '#03090b'); return g; },
};
function wrapText(c, text, maxW) {
  const words = text.split(/\s+/), lines = []; let line = '';
  for (const w of words) { const t = line ? line + ' ' + w : w; if (c.measureText(t).width > maxW && line) { lines.push(line); line = w; } else line = t; }
  if (line) lines.push(line); return lines.slice(0, 3);
}
function render(c, S, G, overlay) {
  c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = (BG[G.bg] || BG.dark)(c); c.fillRect(0, 0, W, H);
  S.eng.draw(c, S, S.p);
  if (!overlay) return;
  c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = '#fff';
  const title = G.title || cardById(S.id).title;
  if (title) {
    c.font = '800 66px Unbounded, system-ui, sans-serif';
    wrapText(c, title, 940).forEach((l, i) => c.fillText(l, CX, 230 + i * 84));
  }
  if (G.counter) { const t = S.eng.count(S, S.p); if (t) { c.font = '700 58px Manrope, system-ui, sans-serif'; c.fillStyle = 'rgba(255,255,255,.92)'; c.fillText(t, CX, 1765); } }
}

/* ===== UI ===== */
const $ = id => document.getElementById(id);
const cv = $('cv'), ctx = cv.getContext('2d');
let S = null, seed = (Math.random() * 1e9) | 0, paused = false;
const esc = s => String(s).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

function buildCards() {
  $('cards').innerHTML = CARDS.map(c => `<button class="card" data-id="${c.id}" aria-pressed="false"><canvas width="200" height="200"></canvas><b>${esc(c.name)}</b><span>${esc(c.desc)}</span></button>`).join('');
  $('cards').querySelectorAll('.card').forEach(el => {
    el.onclick = () => select(el.dataset.id);
    const card = cardById(el.dataset.id), sim = makeSim(card.id, { ...card.def }, 12345, true);
    for (let i = 0; i < 90; i++) advance(sim, 1 / 60);
    const tc = el.querySelector('canvas').getContext('2d'), k = 200 / 1080;
    tc.fillStyle = '#0e0c12'; tc.fillRect(0, 0, 200, 200);
    tc.setTransform(k, 0, 0, k, 0, -(CY - 540) * k); sim.eng.draw(tc, sim, sim.p);
  });
}
function ctlHtml(d, v, pre) {
  const id = pre + d.k;
  if (d.t === 'r') return `<label class="ctl"><span class="lab">${esc(d.l)}<output id="o-${id}">${fmt(v, d.s)}</output></span><input type="range" id="${id}" data-k="${d.k}" min="${d.min}" max="${d.max}" step="${d.s}" value="${v}"></label>`;
  if (d.t === 's') return `<label class="ctl"><span class="lab">${esc(d.l)}</span><select id="${id}" data-k="${d.k}">${d.o.map(([k, l]) => `<option value="${esc(k)}"${String(k) === String(v) ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select></label>`;
  if (d.t === 'c') return `<label class="ctl chk"><input type="checkbox" id="${id}" data-k="${d.k}"${v ? ' checked' : ''}>${esc(d.l)}</label>`;
  return `<label class="ctl"><span class="lab">${esc(d.l)}</span><input type="text" id="${id}" data-k="${d.k}" value="${esc(v)}" maxlength="80"></label>`;
}
const fmt = (v, s) => s < 1 ? (+v).toFixed(s < .1 ? 2 : 1) : String(Math.round(v));
function readInput(el, d) { return d.t === 'r' ? +el.value : d.t === 'c' ? el.checked : el.value; }
let rt = 0;
function buildControls() {
  const card = cardById(st.cur), p = params(st.cur), defs = ENG[card.eng].params;
  $('ptitle').textContent = card.name; $('pdesc').textContent = card.desc;
  $('ctls').innerHTML = defs.map(d => ctlHtml(d, p[d.k], 'p-')).join('');
  defs.forEach(d => {
    const el = $('p-' + d.k);
    el.oninput = () => {
      (st.P[st.cur] = st.P[st.cur] || {})[d.k] = readInput(el, d);
      if (d.t === 'r') $('o-p-' + d.k).textContent = fmt(el.value, d.s);
      save(); clearTimeout(rt); rt = setTimeout(restart, 60);
    };
  });
  document.querySelectorAll('.card').forEach(el => el.setAttribute('aria-pressed', el.dataset.id === st.cur));
}
function buildGlobals() {
  $('gctls').innerHTML = GPARAMS.map(d => ctlHtml(d, st.G[d.k], 'g-')).join('');
  GPARAMS.forEach(d => {
    const el = $('g-' + d.k);
    el.oninput = () => { st.G[d.k] = readInput(el, d); if (d.t === 'r') $('o-g-' + d.k).textContent = fmt(el.value, d.s); if (d.k === 'sound' && el.checked) ensureAudio(); save(); };
  });
}
function restart() { S = makeSim(st.cur, params(st.cur), seed); $('seed').textContent = 'сид ' + seed; }
function select(id) {
  st.cur = cardById(id).id; save(); buildControls(); restart();
  if (location.hash.slice(1) !== st.cur) history.replaceState(null, '', '#' + st.cur);
  document.querySelector(`.card[data-id="${st.cur}"]`)?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
}
function randomize() {
  const card = cardById(st.cur), out = {};
  for (const d of ENG[card.eng].params) {
    if (d.t === 'r') { const n = Math.round((d.min + rnd() * (d.max - d.min)) / d.s) * d.s; out[d.k] = +n.toFixed(4); }
    else if (d.t === 's') out[d.k] = d.o[(rnd() * d.o.length) | 0][0];
    else if (d.t === 'c') out[d.k] = rnd() < .5;
  }
  const keep = { maxBalls: card.def.maxBalls, maxObj: card.def.maxObj, action: card.def.action };
  for (const k in keep) if (keep[k] !== undefined) out[k] = keep[k];
  if (out.grav !== undefined && card.eng !== 'shaft') out.grav = Math.round(rr(300, 1500) / 10) * 10;
  st.P[st.cur] = out; seed = (Math.random() * 1e9) | 0; save(); buildControls(); restart();
}

/* ===== Loop ===== */
let lastF = performance.now();
function frame(now) {
  const dt = Math.min(.05, (now - lastF) / 1000); lastF = now;
  if (S && !paused) {
    advance(S, dt * st.G.speed);
    if (S.doneT > 2.5 && st.G.auto && !rec) { seed = (Math.random() * 1e9) | 0; restart(); }
  }
  if (S) render(ctx, S, st.G, true);
  requestAnimationFrame(frame);
}

/* ===== Recording ===== */
let rec = null, recTimer = 0, recBlob = null, recUrl = '';
function status(t) { $('status').textContent = t; }
function startRec() {
  if (!window.MediaRecorder || !cv.captureStream) { status('Этот браузер не умеет записывать видео с canvas. Попробуйте Chrome, Edge или Firefox.'); return; }
  ensureAudio();
  const tracks = [...cv.captureStream(60).getVideoTracks()];
  if (dest && st.G.sound) tracks.push(...dest.stream.getAudioTracks());
  const types = ['video/mp4;codecs=avc1,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
  const mt = types.find(t => MediaRecorder.isTypeSupported(t)) || '';
  const chunks = [];
  try { rec = new MediaRecorder(new MediaStream(tracks), { mimeType: mt, videoBitsPerSecond: 12e6 }); } catch (e) { status('Не удалось начать запись: ' + e.message); rec = null; return; }
  rec.ondataavailable = e => e.data.size && chunks.push(e.data);
  rec.onstop = () => {
    recBlob = new Blob(chunks, { type: rec.mimeType || mt || 'video/webm' }); rec = null;
    if (recUrl) URL.revokeObjectURL(recUrl); recUrl = URL.createObjectURL(recBlob);
    const ext = recBlob.type.includes('mp4') ? 'mp4' : 'webm';
    $('vid').src = recUrl; $('dlWebm').href = recUrl; $('dlWebm').download = `zalipalka-${st.cur}-${seed}.${ext}`;
    $('dlWebm').textContent = 'Скачать .' + ext; $('bMp4').hidden = API !== true;
    $('out').hidden = false; $('bRec').textContent = '● Записать'; $('bRec').classList.remove('on');
    status(`Готово: ${(recBlob.size / 1048576).toFixed(1)} МБ.`);
  };
  paused = false; $('bPause').textContent = 'Пауза'; restart(); rec.start(500);
  $('bRec').textContent = '■ Стоп'; $('bRec').classList.add('on');
  const len = +$('recLen').value, t0 = performance.now();
  clearInterval(recTimer);
  recTimer = setInterval(() => {
    const s = (performance.now() - t0) / 1000;
    if (!rec) { clearInterval(recTimer); return; }
    status(`Запись… ${s.toFixed(0)} с` + (len ? ` из ${len}` : ''));
    if ((len && s >= len) || (!len && S.doneT > 2.5)) stopRec();
  }, 250);
}
function stopRec() { clearInterval(recTimer); if (rec && rec.state !== 'inactive') rec.stop(); }

/* ===== Backend (optional) ===== */
let API = false;
fetch('api/health').then(r => r.ok && r.json()).then(j => { API = !!(j && j.ok); if (j && !j.ffmpeg) API = 'noff'; $('bShare').hidden = !API; }).catch(() => { $('bShare').hidden = true; });
async function share() {
  try {
    const r = await fetch('api/presets', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ scene: st.cur, params: params(st.cur), global: st.G, seed }) });
    if (!r.ok) throw new Error(await r.text());
    const { id } = await r.json(), url = `${location.origin}${location.pathname}?p=${id}#${st.cur}`;
    try { await navigator.clipboard.writeText(url); status('Ссылка скопирована: ' + url); } catch (e) { status('Ссылка: ' + url); }
  } catch (e) { status('Не удалось сохранить пресет: ' + e.message); }
}
async function toMp4() {
  if (!recBlob) return; $('bMp4').disabled = true; status('Конвертирую в MP4…');
  try {
    const r = await fetch('api/convert', { method: 'POST', headers: { 'Content-Type': recBlob.type || 'video/webm' }, body: recBlob });
    if (!r.ok) throw new Error((await r.text()) || r.status);
    const b = await r.blob(), u = URL.createObjectURL(b), a = $('dlWebm');
    a.href = u; a.download = `zalipalka-${st.cur}-${seed}.mp4`; a.textContent = 'Скачать .mp4'; $('bMp4').hidden = true;
    status(`MP4 готов: ${(b.size / 1048576).toFixed(1)} МБ.`);
  } catch (e) { status('Конвертация не удалась: ' + e.message); }
  $('bMp4').disabled = false;
}
async function loadPreset() {
  const id = new URLSearchParams(location.search).get('p'); if (!id || !/^[a-z0-9]{6,16}$/.test(id)) return;
  try {
    const r = await fetch('api/presets/' + id); if (!r.ok) throw new Error(r.status);
    const j = await r.json(), card = cardById(j.scene), clean = {};
    for (const d of ENG[card.eng].params) if (j.params && d.k in j.params) {
      const v = j.params[d.k];
      if (d.t === 'r' && typeof v === 'number') clean[d.k] = clamp(v, d.min, d.max);
      else if (d.t === 's' && d.o.some(o => o[0] === v)) clean[d.k] = v;
      else if (d.t === 'c') clean[d.k] = !!v;
    }
    st.P[card.id] = clean;
    if (j.global) for (const d of GPARAMS) if (d.k in j.global) {
      const v = j.global[d.k];
      if (d.t === 'r' && typeof v === 'number') st.G[d.k] = clamp(v, d.min, d.max);
      else if (d.t === 's' && d.o.some(o => o[0] === v)) st.G[d.k] = v;
      else if (d.t === 'c') st.G[d.k] = !!v;
      else if (d.t === 't' && typeof v === 'string') st.G[d.k] = v.slice(0, 80);
    }
    if (Number.isInteger(j.seed)) seed = j.seed;
    buildGlobals(); select(card.id); status('Пресет загружен.');
  } catch (e) { status('Пресет не найден.'); }
}

/* ===== Wire up ===== */
$('bRand').onclick = () => { ensureAudio(); randomize(); };
$('bDef').onclick = () => { delete st.P[st.cur]; save(); buildControls(); restart(); };
$('bReplay').onclick = () => { ensureAudio(); restart(); };
$('bNew').onclick = () => { ensureAudio(); seed = (Math.random() * 1e9) | 0; restart(); };
$('bPause').onclick = () => { paused = !paused; $('bPause').textContent = paused ? 'Дальше' : 'Пауза'; };
$('bRec').onclick = () => rec ? stopRec() : startRec();
$('bShare').onclick = share;
$('bMp4').onclick = toMp4;
document.addEventListener('pointerdown', ensureAudio, { once: true });
window.addEventListener('hashchange', () => { const h = location.hash.slice(1); if (CARDS.some(c => c.id === h) && h !== st.cur) select(h); });

const h0 = location.hash.slice(1);
if (CARDS.some(c => c.id === h0)) st.cur = h0;
buildCards(); buildGlobals(); buildControls(); restart(); loadPreset();
if (document.fonts) document.fonts.ready.then(() => { });
requestAnimationFrame(frame);
}
