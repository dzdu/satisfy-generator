/* smash: popping, bounce regulation, collisions and drawing helpers. */
import { ARENA, CX, CY, PAL, TAU, burst, clamp, rnd, rr } from '../../core/index.js';
import { SHAPES, PATTERNS, RACE_PAT, FX, TEAM, SPLITS, MAXV, MAXB } from './helpers.js';

/* ---------- popping ---------- */
export function pop(S, p, q, b) {
  if (!q.alive) return;
  q.alive = false;
  S.left--;
  S.tl[q.g]--;
  const a = S.grid[q.k],
    i = a.indexOf(q);
  if (i >= 0) {
    a[i] = a[a.length - 1];
    a.pop();
  }
  if (S.er.length < 6000) S.er.push(q);
  else if (S.L) S.L.full = true;
  if (b && S.race && b.team !== q.g) S.viol++;
  const col = S.cols[q.ci],
    c = p.cell,
    fx = p.popfx;
  if ((fx === 'fall' || fx === 'pile') && S.deb.length < 1400) {
    S.deb.push({ x: q.x, y: q.y, vx: (b ? b.vx * 0.12 : 0) + rr(-90, 90), vy: rr(-320, -60), ci: q.ci });
    if (c > 9) burst(S, q.x, q.y, 1, col, 260, c * 0.6, 0.5);
  } else if (fx === 'vanish') {
    S.van.push({ x: q.x, y: q.y, ci: q.ci, t: 0 });
    burst(S, q.x, q.y, c < 10 ? 1 : 2, col, 300, c * 0.5, 0.45);
  } else burst(S, q.x, q.y, c < 10 ? 2 : 4, col, 440, c * 0.9, 0.9);
  const done = S.total - S.left;
  S.sfx(Math.min(15, Math.floor((done / S.total) * 16)), 0.1);
  if (b) b.st = 0;
  if (p.chain > 0 && S.nb)
    for (const j of S.nb[q.i]) {
      const o = S.cells[j];
      if (o.alive && !o.q && rnd() < p.chain) {
        o.q = 1;
        S.chq.push([S.t + rr(0.035, 0.08), o]);
      }
    }
  if (S.race && S.tl[q.g] === 0) {
    S.rank.push(q.g);
    S.sfx(15, 0.3);
    for (const w of S.balls)
      if (w.team === q.g) {
        w.win = S.rank.length;
        burst(S, w.x, w.y, 40, '#ffd34d', 700, 9, 1.2);
      }
  }
  if (p.evolve === 'grow') {
    const f = S.race ? 1 - S.tl[q.g] / S.tt[q.g] : done / S.total;
    for (const w of S.balls) if (!S.race || w.team === q.g) w.r = S.wR + (S.maxR - S.wR) * f;
  } else if (p.evolve === 'split' && S.split < SPLITS.length && done / S.total >= SPLITS[S.split]) {
    S.split++;
    splitAll(S);
  }
  if (S.left === 0) finale(S);
}
export function splitAll(S) {
  const add = [];
  for (const b of S.balls) {
    if (!b.on || S.balls.length + add.length >= MAXB) continue;
    b.r = Math.max(8, b.r * 0.8);
    const s = Math.hypot(b.vx, b.vy) || 600,
      a = Math.atan2(b.vy, b.vx);
    const o = { ...b, tr: [], vx: Math.cos(a + 0.22) * s, vy: Math.sin(a + 0.22) * s, st: 0, sib: b };
    b.vx = Math.cos(a - 0.22) * s;
    b.vy = Math.sin(a - 0.22) * s;
    b.sib = o;
    b.hitT = o.hitT = S.t;
    add.push(o);
    burst(S, b.x, b.y, 14, b.tc, 500, 7, 0.7);
  }
  S.balls.push(...add);
  S.sfx(12, 0.25);
}
export function finale(S) {
  S.fin = S.t;
  S.sfx(15, 0.35);
  S.sfx(10, 0.3);
  for (const b of S.balls) burst(S, b.x, b.y, 50, b.tc, 900, 10, 1.4);
  for (let i = 0; i < 48; i++) {
    const a = (i / 48) * TAU;
    burst(S, CX + Math.cos(a) * ARENA, CY + Math.sin(a) * ARENA, 2, `hsl(${i * 7.5},95%,65%)`, 380, 8, 1.1);
  }
}
/* Speed regulation, applied only at the moment of a bounce (never mid-air). Total mechanical energy is nudged
   (max ±8% speed per bounce) toward the target so the ball neither dies nor runs away. There is no steering toward
   cells: the wrecker follows pure physics plus a small random spread. */
