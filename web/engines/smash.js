/* Mode: smash a field of balls (Разбивашка). */
(function (Z) {
'use strict';
const { W, H, CX, CY, TAU, D, ARENA, rnd, rr, wrap, clamp, pal, palOpts, reflect, kick, wallIn, pointHit, segHit, arcHit, collideAll,
  ball, burst, drawParts, trail, drawBall, strokeArc, shape, R_, S_, C_, TRAIL } = Z;

const E = {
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

Z.register('smash', E, [
  { id: 'smash', title: 'Разобьёт всё поле?', name: 'Разбивашка', desc: 'Тяжёлый шар крушит поле из сотен цветных шариков.',
    def: { cell: 15, wreckers: 1, wR: 32, grav: 1100, kick: 1300, mode: 'bounce', pattern: 'stripes', stripes: 7, palette: 'rainbow', trail: '10' } },
]);
})(globalThis.Z);
