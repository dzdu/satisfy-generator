/* Mode: cascade multiplier (Каскад-множитель).
   Concentric rotating rings with gaps. A ball that passes OUTWARD through a gap multiplies (×2, ×3 or by the gate label).
   Rules that keep the count honest:
   - b.L = index of the ring the ball is inside; it only ever grows, so a ball multiplies at most once per ring.
   - Rings already passed are one-way solid walls (from outside), so balls never fall back inward and re-count.
   - Clones are spawned side by side (tangential offset 2.3r) with fanned velocities, so they separate at once.
   - Drawing is batched by colour (one path per generation colour) so 800 balls stay at 60 fps. */
(function (Z) {
'use strict';
const { CX, CY, TAU, D, rnd, rr, wrap, clamp, pal, palOpts, reflect, kick, wallIn, pointHit, collideAll, R_, S_, C_, TRAIL } = Z;

const RW = 480;                    // outer wall radius (y ≈ 530…1490)
const VMAX = 2200;                 // speed clamp: < ring band per 1/240 s step, so nothing tunnels
// No text on the canvas: a gate shows its strength by colour, by the size of its end caps and by pips
// (one dot per ball that comes out: 2 dots = ×2, 3 dots = ×3, 6 dots = +5).
const GATE = {
  x2: { add: 1, col: '#62ff9a', cap: 2.5 },
  x3: { add: 2, col: '#ffb54a', cap: 4 },
  p5: { add: 5, col: '#5fd8ff', cap: 5.5 },
};
const MODES = [['x2', '×2 на каждом кольце'], ['x3', '×3 на каждом кольце'], ['gates', 'Ворота: ×2 / ×3 / +5 / пусто']];

// After a wall bounce make sure the ball leaves the wall at ≥ ~25°, so nothing skates around an annulus forever.
// Also jitter the bounce a little: reflections off concentric circles conserve angular momentum, and without
// this a ball can co-rotate with its ring for many seconds, never meeting a gap.
function unskate(b, nx, ny) {
  const j = rr(-.2, .2), cj = Math.cos(j), sj = Math.sin(j), vx = b.vx * cj - b.vy * sj; b.vy = b.vx * sj + b.vy * cj; b.vx = vx;
  const s = Math.hypot(b.vx, b.vy), vn = b.vx * nx + b.vy * ny, m = .42 * s;
  if (vn >= m || s < 1) return;
  const tx = -ny, ty = nx, vt = b.vx * tx + b.vy * ty, st = Math.sqrt(s * s - m * m) * (vt < 0 ? -1 : 1);
  b.vx = nx * m + tx * st; b.vy = ny * m + ty * st;
}
function pushOut(b, R, e) {          // one-way wall: ball centre must stay at distance ≥ R
  const dx = b.x - CX, dy = b.y - CY, d = Math.hypot(dx, dy) || 1e-6;
  if (d >= R) return false;
  const ux = dx / d, uy = dy / d; b.x = CX + ux * R; b.y = CY + uy * R;
  const hit = reflect(b, ux, uy, e); if (hit) unskate(b, ux, uy); return hit;
}
// Ball inside a gapped ring. Returns 1 on a hit.
function ringIn(b, R, ht, rot, gaps, e, pull) {
  const dx = b.x - CX, dy = b.y - CY, d = Math.hypot(dx, dy) || 1e-6;
  if (Math.abs(d - R) > ht + b.r) return 0;
  const a = Math.atan2(dy, dx) - rot;
  for (const g of gaps) if (Math.abs(wrap(a - g.c)) < g.h) {
    let hit = 0;
    b.vx += dx / d * pull; b.vy += dy / d * pull;          // gentle suction through the gap: no ball can skim past it forever
    let ea = g.c - g.h + rot; if (pointHit(b, CX + Math.cos(ea) * R, CY + Math.sin(ea) * R, ht, e)) hit = 1;
    ea = g.c + g.h + rot; if (pointHit(b, CX + Math.cos(ea) * R, CY + Math.sin(ea) * R, ht, e)) hit = 1;
    return hit;
  }
  const ux = dx / d, uy = dy / d;
  if (d < R) { const td = R - ht - b.r; b.x = CX + ux * td; b.y = CY + uy * td; if (reflect(b, -ux, -uy, e)) { unskate(b, -ux, -uy); return 1; } return 0; }
  const td = R + ht + b.r; b.x = CX + ux * td; b.y = CY + uy * td;   // centre already past the middle (came through the gap): let it out
  return reflect(b, ux, uy, e) ? 1 : 0;
}
function sepGroup(B) {                 // pairwise elastic push-apart for a handful of balls
  for (let i = 0; i < B.length; i++) for (let j = i + 1; j < B.length; j++) {
    const b = B[i], o = B[j], dx = o.x - b.x, dy = o.y - b.y, d = Math.hypot(dx, dy), mm = (b.r + o.r) * 1.15;
    if (d >= mm || d < 1e-6) continue;
    const nx = dx / d, ny = dy / d, ov = (mm - d) / 2; b.x -= nx * ov; b.y -= ny * ov; o.x += nx * ov; o.y += ny * ov;
    const vn = (o.vx - b.vx) * nx + (o.vy - b.vy) * ny; if (vn < 0) { b.vx += vn * nx; b.vy += vn * ny; o.vx -= vn * nx; o.vy -= vn * ny; }
  }
}
const plural = N => N % 10 === 1 && N % 100 !== 11 ? 'шарик' : (N % 10 >= 2 && N % 10 <= 4 && (N % 100 < 10 || N % 100 >= 20)) ? 'шарика' : 'шариков';

const E = {
  params: [
    S_('mode', 'Множитель', MODES),
    R_('rings', 'Колец', 1, 16, 1), R_('outerR', 'Внешний радиус', 200, 430, 5), R_('innerR', 'Внутренний радиус', 40, 200, 5),
    R_('th', 'Толщина кольца', 4, 24, 1), R_('gap', 'Размер прохода, °', 14, 90, 1), R_('gaps', 'Проходов в кольце', 1, 4, 1),
    R_('shift', 'Сдвиг проходов (спираль), °', 0, 60, 1), R_('spin', 'Скорость вращения', 0, 3, .05), C_('alt', 'Соседние кольца крутятся навстречу'),
    R_('breath', 'Кольца дышат (сжатие/расширение)', 0, .15, .01),
    R_('ballR', 'Размер шарика', 4, 30, 1), R_('balls', 'Шариков в начале', 1, 4, 1), R_('grav', 'Гравитация', 0, 2000, 10),
    R_('kick', 'Минимальная скорость отскока', 0, 1500, 10),
    C_('collide', 'Шарики сталкиваются'), C_('pop', 'Пройденные кольца лопаются'), C_('labels', 'Точки-множители на проходах'),
    R_('maxBalls', 'Максимум шариков', 10, 800, 10), S_('palette', 'Палитра', palOpts), C_('glow', 'Неоновое свечение'), TRAIL,
  ],
  init(S, p) {
    const n = Math.max(1, p.rings | 0), s0 = 1 - p.breath, s1 = 1 + p.breath;
    const fMax = p.mode === 'x3' ? 3 : p.mode === 'gates' ? (p.gaps > 1 ? 4 : 3) : 2;   // size balls for the count that can really appear
    const cap = Math.max(1, Math.min(p.maxBalls, p.balls * fMax ** n));
    const rT = Math.min(p.ballR, 7);
    let th = p.th, ir, or, sp;
    for (let k = 0; k < 40; k++) {     // shrink thickness / inner radius until every annulus fits a ball
      const ht = th / 2, spMin = (th + 16) / s0;
      or = Math.min(p.outerR, (RW - 30 - ht) / s1, (Math.sqrt(Math.max(0, RW * RW - cap * rT * rT / .4)) - ht) / s1);   // leave room outside for every ball
      ir = Math.max(ht + 26, Math.min(p.innerR, or - (n - 1) * spMin));
      sp = n > 1 ? (or - ir) / (n - 1) : 0;
      if (n === 1 || sp >= spMin || th <= 4) break;
      th = Math.max(4, th - 1);
    }
    const ht = th / 2, outer = or * s1 + ht;
    let br = Math.min(p.ballR, ir * s0 - ht - 4, Math.sqrt(.4 * (RW * RW - outer * outer) / cap), (RW - outer) / 2 - 3);
    if (n > 1) br = Math.min(br, (sp * s0 - th) / 2 - 3);
    br = Math.max(3.5, br);
    S.th = th; S.ht = ht; S.br = br; S.n = n; S.sc = 1; S.rings = []; S.nid = 0; S.ev = []; S.pops = []; S.grp = [];
    S.minL = 0; S.end = 0; S.flash = 0; S.bump = -9; S.bumpC = '#fff';
    S.gcol = { ...Object.fromEntries(Object.entries(GATE).map(([k, v]) => [k, v.col])), ...(p.mode === 'x2' ? { x2: '#ffffff' } : {}) }; S.capHit = false;
    for (let i = 0; i < n; i++) {
      const R0 = ir + sp * i, gaps = [], k = p.gaps;
      const hMin = (1.5 * br + ht) / (R0 * s0), hMax = TAU / k * .38;
      const h = clamp(p.gap * D / 2, Math.min(hMin, hMax), hMax);
      const kinds = [];
      for (let j = 0; j < k; j++) {
        if (p.mode === 'x3') kinds.push('x3'); else if (p.mode !== 'gates') kinds.push('x2');
        else if (j === 0) kinds.push(rnd() < .55 ? 'x2' : 'x3');
        else { const u = rnd(), blank = kinds.includes(null); kinds.push(u < .38 && !blank ? null : u < .66 ? 'x2' : u < .88 ? 'x3' : 'p5'); }
      }
      if (p.mode === 'gates') for (let j = k - 1; j > 0; j--) { const q = (rnd() * (j + 1)) | 0; [kinds[j], kinds[q]] = [kinds[q], kinds[j]]; }
      for (let j = 0; j < k; j++) gaps.push({ c: i * p.shift * D + j * TAU / k - Math.PI / 2 + (p.shift ? 0 : rr(-.6, .6)), h, g: kinds[j] });
      S.rings.push({ R0, R: R0, rot: 0, w: p.spin * (p.alt && i % 2 ? -1 : 1) * (1 + i * .04), gaps, alive: true, fl: 0,
        c: pal(p.palette, n > 1 ? i / (n - 1) : .5) });
    }
    for (let k = 0; k < p.balls; k++) {
      const a = rnd() * TAU, o = p.balls > 1 ? br * 1.3 : 0;
      S.balls.push({ x: CX + Math.cos(a) * o, y: CY + Math.sin(a) * o, r: br, vx: Math.cos(a) * 300, vy: Math.sin(a) * 300 - 200, c: '#fbf7ee', tr: [], L: 0, id: S.nid++ });
    }
    S.n0 = S.balls.length;
  },
  ballCol(S, p, L) { return L === 0 ? '#fbf7ee' : S.rings[L - 1].c; },
  finish(S, p) {
    if (S.end) return; S.end = S.t; S.flash = 1; S.sfx(15, .8);
    for (const b of S.balls) {            // final blast: every ball is flung outward
      const dx = b.x - CX, dy = b.y - CY, d = Math.hypot(dx, dy) || 1, s = rr(500, 900);
      b.vx += dx / d * s; b.vy += dy / d * s - 300;
    }
    for (const r of S.rings) if (r.alive) { r.alive = false; this.shatter(S, p, r, 3); }
  },
  shatter(S, p, r, per) {
    const k = clamp(Math.round(r.R / 16), 10, 34);
    for (let i = 0; i < k; i++) {
      if (S.parts.length > 1600) return;
      const a = i / k * TAU, la = a - r.rot;
      if (r.gaps.some(g => Math.abs(wrap(la - g.c)) < g.h)) continue;
      const x = CX + Math.cos(a) * r.R, y = CY + Math.sin(a) * r.R;
      for (let q = 0; q < per; q++) { const s = rr(120, 520); S.parts.push({ x: x + rr(-5, 5), y: y + rr(-5, 5), vx: Math.cos(a) * s + rr(-140, 140), vy: Math.sin(a) * s + rr(-260, 40), c: r.c, s: Math.max(4, S.th * rr(.6, 1.1)), l: rr(.8, 1.6), m: 1.6 }); }
    }
  },
  step(S, p, h) {
    const n = S.n, ht = S.ht, add = [], t = S.t;
    S.sc = p.breath ? 1 + p.breath * Math.sin(t * TAU / 3.2) : 1;
    for (const r of S.rings) { r.rot += r.w * h; r.R = r.R0 * S.sc; if (r.fl > 0) r.fl = Math.max(0, r.fl - h * 4); }
    if (S.flash > 0) S.flash = Math.max(0, S.flash - h * 1.6);
    const ended = !!S.end, inner0 = p.pop ? S.minL : 0;
    if (p.collide && S.balls.length > 1) collideAll(S.balls, .85);
    if (S.grp.length) {                // fresh siblings repel each other for .35 s (slightly beyond contact) so clones never sit on top of each other
      while (S.grp.length && t - S.grp[0].t > .35) S.grp.shift();
      for (const g of S.grp) sepGroup(g.bs);
    }
    for (let bi = 0, nb = S.balls.length; bi < nb; bi++) {
      const b = S.balls[bi];
      b.vy += p.grav * h;
      const sp = Math.hypot(b.vx, b.vy); if (sp > VMAX) { b.vx *= VMAX / sp; b.vy *= VMAX / sp; }
      b.x += b.vx * h; b.y += b.vy * h;
      let hit = 0;
      if (!ended) {
        const L = b.L;
        if (L > 0 && L - 1 >= inner0 && pushOut(b, S.rings[L - 1].R + ht + b.r, 1)) hit = 1;
        if (L < n) {
          const r = S.rings[L];
          if (ringIn(b, r.R, ht, r.rot, r.gaps, 1, 2600 * h)) { hit = 1; S.sfx(Math.round(L / n * 10), .1); }
          const dx = b.x - CX, dy = b.y - CY, d = Math.hypot(dx, dy);
          if (d >= r.R + ht + b.r - .01) this.pass(S, p, b, r, L, d, dx, dy, add);
        }
      }
      if (wallIn(b, CX, CY, RW, 1)) hit = 1;
      if (hit) kick(b, p.kick);
    }
    if (add.length) for (const c of add) S.balls.push(c);
    if (!ended) {
      let m = n; for (const b of S.balls) if (b.L < m) m = b.L;
      if (p.pop) for (let i = S.minL; i < m; i++) { const r = S.rings[i]; if (r.alive) { r.alive = false; this.shatter(S, p, r, 2); S.sfx(12, .4); } }
      S.minL = m;
      if (m >= n || S.capHit || t > 70) this.finish(S, p);
    }
    if (S.pops.length && t - S.pops[0].t > .45) S.pops.shift();
  },
  pass(S, p, b, r, L, d, dx, dy, add) {
    const ux = dx / d, uy = dy / d, a = Math.atan2(dy, dx) - r.rot;
    let g = r.gaps[0], best = 9; for (const q of r.gaps) { const e = Math.abs(wrap(a - q.c)); if (e < best) { best = e; g = q; } }
    b.L = L + 1; b.c = b.tc = this.ballCol(S, p, b.L);
    const kind = g.g && GATE[g.g], want = kind ? kind.add : 0;
    const room = Math.max(0, p.maxBalls - S.balls.length - add.length), k = Math.min(want, room);
    if (want > room) S.capHit = true;
    const ev = { id: b.id, ring: L, want, add: k, ids: [b.id], t: S.t }; S.ev.push(ev);
    r.fl = 1; g.fl = S.t;
    if (!kind) { S.sfx(4 + Math.round(L / S.n * 8), .2); return; }
    // parent + k clones side by side along the tangent; velocities fanned around the outward-biased direction
    const tot = k + 1, tx = -uy, ty = ux, v = Math.hypot(b.vx, b.vy) || 1, s = Math.max(v, 520);
    let bx = b.vx / v + ux * .8, by = b.vy / v + uy * .8; const bl = Math.hypot(bx, by) || 1; bx /= bl; by /= bl;
    const ba = Math.atan2(by, bx), fan = Math.min(.5, 1.3 / tot);
    const Rmin = r.R + S.ht + b.r + .5, Rmax = Math.max(Rmin, L + 1 < S.n ? S.rings[L + 1].R - S.ht - b.r - 1 : RW - b.r - 1);
    const x0 = b.x, y0 = b.y, grp = [b];
    for (let j = 0; j < tot; j++) {
      const o = j - (tot - 1) / 2, q = j === 0 ? b : { r: b.r, c: b.c, tc: b.c, tr: [], L: b.L, id: S.nid++ };
      const x = x0 + tx * o * b.r * 2.3, y = y0 + ty * o * b.r * 2.3, dd = Math.hypot(x - CX, y - CY) || 1, rd = clamp(dd, Rmin, Rmax);
      q.x = CX + (x - CX) * rd / dd; q.y = CY + (y - CY) * rd / dd;
      const va = ba + o * fan; q.vx = Math.cos(va) * s; q.vy = Math.sin(va) * s;
      if (j) { add.push(q); ev.ids.push(q.id); grp.push(q); }
    }
    if (S.grp.length < 400) S.grp.push({ t: S.t, bs: grp });
    const t = S.t;
    S.bump = t; S.bumpC = b.c;
    if (S.pops.length < 70) S.pops.push({ x: x0, y: y0, t, c: S.gcol[g.g], r: b.r * (1.2 + .4 * tot) });
    if (S.parts.length < 900) Z.burst(S, x0, y0, 3 + 2 * k, S.gcol[g.g], 320, 6, .45);
    S.sfx(5 + Math.round(L / S.n * 10), .3);
  },
  done(S) { return !!S.end; },
  count(S) { return S.end ? `Итого: ${S.balls.length} ${plural(S.balls.length)}` : `Шариков: ${S.balls.length}`; },
  draw(c, S, p) {
    const t = S.t, n = S.n, ht = S.ht;
    c.lineCap = 'round'; c.lineJoin = 'round';
    c.strokeStyle = 'rgba(255,255,255,.16)'; c.lineWidth = 4; c.beginPath(); c.arc(CX, CY, RW + 2, 0, TAU); c.stroke();
    // rings: one arc per solid segment between consecutive gaps
    for (const r of S.rings) {
      if (!r.alive) continue; const k = r.gaps.length, gs = r.gs || (r.gs = r.gaps.slice().sort((a, b) => a.c - b.c));
      for (let j = 0; j < k; j++) {
        const g = gs[j], nx = gs[(j + 1) % k], to = j + 1 < k ? nx.c - nx.h : nx.c - nx.h + TAU;
        const a0 = g.c + g.h + r.rot, a1 = to + r.rot;
        if (p.glow) { c.globalAlpha = .2; c.strokeStyle = r.c; c.lineWidth = S.th * 3; c.beginPath(); c.arc(CX, CY, r.R, a0, a1); c.stroke(); c.globalAlpha = 1; }
        c.strokeStyle = r.c; c.lineWidth = S.th; c.beginPath(); c.arc(CX, CY, r.R, a0, a1); c.stroke();
        if (r.fl > 0) { c.globalAlpha = r.fl * .7; c.strokeStyle = '#fff'; c.beginPath(); c.arc(CX, CY, r.R, a0, a1); c.stroke(); c.globalAlpha = 1; }
      }
    }
    // soft core glow that pulses with every multiplication
    const bump = Math.exp(-(t - S.bump) * 8), ir = S.rings[0].R - ht;
    if (!S.end && bump > .03) {
      const gr = c.createRadialGradient(CX, CY, 0, CX, CY, ir * .9); gr.addColorStop(0, S.bumpC); gr.addColorStop(1, 'rgba(0,0,0,0)');
      c.globalAlpha = .22 * bump; c.fillStyle = gr; c.beginPath(); c.arc(CX, CY, ir * .9, 0, TAU); c.fill(); c.globalAlpha = 1;
    }
    // gates: coloured end caps sized by strength, a faint membrane across the gap and one pip per ball that comes out
    if (!S.end) {
      for (let i = 0; i < n; i++) {
        const r = S.rings[i]; if (!r.alive) continue;
        for (const g of r.gaps) {
          const a = g.c + r.rot, G = g.g && GATE[g.g], fl = g.fl ? Math.max(0, 1 - (t - g.fl) * 4) : 0;
          c.fillStyle = G ? S.gcol[g.g] : 'rgba(255,255,255,.28)';
          const cr = G ? ht + G.cap + 3 * fl : ht * .6 + 1;
          c.beginPath();
          for (const s of [-1, 1]) { const e = a + s * g.h, x = CX + Math.cos(e) * r.R, y = CY + Math.sin(e) * r.R; c.moveTo(x + cr, y); c.arc(x, y, cr, 0, TAU); }
          c.fill();
          if (!G || !p.labels) continue;
          const pips = G.add + 1, span = g.h * 2 - (2 * (ht + G.cap) + 6) / r.R;
          c.strokeStyle = S.gcol[g.g]; c.globalAlpha = .22 + .5 * fl; c.lineWidth = Math.max(2, S.th * .35);
          c.beginPath(); c.arc(CX, CY, r.R, a - g.h, a + g.h); c.stroke(); c.globalAlpha = 1;
          if (span <= 0) continue;
          const pr = Math.min(Math.max(4, ht * .9 + 2), span * r.R / pips * .4) * (1 + .5 * fl);
          c.beginPath();
          for (let q = 0; q < pips; q++) { const e = a - span / 2 + span * (pips > 1 ? q / (pips - 1) : .5), x = CX + Math.cos(e) * r.R, y = CY + Math.sin(e) * r.R; c.moveTo(x + pr, y); c.arc(x, y, pr, 0, TAU); }
          c.fill();
        }
      }
    }
    const N = S.balls.length;
    Z.drawParts(c, S);
    for (const q of S.pops) { const k = (t - q.t) / .45; c.globalAlpha = Math.max(0, 1 - k); c.strokeStyle = q.c; c.lineWidth = 4 * (1 - k) + 1; c.beginPath(); c.arc(q.x, q.y, q.r * (1 + 2 * k), 0, TAU); c.stroke(); }
    c.globalAlpha = 1;
    // balls, batched by generation colour
    const groups = new Map(); for (const b of S.balls) { let a = groups.get(b.c); if (!a) groups.set(b.c, a = []); a.push(b); }
    const tl = +p.trail || 0, many = N > 350;
    if (tl) {
      c.lineWidth = S.br * 1.2; c.globalAlpha = many ? .22 : .35;
      for (const [col, a] of groups) {
        c.strokeStyle = col; c.beginPath();
        for (const b of a) { const tr = b.tr; if (tr.length < 2) continue; c.moveTo(tr[0][0], tr[0][1]); for (let i = 1; i < tr.length; i += many ? 2 : 1) c.lineTo(tr[i][0], tr[i][1]); c.lineTo(b.x, b.y); }
        c.stroke();
      }
      c.globalAlpha = 1;
    }
    for (const [col, a] of groups) {
      c.fillStyle = col;
      if (p.glow) { c.globalAlpha = .22; c.beginPath(); for (const b of a) { c.moveTo(b.x + b.r * 1.8, b.y); c.arc(b.x, b.y, b.r * 1.8, 0, TAU); } c.fill(); c.globalAlpha = 1; }
      c.beginPath(); for (const b of a) { c.moveTo(b.x + b.r, b.y); c.arc(b.x, b.y, b.r, 0, TAU); } c.fill();
    }
    if (S.br >= 6) { c.fillStyle = 'rgba(255,255,255,.5)'; c.beginPath(); for (const b of S.balls) { const x = b.x - b.r * .32, y = b.y - b.r * .32; c.moveTo(x + b.r * .34, y); c.arc(x, y, b.r * .34, 0, TAU); } c.fill(); }
    // ending: white flash, shockwave rings from the centre, balls glint
    if (S.end) {
      const e = t - S.end;
      if (S.flash > 0) { c.globalAlpha = S.flash * .4; c.fillStyle = '#fff'; c.fillRect(0, 0, Z.W, Z.H); c.globalAlpha = 1; }
      for (let q = 0; q < 3; q++) {
        const k = (e - q * .12) / .9; if (k <= 0 || k >= 1) continue;
        c.globalAlpha = 1 - k; c.strokeStyle = q === 1 ? this.ballCol(S, p, n) : '#fff'; c.lineWidth = 18 * (1 - k) + 2;
        c.beginPath(); c.arc(CX, CY, 40 + k * (RW - 30), 0, TAU); c.stroke();
      }
      const gl = Math.max(0, 1 - e * 1.5);
      if (gl > 0) { c.globalAlpha = gl * .8; c.fillStyle = '#fff'; c.beginPath(); for (const b of S.balls) { c.moveTo(b.x + b.r, b.y); c.arc(b.x, b.y, b.r, 0, TAU); } c.fill(); }
      c.globalAlpha = 1;
    }
  },
  // Every card keeps its theme (mode / pop / spiral) and varies the rest within ranges that always finish in ~5–25 s.
  randomize(card, rng) {
    const R = (a, b) => a + (b - a) * rng(), I = (a, b) => Math.floor(R(a, b + 1)), pick = a => a[Math.floor(rng() * a.length)];
    const id = card.id;
    const mode = id === 'cascadegates' ? 'gates' : id === 'cascadetriple' ? 'x3' : id === 'cascade' ? pick(['x2', 'x2', 'x3', 'gates']) : 'x2';
    const spiral = id === 'cascadespiral', pop = id === 'cascadepop' || (id === 'cascade' && rng() < .25);
    const balls = rng() < .7 ? 1 : I(2, 3);
    let rings = mode === 'x3' ? I(4, 6) : mode === 'gates' ? I(4, 7) : spiral ? I(7, 10) : I(5, 8);
    if (mode !== 'gates') while (rings > 4 && balls * (mode === 'x3' ? 3 : 2) ** (rings - 1) > 800) rings--;   // ending should be reached by passing, often by the cap
    const maxBalls = mode === 'gates' ? pick([400, 600, 800]) : pick([200, 300, 500, 800]);
    const gaps = mode === 'gates' ? I(2, 4) : spiral ? I(2, 3) : I(1, 3);
    const th = spiral ? I(4, 7) : I(7, 16);
    return {
      ...card.def, mode, rings, maxBalls, gaps, balls, th, pop,
      outerR: Math.round(R(340, 410) / 5) * 5, innerR: Math.round(R(rings > 7 ? 70 : 80, rings > 7 ? 95 : 120) / 5) * 5,
      gap: gaps > 2 ? I(32, 46) : gaps > 1 ? I(42, 58) : I(52, 70),
      shift: spiral ? I(8, 22) : pick([0, I(10, 30), I(25, 45)]),
      spin: +R(1, 1.9).toFixed(2), alt: spiral ? false : rng() < .55, breath: pop || rng() < .25 ? +R(.04, .1).toFixed(2) : 0,
      ballR: I(9, 16), grav: I(6, 10) * 100, kick: I(6, 9) * 100,
      collide: mode === 'x3' ? rng() < .7 : rng() < .4, labels: true,
      palette: pick(palOpts.map(o => o[0])), glow: rng() < .75, trail: pick(['0', '0', '0', '10']),
    };
  },
};

const base = { mode: 'x2', rings: 8, outerR: 400, innerR: 95, th: 10, gap: 50, gaps: 2, shift: 18, spin: 1.5, alt: true, breath: 0, ballR: 12, balls: 1,
  grav: 800, kick: 750, collide: false, pop: false, labels: true, maxBalls: 500, palette: 'rainbow', glow: true, trail: '0' };
Z.register('cascade', E, [
  { id: 'cascade', title: 'Сколько шариков будет в конце?', name: 'Каскад-множитель', desc: 'Каждое пройденное кольцо удваивает шарик. Сколько их будет к краю?', def: { ...base } },
  { id: 'cascadegates', title: 'Какие ворота выпадут?', name: 'Ворота ×2 ×3', desc: 'В кольцах разные проходы: ×2, ×3, +5 и пустые. Итог каждый раз другой.',
    def: { ...base, mode: 'gates', rings: 6, outerR: 380, innerR: 110, th: 12, gap: 34, gaps: 3, shift: 25, spin: .8, ballR: 11, maxBalls: 800, palette: 'sunset', trail: '0' } },
  { id: 'cascadetriple', title: 'Каждое кольцо утраивает шарики', name: 'Тройной каскад', desc: 'Каждое кольцо утраивает шарики, а шарики толкаются друг с другом.',
    def: { ...base, mode: 'x3', rings: 6, outerR: 350, innerR: 90, th: 9, gap: 50, gaps: 2, shift: 30, spin: 1.3, ballR: 10, maxBalls: 800, collide: true, palette: 'ice', trail: '0', grav: 900 } },
  { id: 'cascadepop', title: 'Кольца лопаются за шариками', name: 'Лопающийся каскад', desc: 'Дышащие кольца ×2, а пройденные всеми кольца разлетаются на осколки.',
    def: { ...base, rings: 6, balls: 2, outerR: 390, innerR: 85, th: 14, gap: 54, gaps: 2, shift: 40, spin: 1.5, alt: false, breath: .08, ballR: 13, maxBalls: 300, pop: true, collide: true, palette: 'candy', trail: '0', grav: 700 } },
  { id: 'cascadespiral', title: 'Спираль удвоения', name: 'Спиральный каскад', desc: 'Тонкие кольца с проходами, закрученными в спираль. ×2 на каждом.',
    def: { ...base, rings: 9, outerR: 410, innerR: 75, th: 6, gap: 40, gaps: 3, shift: 14, spin: .9, alt: false, ballR: 9, maxBalls: 600, palette: 'lime', trail: '0', grav: 600, kick: 650 } },
]);
})(globalThis.Z);