export function settle(S, b, p, g, nx, ny) {
  // target speed at arena-centre height; always enough energy to reach well above the centre
  const v0 = Math.max(clamp(+p.kick || 1300, 400, 2500), Math.sqrt(2 * g * 300 + 350 * 350));
  const s = Math.hypot(b.vx, b.vy) || 1;
  const need = clamp(Math.sqrt(Math.max(300 * 300, v0 * v0 + 2 * g * (b.y - CY))), 300, MAXV);
  const s2 = s + clamp(need - s, -0.08 * s, 0.08 * s);
  let dx = b.vx / s,
    dy = b.vy / s;
  // rough wall: a small random spread of the bounce angle breaks periodic orbits (no aiming at cells)
  const j = rr(-0.32, 0.32),
    cj = Math.cos(j),
    sj = Math.sin(j),
    jx = dx * cj - dy * sj,
    jy = dx * sj + dy * cj;
  if (jx * nx + jy * ny > 0.15) {
    dx = jx;
    dy = jy;
  }
  b.vx = dx * s2;
  b.vy = dy * s2;
}
export function clampIn(b) {
  const dx = b.x - CX,
    dy = b.y - CY,
    d = Math.hypot(dx, dy) || 1e-6;
  if (d + b.r > ARENA) {
    b.x = CX + (dx / d) * (ARENA - b.r);
    b.y = CY + (dy / d) * (ARENA - b.r);
  }
}
// elastic wrecker–wrecker collisions; freshly split siblings pass through each other until they separate
export function wreckerCollide(S) {
  const B = S.balls;
  for (let i = 0; i < B.length; i++)
    for (let j = i + 1; j < B.length; j++) {
      const a = B[i],
        o = B[j];
      if (!a.on || !o.on) continue;
      const dx = o.x - a.x,
        dy = o.y - a.y,
        d = Math.hypot(dx, dy),
        mm = a.r + o.r;
      if (d >= mm) {
        if (a.sib === o) a.sib = null;
        if (o.sib === a) o.sib = null;
        continue;
      }
      if (a.sib === o || o.sib === a || d < 1e-6) continue;
      const nx = dx / d,
        ny = dy / d,
        ov = (mm - d) / 2;
      a.x -= nx * ov;
      a.y -= ny * ov;
      o.x += nx * ov;
      o.y += ny * ov;
      clampIn(a);
      clampIn(o);
      const vn = (o.vx - a.vx) * nx + (o.vy - a.vy) * ny;
      if (vn < 0) {
        a.vx += vn * nx;
        a.vy += vn * ny;
        o.vx -= vn * nx;
        o.vy -= vn * ny;
      }
      a.hitT = o.hitT = a.wcT = o.wcT = S.t;
    }
}
export function candidate(card, rng) {
  const pick = (a) => a[Math.floor(rng() * a.length)],
    pk = (a) => pick(a)[0];
  const p = {
    cell: Math.round(8 + Math.pow(rng(), 1.4) * 13),
    shape: pk(SHAPES),
    pattern: pk(PATTERNS),
    bands: 3 + Math.floor(rng() * 8),
    palette: pick(Object.keys(PAL).filter((k) => k !== 'mono')),
    wreckers: rng() < 0.6 ? 1 : 2 + Math.floor(rng() * 3),
    wR: 20 + Math.floor(rng() * 26),
    mode: 'through',
    evolve: rng() < 0.5 ? 'none' : rng() < 0.5 ? 'grow' : 'split',
    race: false,
    chain: rng() < 0.3 ? Math.round((0.25 + rng() * 0.25) * 20) / 20 : 0,
    popfx: pk(FX),
    grav: 10 * Math.round(60 + rng() * 100),
    power: 10 * Math.round(3 + rng() * 12),
    kick: 10 * Math.round(100 + rng() * 60),
    trail: pick(['0', '10', '10', '36']),
  };
  const L = card.lock || {};
  if (L.race) {
    p.race = true;
    p.wreckers = 2 + Math.floor(rng() * 3);
    p.pattern = pick(RACE_PAT);
    p.wR = 20 + Math.floor(rng() * 16);
    p.cell = Math.max(p.cell, 9);
    if (p.evolve === 'split') p.evolve = 'none';
    p.shape = pick(['circle', 'circle', 'hex', 'square', 'heart']);
    p.chain = 0;
  }
  if (L.pattern) p.pattern = L.pattern;
  if (L.shape) p.shape = L.shape;
  if (L.chain) {
    p.chain = Math.round((0.35 + rng() * 0.2) * 20) / 20;
    p.pattern = pick(['random', 'random', 'checker', 'spiral', 'waves']);
  }
  if (L.evolve) p.evolve = L.evolve;
  if (!p.race && (p.evolve === 'split' || p.mode === 'through')) {
    p.wreckers = Math.min(p.wreckers, 2);
    p.wR = Math.min(p.wR, 34);
  }
  if (p.wreckers > 2) p.wR = Math.min(p.wR, 36);
  return p;
}
export function crown(c, x, y, s, place) {
  c.fillStyle = place === 1 ? '#ffd34d' : place === 2 ? '#d9dde6' : '#d08a4a';
  c.beginPath();
  c.moveTo(x - s, y);
  c.lineTo(x - s, y - s * 0.8);
  c.lineTo(x - s * 0.5, y - s * 0.35);
  c.lineTo(x, y - s);
  c.lineTo(x + s * 0.5, y - s * 0.35);
  c.lineTo(x + s, y - s * 0.8);
  c.lineTo(x + s, y);
  c.closePath();
  c.fill();
}
// Race progress without any text: one bar per colour shrinks as that colour is cleared; finishers get a crown.
export function teamBar(c, S) {
  const n = S.tl.length,
    sp = Math.min(220, 980 / n),
    bw = sp - 34,
    y = 1545;
  for (let k = 0; k < n; k++) {
    const x = CX + (k - (n - 1) / 2) * sp - bw / 2,
      pl = S.rank.indexOf(k),
      f = S.tt[k] ? S.tl[k] / S.tt[k] : 0;
    c.fillStyle = 'rgba(255,255,255,.12)';
    c.fillRect(x, y - 7, bw, 14);
    c.fillStyle = TEAM[k];
    c.fillRect(x, y - 7, bw * f, 14);
    if (pl >= 0) crown(c, x + bw / 2 + 16, y + 9, 16, pl + 1);
  }
}
