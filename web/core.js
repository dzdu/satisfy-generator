/* Core: shared math, physics, drawing and the simulation runner.
   Pure (no DOM access), so engines can be tested headless in Node: see tests/harness.js.
   Engines live in web/engines/*.js and register themselves with Z.register(). */
(function (Z) {
'use strict';
/* ===== Basics ===== */
const W = 1080, H = 1920, CX = 540, CY = 1010, TAU = Math.PI * 2, D = Math.PI / 180;
function mulberry(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
let cur = Math.random;
const rnd = () => cur();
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
    let ea = g.c - g.h + rot; if (pointHit(b, cx + Math.cos(ea) * R, cy + Math.sin(ea) * R, ht, e)) hit = true;
    ea = g.c + g.h + rot; if (pointHit(b, cx + Math.cos(ea) * R, cy + Math.sin(ea) * R, ht, e)) hit = true;
    return hit;
  }
  const inside = d < R, ux = dx / d, uy = dy / d, td = inside ? R - ht - b.r : R + ht + b.r;
  b.x = cx + ux * td; b.y = cy + uy * td;
  return reflect(b, inside ? -ux : ux, inside ? -uy : uy, e);
}
/* Allocation-free uniform-grid ball collisions (typed-array linked lists). */
let gHead = new Int32Array(0), gNext = new Int32Array(0);
function collideAll(B, e) {
  const n = B.length; if (n < 2) return;
  let mr = 2; for (let i = 0; i < n; i++) if (B[i].r > mr) mr = B[i].r;
  const cs = mr * 2 + 1, gx0 = -200, gy0 = -400, gw = Math.ceil(1480 / cs) + 2, gh = Math.ceil(2720 / cs) + 2, nc = gw * gh;
  if (gHead.length < nc) gHead = new Int32Array(nc);
  if (gNext.length < n) gNext = new Int32Array(n * 2);
  gHead.fill(-1, 0, nc);
  const cell = b => clamp(Math.floor((b.x - gx0) / cs), 0, gw - 1) + clamp(Math.floor((b.y - gy0) / cs), 0, gh - 1) * gw;
  for (let i = 0; i < n; i++) { const c = cell(B[i]); gNext[i] = gHead[c]; gHead[c] = i; }
  for (let i = 0; i < n; i++) {
    const b = B[i], cx = clamp(Math.floor((b.x - gx0) / cs), 0, gw - 1), cy = clamp(Math.floor((b.y - gy0) / cs), 0, gh - 1);
    for (let oy = -1; oy <= 1; oy++) {
      const yy = cy + oy; if (yy < 0 || yy >= gh) continue;
      for (let ox = -1; ox <= 1; ox++) {
        const xx = cx + ox; if (xx < 0 || xx >= gw) continue;
        for (let j = gHead[xx + yy * gw]; j >= 0; j = gNext[j]) {
          if (j <= i) continue;
          const o = B[j], dx = o.x - b.x, dy = o.y - b.y, mm = b.r + o.r, d2 = dx * dx + dy * dy;
          if (d2 >= mm * mm || d2 < 1e-12) continue;
          const d = Math.sqrt(d2), nx = dx / d, ny = dy / d, ov = (mm - d) / 2;
          b.x -= nx * ov; b.y -= ny * ov; o.x += nx * ov; o.y += ny * ov;
          const vn = (o.vx - b.vx) * nx + (o.vy - b.vy) * ny;
          if (vn < 0) { const j2 = -(1 + e) * vn / 2; b.vx -= j2 * nx; b.vy -= j2 * ny; o.vx += j2 * nx; o.vy += j2 * ny; }
        }
      }
    }
  }
}

function ball(x, y, r, c, sp) { const a = rnd() * TAU; return { x, y, r, c, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, tr: [] }; }

/* ===== Particles & drawing helpers ===== */
function burst(S, x, y, n, col, sp, size, life) {
  n = Math.min(n, 5000 - S.parts.length); if (n <= 0) return;
  for (let i = 0; i < n; i++) { const a = rnd() * TAU, s = rr(.15, 1) * sp; S.parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, c: col, s: size * rr(.5, 1), l: life * rr(.6, 1), m: life }); }
}
function stepParts(S, dt) {
  for (const p of S.parts) { p.vy += 1500 * dt; p.vx *= 1 - dt * .6; p.x += p.vx * dt; p.y += p.vy * dt; p.l -= dt; }
  let w = 0; for (const p of S.parts) if (p.l > 0 && p.y < H + 50) S.parts[w++] = p; S.parts.length = w;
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

const ARENA = 470;
/* ===== Common params ===== */
const R_ = (k, l, min, max, s) => ({ k, l, t: 'r', min, max, s });
const S_ = (k, l, o) => ({ k, l, t: 's', o });
const C_ = (k, l) => ({ k, l, t: 'c' });
const TRAIL = S_('trail', 'След шарика', [['0', 'Нет'], ['10', 'Короткий'], ['36', 'Длинный']]);


/* ===== Registry ===== */
const ENG = {}, CARDS = [];
function register(id, eng, cards) { ENG[id] = eng; for (const c of cards) { c.eng = id; CARDS.push(c); } }
const cardById = id => CARDS.find(c => c.id === id) || CARDS[0];

/* ===== Simulation runner ===== */
const HSTEP = 1 / 240;
function makeSim(id, p, seed, mute) {
  const card = cardById(id), eng = ENG[card.eng];
  const S = { id, eng, p, seed, balls: [], parts: [], t: 0, doneT: 0, acc: 0, sfx: mute ? () => { } : (i, v) => Z.sfx(i, v) };
  const prev = cur; cur = mulberry(seed); S.rng = cur; eng.init(S, p); cur = prev; return S;
}
function advance(S, dt) {
  const prev = cur; cur = S.rng;
  S.acc += dt; let n = 0;
  const ip = S.eng.interp;
  while (S.acc >= HSTEP && n < 40) {
    if (ip) for (const b of S.balls) { b.px = b.x; b.py = b.y; }
    S.eng.step(S, S.p, HSTEP); S.acc -= HSTEP; S.t += HSTEP; n++;
  }
  if (n >= 40) S.acc = 0;
  stepParts(S, dt);
  const tl = +S.p.trail || 0;
  for (const b of S.balls) { if (!tl) { b.tr.length = 0; continue; } b.tr.push([b.x, b.y]); if (b.tr.length > tl) b.tr.shift(); }
  if (S.eng.done(S, S.p) || S.t > 150) S.doneT += dt;
  cur = prev;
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
  // Engines with interp:true are drawn between the last two physics steps, so motion is smooth at any frame rate.
  if (S.eng.interp) {
    const k = clamp(S.acc / HSTEP, 0, 1) - 1, saved = [];
    for (const b of S.balls) if (b.px !== undefined && Math.abs(b.x - b.px) < 60 && Math.abs(b.y - b.py) < 60) { saved.push(b, b.x, b.y); b.x += (b.x - b.px) * k; b.y += (b.y - b.py) * k; }
    S.eng.draw(c, S, S.p);
    for (let i = 0; i < saved.length; i += 3) { saved[i].x = saved[i + 1]; saved[i].y = saved[i + 2]; }
  } else S.eng.draw(c, S, S.p);
  if (!overlay) return;
  c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = '#fff';
  const title = G.title;
  if (title) {
    c.font = '800 66px Unbounded, system-ui, sans-serif';
    wrapText(c, title, 940).forEach((l, i) => c.fillText(l, CX, 230 + i * 84));
  }
  if (G.counter) { const t = S.eng.count(S, S.p); if (t) { c.font = '700 58px Manrope, system-ui, sans-serif'; c.fillStyle = 'rgba(255,255,255,.92)'; c.fillText(t, CX, 1765); } }
}


Z.sfx = () => { };
Object.assign(Z, { W, H, CX, CY, TAU, D, ARENA, mulberry, rnd, rr, wrap, clamp, PAL, palOpts, pal, reflect, kick, wallIn, pointHit, segHit, arcHit,
  collideAll, ball, burst, stepParts, drawParts, trail, drawBall, strokeArc, shape, R_, S_, C_, TRAIL, ENG, CARDS, register, cardById,
  HSTEP, makeSim, advance, BG, render });
})(globalThis.Z = globalThis.Z || {});
