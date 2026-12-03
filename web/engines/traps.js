/* Mode: multiplying traps (Ловушки-размножители). */
(function (Z) {
'use strict';
const { W, H, CX, CY, TAU, D, ARENA, rnd, rr, wrap, clamp, pal, palOpts, reflect, kick, wallIn, pointHit, segHit, arcHit, collideAll,
  ball, burst, drawParts, trail, drawBall, strokeArc, shape, R_, S_, C_, TRAIL } = Z;

const E = {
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

Z.register('traps', E, [
  { id: 'traps', title: 'Ловушки размножают шарики', name: 'Ловушки-размножители', desc: 'Две ловушки на общей оси крутятся навстречу; шарик, залетевший внутрь, размножается.',
    def: { trapR: 120, offset: 135, th: 10, gap: 110, spin: 1.4, ballR: 12, grav: 900, kick: 750, maxBalls: 250, collide: false, palette: 'candy', glow: true, trail: '0' } },
]);
})(globalThis.Z);
