/* Mode: laser battle (Лазерная битва). */
(function (Z) {
'use strict';
const { W, H, CX, CY, TAU, D, ARENA, rnd, rr, wrap, clamp, pal, palOpts, reflect, kick, wallIn, pointHit, segHit, arcHit, collideAll,
  ball, burst, drawParts, trail, drawBall, strokeArc, shape, R_, S_, C_, TRAIL } = Z;

const E = {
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

Z.register('lasers', E, [
  { id: 'lasers', title: 'Кто останется последним?', name: 'Лазерная битва', desc: 'Шарики с вращающимися лазерами. Остаётся только один.',
    def: { n: 4, fR: 30, speed: 450, beamSpin: 1.3, dps: 35, sweep: true, palette: 'rainbow' } },
]);
})(globalThis.Z);
