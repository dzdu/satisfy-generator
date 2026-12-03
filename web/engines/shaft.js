/* Mode: shaft with spikes (Шахта с шипами). */
(function (Z) {
'use strict';
const { W, H, CX, CY, TAU, D, ARENA, rnd, rr, wrap, clamp, pal, palOpts, reflect, kick, wallIn, pointHit, segHit, arcHit, collideAll,
  ball, burst, drawParts, trail, drawBall, strokeArc, shape, R_, S_, C_, TRAIL } = Z;

const E = {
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

Z.register('shaft', E, [
  { id: 'shaft', title: 'Дойдут ли все до выхода?', name: 'Шахта с шипами', desc: 'Фигуры летят между шипами, вылет через выход — две новые сверху.',
    def: { teeth: 6, depth: 90, width: 560, exitW: 110, ballR: 22, grav: 1500, bounce: .85, spawn: 2, maxObj: 120, shape: 'mix', collide: true, palette: 'rainbow' } },
]);
})(globalThis.Z);
