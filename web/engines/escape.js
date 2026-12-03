/* Mode: escape from rings (Побег из колец, Неоновые кольца). */
(function (Z) {
'use strict';
const { W, H, CX, CY, TAU, D, ARENA, rnd, rr, wrap, clamp, pal, palOpts, reflect, kick, wallIn, pointHit, segHit, arcHit, collideAll,
  ball, burst, drawParts, trail, drawBall, strokeArc, shape, R_, S_, C_, TRAIL } = Z;

const E = {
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

Z.register('escape', E, [
  { id: 'escape', title: 'Сможет ли шарик выбраться?', name: 'Побег из колец', desc: 'Шарик пробивает кольца по одному, кольцо осыпается.',
    def: { rings: 12, outerR: 480, innerR: 90, th: 14, gap: 38, gaps: 1, shift: 14, spin: 1, alt: false, ballR: 20, balls: 1, grav: 900, kick: 950, action: 'shatter', maxBalls: 100, palette: 'sunset', glow: false, trail: '10' } },
  { id: 'neon', title: 'Сколько колец он пробьёт?', name: 'Неоновые кольца', desc: 'Много тонких колец со сдвигом в спираль, шарик выбирается через просветы.',
    def: { rings: 26, outerR: 500, innerR: 70, th: 6, gap: 26, gaps: 1, shift: 9, spin: .7, alt: true, ballR: 11, balls: 1, grav: 1100, kick: 1000, action: 'shatter', maxBalls: 100, palette: 'lime', glow: true, trail: '36' } },
]);
})(globalThis.Z);
