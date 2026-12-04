/* Mode: multiplying traps (Ловушки-размножители).
   2–4 traps (C-arcs, half-rings, double arcs, rotating bars/crosses) on a common axis or around a circle.
   A ball multiplies when squeezed between two traps (touches walls of two different traps almost at once),
   or — optionally — when it flies inside a trap, or on each bounce inside a trap.
   Every split is visible: pieces are placed side by side (never on top of each other), fly apart in a fan,
   flash, pop and emit particles (no text is drawn). */
(function (Z) {
'use strict';
const { CX, CY, TAU, ARENA, rnd, rr, wrap, clamp, pal, palOpts, kick, wallIn, collideAll, burst, drawParts, trail, drawBall, R_, S_, C_, TRAIL } = Z;

const VMAX = 1700;      // speed cap (px/s): keeps per-step travel well below wall thickness + radius
const WIN = 0.2;        // squeeze window: touching two different traps within this time = squeezed
const SQZ = 3;        // ...or touching one trap while the other trap's wall is closer than (SQZ-1)·r
const T_RING = 0.45, T_POP = 0.22;
const MAX_RING = 70, MAX_PARTS = 1400;

/* ===== Geometry ===== */
// Gaps of an arc trap, widened by the finale "opening" (t.open 0..1 → arc vanishes).
function gapsOf(t) {
  if (!t.open) return t.gaps;
  const full = Math.PI / t.gaps.length;
  return t.gaps.map(g => ({ c: g.c, h: g.h + (full - g.h) * t.open }));
}
// Penetration depth of a disc (x,y,r) into trap t's solid walls (>0 = overlapping).
function penTrap(x, y, r, t) {
  if (t.open >= .999) return -1e9;
  if (t.bars) {
    const L = t.R * (1 - t.open); let m = -1e9;
    for (const f of t.bars) {
      const ux = Math.cos(t.rot + f), uy = Math.sin(t.rot + f), s = clamp((x - t.x) * ux + (y - t.y) * uy, -L, L);
      m = Math.max(m, r + t.ht - Math.hypot(x - t.x - ux * s, y - t.y - uy * s));
    }
    return m;
  }
  const dx = x - t.x, dy = y - t.y, d = Math.hypot(dx, dy), a = Math.atan2(dy, dx) - t.rot;
  for (const g of gapsOf(t)) if (Math.abs(wrap(a - g.c)) < g.h) {
    let m = -1e9;
    for (const s of [-1, 1]) { const ea = g.c + s * g.h + t.rot; m = Math.max(m, r + t.ht - Math.hypot(x - t.x - Math.cos(ea) * t.R, y - t.y - Math.sin(ea) * t.R)); }
    return m;
  }
  return r + t.ht - Math.abs(d - t.R);
}
function penAll(S, x, y, r) {
  let m = Math.hypot(x - CX, y - CY) + r - ARENA;
  for (const t of S.traps) m = Math.max(m, penTrap(x, y, r, t));
  return m;
}
const free = (S, x, y, r) => penAll(S, x, y, r) < -1;
function pathFree(S, x1, y1, x2, y2, r) {
  for (let i = 1; i <= 8; i++) { const k = i / 8; if (penAll(S, x1 + (x2 - x1) * k, y1 + (y2 - y1) * k, r) > 0) return false; }
  return true;
}

/* ===== Collisions with moving walls ===== */
function bounceW(b, nx, ny, wx, wy) {
  const vn = (b.vx - wx) * nx + (b.vy - wy) * ny;
  if (vn < 0) { b.vx -= 2 * vn * nx; b.vy -= 2 * vn * ny; }
}
// Push ball out of a round point (cap / bar section) of trap t; the wall moves with the trap's rotation.
function pushPt(b, t, px, py, rad) {
  const dx = b.x - px, dy = b.y - py, d = Math.hypot(dx, dy), m = b.r + rad;
  if (d >= m) return false;
  let nx, ny;
  if (d > 1e-6) { nx = dx / d; ny = dy / d; } else { const q = Math.hypot(b.x - t.x, b.y - t.y) || 1; nx = (b.x - t.x) / q; ny = (b.y - t.y) / q; }
  b.x = px + nx * m; b.y = py + ny * m;
  bounceW(b, nx, ny, -t.w * (py - t.y), t.w * (px - t.x));
  return true;
}
// Returns 0 = no contact, 1 = inner side of arc, 2 = outer side / bar, 3 = arc end cap.
function hitTrap(b, t) {
  if (t.open >= .999) return 0;
  if (t.bars) {
    const L = t.R * (1 - t.open); let h = 0;
    for (const f of t.bars) {
      const ux = Math.cos(t.rot + f), uy = Math.sin(t.rot + f), s = clamp((b.x - t.x) * ux + (b.y - t.y) * uy, -L, L);
      if (pushPt(b, t, t.x + ux * s, t.y + uy * s, t.ht)) h = 2;
    }
    return h;
  }
  const dx = b.x - t.x, dy = b.y - t.y, d = Math.hypot(dx, dy) || 1e-6;
  if (Math.abs(d - t.R) >= t.ht + b.r) return 0;
  const a = Math.atan2(dy, dx) - t.rot;
  for (const g of gapsOf(t)) if (Math.abs(wrap(a - g.c)) < g.h) {
    let h = 0;
    for (const s of [-1, 1]) { const ea = g.c + s * g.h + t.rot; if (pushPt(b, t, t.x + Math.cos(ea) * t.R, t.y + Math.sin(ea) * t.R, t.ht)) h = 3; }
    return h;
  }
  const inside = d < t.R, ux = dx / d, uy = dy / d, td = inside ? t.R - t.ht - b.r : t.R + t.ht + b.r;
  b.x = t.x + ux * td; b.y = t.y + uy * td;
  bounceW(b, inside ? -ux : ux, inside ? -uy : uy, 0, 0);
  return inside ? 1 : 2;
}

/* ===== Helpers ===== */
// Is ball b close to trap t's wall (arcs) or inside the sweep circle of its rotating bars? → "between" two traps
const near = (b, t, q) => { const m = Math.max(b.r, 9) * q; return t.bars ? Math.hypot(b.x - t.x, b.y - t.y) < t.R + t.ht + m : penTrap(b.x, b.y, m, t) > 0; };
const radOf = (S, p, g) => Math.max(S.rMin, S.r0 * Math.pow(1 - p.shrink, g));
function colOf(S, p, g, k) {
  if (p.colorMode === 'rand') return pal(p.palette, rnd());
  if (p.colorMode === 'trap' && k >= 0) return pal(p.palette, clamp(S.traps[k].ct + rr(-.06, .06), 0, 1));
  if (p.colorMode === 'same') return pal(p.palette, .55);
  return pal(p.palette, (S.c0 + g * .27) % 1);
}
function mkBall(S, p, x, y, g, k, vx, vy) {
  const r = radOf(S, p, g);
  const b = { x, y, r, c: colOf(S, p, g, k), vx, vy, tr: [], g, cd: S.t + p.cool, born: S.t, lc: S.traps.map(() => -9), cm: 0 };
  b.in = S.traps.map(t => Math.hypot(x - t.x, y - t.y) < t.R);
  return b;
}

// Would a new piece at (x,y) land on top of another ball (other than the parent b)?
function crowded(S, b, x, y, r) {
  for (const L of [S.balls, S.add]) for (const o of L) if (o !== b && Math.abs(o.x - x) < r + o.r && Math.abs(o.y - y) < r + o.r && Math.hypot(o.x - x, o.y - y) < (r + o.r) * .95) return true;
  return false;
}
function sibling(b, o) {
  const dx = o.x - b.x, dy = o.y - b.y, d = Math.hypot(dx, dy), m = b.r + o.r;
  if (d >= m) return;
  const nx = d > 1e-6 ? dx / d : 1, ny = d > 1e-6 ? dy / d : 0, ov = (m - d) / 2;
  b.x -= nx * ov; b.y -= ny * ov; o.x += nx * ov; o.y += ny * ov;
  const vn = (o.vx - b.vx) * nx + (o.vy - b.vy) * ny;
  if (vn < 0) { b.vx += vn * nx; b.vy += vn * ny; o.vx -= vn * nx; o.vy -= vn * ny; }
}
/* Split ball b (it touched trap k). Pieces are placed side by side along an axis and fly apart. */
function multiply(S, p, b, k) {
  const room = p.maxBalls - S.balls.length - S.add.length;
  if (room <= 0 || S.fin != null) return false;
  const n = Math.min(p.split - 1, room), m = n + 1, g = b.g + 1, nr = radOf(S, p, g);
  let sp = Math.hypot(b.vx, b.vy);
  const va = sp > 1 ? Math.atan2(b.vy, b.vx) : rnd() * TAU;
  sp = clamp(sp, Math.max(p.kick, 450), VMAX * .9);
  let pts = null, ax = 0;
  const off = nr * 2.35, crowd = p.collide && !(b.pend != null && S.t - b.pendT > .15);
  for (let tr = 0; tr < 24 && !pts; tr++) {
    const sc = tr < 12 ? 1 : .86;
    ax = va + Math.PI / 2 + (tr % 12) * Math.PI / 12 * (tr % 2 ? -1 : 1);
    const cs = Math.cos(ax), sn = Math.sin(ax), list = [];
    // keep the pieces centred on the parent when possible, otherwise shift the whole group to one side
    for (const shift of [0, .5, -.5]) {
      list.length = 0;
      let ok = true;
      for (let i = 0; i < m && ok; i++) {
        const o = (i - (m - 1) / 2 + shift * (m - 1)) * off * sc, x = b.x + cs * o, y = b.y + sn * o;
        if (!free(S, x, y, nr) || !pathFree(S, b.x, b.y, x, y, Math.min(nr * .4, 6)) || (crowd && crowded(S, b, x, y, nr))) ok = false;
        else list.push([x, y, i - (m - 1) / 2]);
      }
      if (ok) { pts = list.slice(); break; }
    }
  }
  if (!pts) { if (b.pend == null) { b.pend = k; b.pendT = S.t; } return false; }   // no room yet: retry next steps
  b.pend = null;
  const cs = Math.cos(ax), sn = Math.sin(ax), ux = Math.cos(va), uy = Math.sin(va);
  const vel = q => { const vx = ux * .8 + cs * q * .75, vy = uy * .8 + sn * q * .75, l = Math.hypot(vx, vy) || 1; return [vx / l * sp, vy / l * sp]; };
  // parent becomes piece 0
  const v0 = vel(pts[0][2]);
  b.x = pts[0][0]; b.y = pts[0][1]; b.vx = v0[0]; b.vy = v0[1]; b.g = g; b.r = nr; b.cd = S.t + p.cool; b.born = S.t;
  if (p.colorMode === 'gen') b.c = colOf(S, p, g, k);
  b.par = null;
  for (let i = 1; i < m; i++) {
    const v = vel(pts[i][2]), c = mkBall(S, p, pts[i][0], pts[i][1], g, k, v[0], v[1]);
    c.par = b; c.lc = b.lc.slice(); S.add.push(c);
  }
  // effects
  S.muls++; S.lastMul = S.t;
  const t = S.traps[k]; if (t) t.fl = 1;
  const rings = S.fx.length;
  if (rings < MAX_RING) S.fx.push({ k: 'ring', x: b.x, y: b.y, t: S.t, c: b.c, r: nr });
  if (S.parts.length < MAX_PARTS) burst(S, b.x, b.y, 12, b.c, 420, 8, .5);
  S.sfx(5 + (S.muls % 11), .2);
  return true;
}

function startFinale(S, p) {
  S.fin = S.t; S.peak = S.balls.length;
  S.fx.push({ k: 'ring', x: CX, y: CY, t: S.t, c: '#fff', r: 60, big: 1 });
  for (const t of S.traps) { t.fl = 1; if (S.parts.length < MAX_PARTS + 600) burst(S, t.x, t.y, 40, t.c, 900, 10, 1.1); }
  S.sfx(15, .35); S.sfx(12, .3);
  S.popAcc = 0;
}

/* Set b's velocity so that (under gravity g) it reaches (tx,ty) at roughly speed v. */
function aim(b, tx, ty, g, v) {
  const dx = tx - b.x, dy = ty - b.y, T = Math.max(.25, Math.hypot(dx, dy) / v);
  b.vx = dx / T; b.vy = dy / T - .5 * g * T;
}
/* Where to throw a ball so that it soon multiplies. */
function target(S, p, b) {
  const nt = S.traps.length, pp = pinchPoints(S);
  if (p.rule === 'squeeze' && pp.length) {
    const q = pp[Math.floor(rnd() * pp.length)];
    if (!S.traps[0].bars) return q;
    // rollers: aim inside the sweep circle next to the pinch, where an arm is sure to hit
    const t = S.traps.reduce((a, o) => Math.hypot(o.x - q[0], o.y - q[1]) < Math.hypot(a.x - q[0], a.y - q[1]) ? o : a);
    const dx = q[0] - t.x, dy = q[1] - t.y, d = Math.hypot(dx, dy) || 1;
    return [t.x + dx / d * t.R * .75, t.y + dy / d * t.R * .75];
  }
  const t = S.traps[Math.floor(rnd() * nt)];
  if (t.bars) return [t.x, t.y];
  // through the gap: where the gap will be when the ball arrives
  const T = Math.hypot(t.x - b.x, t.y - b.y) / 900, g = t.gaps[Math.floor(rnd() * t.gaps.length)];
  const a = t.rot + g.c + t.w * T;
  return [t.x + Math.cos(a) * t.R * .45, t.y + Math.sin(a) * t.R * .45];
}
/* Squeeze targets for the anti-stall nudge: the pinch point between adjacent traps. */
function pinchPoints(S) {
  const pts = [], n = S.traps.length;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n; if (j === i || (!S.ring && j === 0)) continue;
    const a = S.traps[i], b = S.traps[j], mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2, dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
    const q = a.R * a.R - d * d / 4;
    if (q <= 0) { pts.push([mx, my]); continue; }
    const hh = Math.sqrt(q) + a.ht + S.r0 * 1.5;   // just outside the crossing point of the two rims
    for (const sg of [-1, 1]) { const x = mx - dy / d * hh * sg, y = my + dx / d * hh * sg; if (Math.hypot(x - CX, y - CY) < ARENA - 2 * S.r0) pts.push([x, y]); }
  }
  return pts;
}

const E = {
  params: [
    R_('n', 'Число ловушек', 2, 4, 1),
    S_('layout', 'Расположение', [['axis', 'Общая ось (гориз.)'], ['vaxis', 'Общая ось (вертик.)'], ['ring', 'По кругу']]),
    S_('shape', 'Форма ловушки', [['c', 'C-дуга'], ['half', 'Полукольцо'], ['double', 'Двойная дуга'], ['bars', 'Вращающаяся планка'], ['cross', 'Крест из планок']]),
    R_('trapR', 'Радиус ловушки', 60, 220, 2), R_('pinch', 'Зазор между ловушками (минус — перекрытие)', -140, 80, 2), R_('th', 'Толщина', 4, 30, 1),
    R_('gap', 'Вход в ловушку, °', 30, 200, 1),
    S_('spinMode', 'Вращение', [['counter', 'Навстречу'], ['same', 'В одну сторону'], ['pulse', 'Навстречу с разворотами'], ['swing', 'Качание']]),
    R_('spin', 'Скорость вращения', 0, 5, .05),
    S_('rule', 'Когда размножается', [['squeeze', 'Зажат между ловушками'], ['enter', 'Влетел внутрь ловушки'], ['bounce', 'Каждый отскок внутри']]),
    R_('split', 'Делится на', 2, 4, 1), R_('cool', 'Пауза между делениями, с', .05, 2, .05),
    S_('colorMode', 'Цвет клонов', [['gen', 'По поколениям'], ['rand', 'Случайный'], ['trap', 'Цвет ловушки'], ['same', 'Один цвет']]),
    R_('shrink', 'Уменьшение с поколением', 0, .3, .01),
    R_('ballR', 'Размер шарика', 5, 40, 1), R_('start', 'Шариков в начале', 1, 3, 1),
    R_('grav', 'Гравитация', 0, 3000, 10), R_('kick', 'Минимальная скорость отскока', 0, 2000, 10), R_('maxBalls', 'Максимум шариков', 10, 800, 10),
    S_('finale', 'Финал', [['open', 'Ловушки исчезают'], ['pop', 'Шарики лопаются'], ['swirl', 'Воронка']]),
    C_('collide', 'Шарики сталкиваются'), S_('palette', 'Палитра', palOpts), C_('glow', 'Неоновое свечение'), TRAIL,
  ],
  init(S, p) {
    const n = clamp(Math.round(p.n) || 2, 2, 4), ht = p.th / 2, bar = p.shape === 'bars' || p.shape === 'cross';
    const ring = p.layout === 'ring' && n > 2;
    S.ring = ring;
    const marg = 2.6 * p.ballR + 14;
    let pinch = bar ? Math.max(p.pinch, 1.5 * p.ballR) : p.pinch;
    const sn = ring ? Math.sin(Math.PI / n) : 1;
    const fitR = pc => ring
      ? (ARENA - ht - marg - (2 * ht + pc) / (2 * sn)) / (1 + 1 / sn)
      : (ARENA - ht - marg - (n - 1) * (2 * ht + pc) / 2) / n;
    let R = Math.min(p.trapR, fitR(pinch));
    if (!bar && pinch < -.8 * R) { pinch = -.8 * R; R = Math.min(p.trapR, fitR(pinch)); }
    R = Math.max(R, 40);
    S.r0 = clamp(p.ballR, 4, (R - ht) / 3); S.rMin = Math.max(4, S.r0 * .4); S.c0 = rnd() * .3;
    const s = 2 * R + 2 * ht + pinch;
    const gapW = p.shape === 'half' ? Math.PI / 2 : p.shape === 'double' ? Math.min(p.gap, 110) * Math.PI / 360 : p.gap * Math.PI / 360;
    S.traps = [];
    for (let k = 0; k < n; k++) {
      let x, y;
      if (ring) { const L = s / (2 * sn), a = -Math.PI / 2 + Math.PI / n + k * TAU / n; x = CX + Math.cos(a) * L; y = CY + Math.sin(a) * L; }
      else { const o = (k - (n - 1) / 2) * s; if (p.layout === 'vaxis') { x = CX; y = CY + o; } else { x = CX + o; y = CY; } }
      const out = Math.hypot(x - CX, y - CY) < 1 ? -Math.PI / 2 : Math.atan2(y - CY, x - CX);
      const dir = p.spinMode === 'same' ? 1 : k % 2 ? -1 : 1;
      const t = { x, y, R, ht, rot: out, rot0: out, w: 0, dir, open: 0, fl: 0, ct: n > 1 ? .12 + .76 * k / (n - 1) : .5 };
      t.c = pal(p.palette, t.ct);
      if (bar) { t.bars = p.shape === 'cross' ? [0, Math.PI / 2] : [0]; t.rot = t.rot0 = out + (p.shape === 'cross' ? Math.PI / 4 : Math.PI / 2) * (k % 2); }
      else t.gaps = p.shape === 'double' ? [{ c: 0, h: gapW }, { c: Math.PI, h: gapW }] : [{ c: 0, h: gapW }];
      S.traps.push(t);
    }
    S.fx = []; S.add = []; S.muls = 0; S.lastMul = 0; S.fin = null; S.peak = 0; S.nudgeT = 0;
    const st = clamp(Math.round(p.start) || 1, 1, 3);
    for (let i = 0; i < st; i++) {
      let x = CX + rr(-50, 50), y = CY - ARENA + S.r0 + rr(40, 110);
      for (let tr = 0; tr < 80 && !free(S, x, y, S.r0 * 1.3); tr++) { const a = rnd() * TAU, d = Math.sqrt(rnd()) * (ARENA - S.r0 - 10); x = CX + Math.cos(a) * d; y = CY + Math.sin(a) * d; }
      const a = p.grav > 0 ? Math.PI / 2 + rr(-.5, .5) : rnd() * TAU, v = p.grav > 0 ? 150 : Math.max(p.kick, 500);
      const b = mkBall(S, p, x, y, 0, -1, Math.cos(a) * v, Math.sin(a) * v); b.cd = 0; b.born = -9;
      if (i === 0 && p.rule === 'bounce') {   // first ball starts inside a trap: bounces there multiply
        const t = S.traps[0];
        const away = t.rot + (t.bars ? rnd() * TAU : t.gaps.length > 1 ? Math.PI / 2 : Math.PI);   // head for solid wall, not the gap
        for (let tr = 0; tr < 40; tr++) { const a = rnd() * TAU, d = rnd() * (t.R - t.ht - S.r0 * 1.5) * .5; const nx = t.x + Math.cos(a) * d, ny = t.y + Math.sin(a) * d; if (free(S, nx, ny, S.r0 * 1.2)) { b.x = nx; b.y = ny; b.vx = Math.cos(away) * 600; b.vy = Math.sin(away) * 600; break; } }
      }
      if (i === 0 && p.rule === 'enter') { const tg = target(S, p, b); aim(b, tg[0], tg[1], p.grav, 900); }
      if (i === 0 && p.rule === 'squeeze') {   // first ball heads for the pinch, so the show starts right away
        const pp = pinchPoints(S).sort((u, w) => u[1] - w[1]);
        if (S.traps[0].bars) { const tg = target(S, p, b); aim(b, tg[0], tg[1], p.grav, 700); }
        else if (pp.length) aim(b, pp[0][0], pp[0][1], p.grav, 600);
      }
      S.balls.push(b);
    }
  },
  step(S, p, h) {
    const now = S.t, fin = S.fin != null, ft = fin ? now - S.fin : 0;
    // traps
    const om = Math.max(.35, p.spin) * .9, amp = 1.15;
    for (const t of S.traps) {
      if (p.spinMode === 'swing') { t.rot = t.rot0 + t.dir * amp * Math.sin(om * now); t.w = t.dir * amp * om * Math.cos(om * now); }
      else { const s = p.spinMode === 'pulse' ? p.spin * 1.3 * Math.cos(now * .75) : p.spin; t.w = t.dir * s; t.rot += t.w * h; }
      if (t.fl > 0) t.fl = Math.max(0, t.fl - h * 3);
      if (fin && p.finale !== 'pop') t.open = clamp(ft / 1.1, 0, 1);
    }
    // finale motion
    let grav = p.grav;
    if (fin && p.finale === 'open') grav = Math.max(p.grav, 1400);
    if (fin && p.finale === 'pop' && ft > .35) {
      S.popAcc += h * Math.max(40, S.peak / 1.6);
      while (S.popAcc >= 1 && S.balls.length) {
        S.popAcc--; const i = Math.floor(rnd() * S.balls.length), b = S.balls[i];
        S.balls[i] = S.balls[S.balls.length - 1]; S.balls.pop();
        if (S.parts.length < MAX_PARTS + 1500) burst(S, b.x, b.y, 6, b.c, 420, Math.max(5, b.r * .7), .7);
        if (S.fx.length < MAX_RING) S.fx.push({ k: 'ring', x: b.x, y: b.y, t: now, c: b.c, r: b.r });
        S.sfx(3 + (S.balls.length % 12), .12);
      }
    }
    if (fin && p.finale === 'swirl') {
      for (let i = S.balls.length - 1; i >= 0; i--) {
        const b = S.balls[i], dx = CX - b.x, dy = CY - b.y, d = Math.hypot(dx, dy) || 1, f = 2600 + ft * 900;
        b.vx += (dx / d * f * .55 - dy / d * f * .7) * h; b.vy += (dy / d * f * .55 + dx / d * f * .7) * h;
        b.vx *= 1 - h * 1.2; b.vy *= 1 - h * 1.2;
        if (d < 26 + b.r || ft > 4.5) {
          if (S.parts.length < MAX_PARTS + 1500) burst(S, b.x, b.y, 3, b.c, 300, 6, .5);
          S.balls[i] = S.balls[S.balls.length - 1]; S.balls.pop(); S.sfx(6 + (S.balls.length % 10), .1);
        }
      }
      grav = 0;
    }
    // integrate
    for (const b of S.balls) {
      b.vy += grav * h;
      const sp = Math.hypot(b.vx, b.vy); if (sp > VMAX) { b.vx *= VMAX / sp; b.vy *= VMAX / sp; }
      b.x += b.vx * h; b.y += b.vy * h;
    }
    if (p.collide || (fin && p.finale === 'open')) collideAll(S.balls, .9);
    else for (const b of S.balls) if (b.par && now - b.born < .3) sibling(b, b.par);   // fresh pieces always bounce off each other
    // walls + multiplication rules
    S.add.length = 0;
    const rule = p.rule, nt = S.traps.length;
    // pacing: if nothing multiplied for longer than expected for this many balls, widen the squeeze zone gradually
    const stall = now - S.lastMul - Math.max(.6, 2 / S.balls.length), sqz = SQZ + clamp(stall * 1.5, 0, 7);
    for (const b of S.balls) {
      let mask = 0, inner = 0, arena = false;
      for (let pass = 0; pass < 2; pass++) {
        for (let k = 0; k < nt; k++) { const r = hitTrap(b, S.traps[k]); if (r) { mask |= 1 << k; if (r === 1 || (r === 2 && S.traps[k].bars)) inner |= 1 << k; } }
        if (wallIn(b, CX, CY, ARENA, 1)) arena = true;
      }
      if (arena && !(b.cm & 256)) S.sfx(0, .05);
      if (mask || arena) kick(b, p.kick);
      if (fin) { b.cm = mask | (arena ? 256 : 0); continue; }
      let ev = -1;
      if (mask) {
        for (let k = 0; k < nt; k++) if (mask & (1 << k)) {
          if (!(b.cm & (1 << k))) S.sfx(2 + k * 2, .07);
          if (rule === 'squeeze') for (let j = 0; j < nt; j++)
            if (j !== k && ((mask & (1 << j)) || now - b.lc[j] < WIN || near(b, S.traps[j], sqz))) ev = k;
          if (rule === 'bounce' && (inner & (1 << k)) && !(b.cm & (1 << k))) ev = k;
        }
        for (let k = 0; k < nt; k++) if (mask & (1 << k)) b.lc[k] = now;
      }
      if (rule === 'enter') for (let k = 0; k < nt; k++) {
        const t = S.traps[k], d = Math.hypot(b.x - t.x, b.y - t.y);
        if (!b.in[k] && d < t.R - t.ht - b.r * .5) { b.in[k] = true; ev = k; }
        else if (b.in[k] && d > t.R + t.ht + b.r) b.in[k] = false;
      }
      b.cm = mask | (arena ? 256 : 0);
      if (ev < 0 && b.pend != null) { if (now - b.pendT < .4) ev = b.pend; else b.pend = null; }
      if (ev >= 0 && now >= b.cd) multiply(S, p, b, ev);
    }
    if (S.add.length) { S.balls.push(...S.add); S.add.length = 0; }
    if (!fin && S.balls.length >= p.maxBalls) startFinale(S, p);
    // anti-stall: if nothing multiplied for a while, toss a ball towards a pinch / trap
    if (!fin && now - Math.max(S.lastMul, S.nudgeT) > 2 && S.balls.length) {
      S.nudgeT = now;
      for (let i = Math.ceil(S.balls.length / 12); i > 0; i--) {
        const b = S.balls[Math.floor(rnd() * S.balls.length)], tg = target(S, p, b);
        aim(b, tg[0], tg[1], p.grav, 900);
      }
    }

    // effects lifetime
    if (S.fx.length) S.fx = S.fx.filter(f => now - f.t < (f.big ? 1 : T_RING));
  },
  done(S, p) {
    if (S.fin == null) return S.t > 110;
    const ft = S.t - S.fin;
    return p.finale === 'open' ? ft > 2.2 : (S.balls.length === 0 && ft > .8) || ft > 6;
  },
  count(S) {
    return S.fin != null ? `Шариков: ${S.peak} — максимум!` : `Шариков: ${S.balls.length}`;
  },
  // max penetration of a ball into any wall (used by tests)
  pen: (S, b) => penAll(S, b.x, b.y, b.r),
  draw(c, S, p) {
    const now = S.t;
    c.strokeStyle = 'rgba(255,255,255,.75)'; c.lineWidth = 4; c.beginPath(); c.arc(CX, CY, ARENA, 0, TAU); c.stroke();
    c.lineCap = 'round';
    // traps
    for (const t of S.traps) {
      if (t.open >= .999) continue;
      const w = t.ht * 2 + t.fl * 5, ga = Math.max(0, 1 - t.open);
      c.globalAlpha = ga;
      const segs = [];
      if (t.bars) { const L = t.R * (1 - t.open); for (const f of t.bars) segs.push(['l', Math.cos(t.rot + f) * L, Math.sin(t.rot + f) * L]); }
      else {
        const G = gapsOf(t).slice().sort((a, b) => a.c - b.c);
        G.forEach((g, i) => { const nx = G[(i + 1) % G.length], a0 = g.c + g.h, a1 = nx.c - nx.h + (i === G.length - 1 ? TAU : 0); if (a1 > a0 + 1e-3) segs.push(['a', t.rot + a0, t.rot + a1]); });
      }
      const path = () => { c.beginPath(); for (const s of segs) { if (s[0] === 'l') { c.moveTo(t.x - s[1], t.y - s[2]); c.lineTo(t.x + s[1], t.y + s[2]); } else { c.moveTo(t.x + Math.cos(s[1]) * t.R, t.y + Math.sin(s[1]) * t.R); c.arc(t.x, t.y, t.R, s[1], s[2]); } } };
      c.strokeStyle = t.c;
      if (p.glow) { c.globalAlpha = ga * .22; c.lineWidth = w * 3; path(); c.stroke(); c.globalAlpha = ga; }
      c.lineWidth = w; path(); c.stroke();
      if (t.fl > 0) { c.globalAlpha = ga * t.fl * .8; c.strokeStyle = '#fff'; c.lineWidth = w * .6; path(); c.stroke(); }
      if (t.bars) { c.globalAlpha = ga; c.fillStyle = t.c; c.beginPath(); c.arc(t.x, t.y, t.ht * 1.8, 0, TAU); c.fill(); c.fillStyle = 'rgba(0,0,0,.45)'; c.beginPath(); c.arc(t.x, t.y, t.ht * .8, 0, TAU); c.fill(); }
      c.globalAlpha = 1;
    }
    // flash rings (additive, so they read as light)
    c.globalCompositeOperation = 'lighter';
    for (const f of S.fx) {
      const k = (now - f.t) / (f.big ? 1 : T_RING); if (k < 0 || k > 1) continue;
      if (f.big) { c.globalAlpha = (1 - k) * .7; c.strokeStyle = f.c; c.lineWidth = 14 * (1 - k) + 1; c.beginPath(); c.arc(f.x, f.y, 60 + k * 500, 0, TAU); c.stroke(); continue; }
      // split flash: soft glow disc + expanding ring
      c.globalAlpha = (1 - k) * .45; c.fillStyle = f.c; c.beginPath(); c.arc(f.x, f.y, f.r * (1.5 + 2.5 * Math.sqrt(k)), 0, TAU); c.fill();
      c.globalAlpha = 1 - k; c.strokeStyle = '#fff'; c.lineWidth = 7 * (1 - k) + 1.5;
      c.beginPath(); c.arc(f.x, f.y, f.r * (1.4 + k * 5), 0, TAU); c.stroke();
    }
    c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1;
    drawParts(c, S);
    for (const b of S.balls) trail(c, b);
    for (const b of S.balls) {
      const k = (now - b.born) / T_POP;
      if (k >= 0 && k < 1) {
        const r0 = b.r; b.r = r0 * (1 + .55 * (1 - k)); drawBall(c, b, p.glow); b.r = r0;
        c.globalAlpha = (1 - k) * .85; c.fillStyle = '#fff'; c.beginPath(); c.arc(b.x, b.y, r0 * (1 + .55 * (1 - k)), 0, TAU); c.fill(); c.globalAlpha = 1;
      } else drawBall(c, b, p.glow);
    }
    c.globalAlpha = 1;
  },
  randomize(card, rng) {
    const pick = a => a[Math.floor(rng() * a.length)], R = (a, b) => a + (b - a) * rng(), I = (a, b) => Math.floor(R(a, b + 1));
    const r10 = v => Math.round(v / 10) * 10;
    const shape = rng() < .35 ? card.def.shape : pick(['c', 'c', 'half', 'double', 'bars', 'cross']);
    const bar = shape === 'bars' || shape === 'cross';
    const n = pick([2, 2, 3, 3, 4]);
    const layout = n === 2 ? pick(['axis', 'axis', 'vaxis', 'ring']) : pick(['axis', 'vaxis', 'ring', 'ring']);
    const ballR = I(7, 16);
    const pinch = bar ? Math.round(R(1.5, 2.6) * ballR) : rng() < .6 ? -I(15, 90) : Math.round(R(2.6, 4) * ballR);
    const rule = bar ? pick(['squeeze', 'squeeze', 'bounce']) : pick(['squeeze', 'squeeze', 'enter', 'bounce']);
    const collide = rng() < .35;
    return {
      n, layout, shape, trapR: 2 * I(50, 100), pinch, th: I(6, 16), gap: I(60, 140),
      spinMode: pick(['counter', 'counter', 'same', 'pulse', 'swing']), spin: Math.round((bar ? R(2.2, 3.6) : R(.8, 2.6)) * 20) / 20,
      rule, split: pick([2, 2, 2, 3]), cool: Math.round(R(.25, .8) * 20) / 20,
      colorMode: pick(['gen', 'gen', 'rand', 'trap']),
      shrink: rng() < .5 ? 0 : Math.round(R(.03, .12) * 100) / 100, ballR, start: pick([1, 1, 2]),
      grav: rng() < .25 ? 0 : r10(R(300, collide ? 700 : 1400)), kick: r10(R(collide ? 700 : 500, 950)), maxBalls: pick([120, 150, 200, 250, 300]),
      finale: pick(['open', 'pop', 'swirl']), collide, palette: pick(palOpts.map(o => o[0])), glow: rng() < .7,
      trail: pick(['0', '0', '10']),
    };
  },
};

const BASE = { n: 2, layout: 'axis', shape: 'c', trapR: 160, pinch: -36, th: 10, gap: 100, spinMode: 'counter', spin: 1.4, rule: 'squeeze',
  split: 2, cool: .45, colorMode: 'gen', shrink: 0, ballR: 11, start: 1, grav: 900, kick: 750, maxBalls: 250,
  finale: 'open', collide: false, palette: 'candy', glow: true, trail: '0' };

Z.register('traps', E, [
  { id: 'traps', title: 'Ловушки размножают шарики', name: 'Ловушки-размножители',
    desc: 'Две ловушки на общей оси крутятся навстречу; шарик, зажатый между ними, размножается.', def: { ...BASE } },
  { id: 'trapsrollers', title: 'Валики дробят шарики', name: 'Валики-дробилки',
    desc: 'Три крестовины крутятся навстречу, как валики; шарик, зажатый между ними, делится надвое и уменьшается.',
    def: { ...BASE, n: 3, shape: 'cross', trapR: 140, pinch: 20, th: 12, spin: 3.2, cool: .35, shrink: .06, ballR: 13, grav: 400, kick: 700,
      maxBalls: 200, finale: 'pop', collide: false, palette: 'sunset'} },
  { id: 'trapsring', title: 'Влетел в ловушку — размножился', name: 'Четыре ловушки по кругу',
    desc: 'Четыре полукольца по кругу качаются навстречу; каждый влёт внутрь ловушки даёт новый шарик цвета ловушки.',
    def: { ...BASE, n: 4, layout: 'ring', shape: 'half', trapR: 150, pinch: 30, th: 9, spinMode: 'swing', spin: 1.2, rule: 'enter', cool: .3,
      colorMode: 'trap', ballR: 10, grav: 0, kick: 650, maxBalls: 300, finale: 'swirl', palette: 'rainbow' } },
  { id: 'trapsbounce', title: 'Каждый отскок внутри утраивает', name: 'Отскок утраивает',
    desc: 'Три двойные дуги на вертикальной оси; каждый отскок внутри ловушки делит шарик на три, и они мельчают.',
    def: { ...BASE, n: 3, layout: 'vaxis', shape: 'double', trapR: 150, pinch: -30, th: 8, gap: 80, spinMode: 'pulse', spin: 1.6, rule: 'bounce',
      split: 3, cool: .7, shrink: .1, ballR: 14, grav: 500, kick: 650, maxBalls: 300, finale: 'pop', palette: 'ice' } },
]);
})(globalThis.Z);
