/* Mode: multipliers (Множители).
   A big neon circle with nested half-rings ("U" bowls, open at the top) around its centre. Balls drop from the marker at the top,
   roll along and between the rings; multiplier coins ("x2" … "x10") sit on the rings (fixed or sliding). A ball that touches a coin
   for the first time turns into N balls (the clones pop out of the coin). Rings can rotate, swing or stand still (then they have holes).
   Ring collisions are side-aware (every ball knows which corridor it is in), so balls can never tunnel through a ring. */
(function (Z) {
'use strict';
const { CX, CY, TAU, rnd, rr, wrap, clamp, pal, palOpts, pointHit, burst, drawParts, trail, R_, S_, C_, TRAIL } = Z;

const NEON = '#4fd8ea', RIM = '#e9c84f', INK = '#26202c';
const COIN_FILL = { 2: '#bdf0c8', 3: '#bfe0ff', 4: '#9fe2d6', 5: '#e6dfcf', 6: '#ffd39b', 7: '#f2a7c9', 8: '#d5b9ff', 9: '#ffb3a6', 10: '#fff09a' };
const BALL_COL = { red: '#f2271c', white: '#f4f1ea', gold: '#ffc83a', mint: '#5df2b0' };
const RA = 505, AR = RA - 4; // arena radius (bigger than core's ARENA, like the reference) and its inner wall

/* reflection off a moving wall (wall velocity wx, wy) */
function bounceV(b, nx, ny, e, wx, wy) {
  const vn = (b.vx - wx) * nx + (b.vy - wy) * ny;
  if (vn < 0) { b.vx -= (1 + e) * vn * nx; b.vy -= (1 + e) * vn * ny; return -vn; }
  return 0;
}
function capSpeed(b, m) { const s = Math.hypot(b.vx, b.vy); if (s > m) { b.vx *= m / s; b.vy *= m / s; } }
function arenaIn(b, e) {
  const dx = b.x - CX, dy = b.y - CY, d = Math.hypot(dx, dy) || 1e-6, m = AR - b.r;
  if (d <= m) return 0;
  const ux = dx / d, uy = dy / d; b.x = CX + ux * m; b.y = CY + uy * m; return bounceV(b, -ux, -uy, e, 0, 0);
}

/* Allocation-free uniform-grid ball collisions (same response as Z.collideAll, several times faster for dense piles). */
let gHead = new Int32Array(0), gNext = new Int32Array(0);
function collideGrid(B, e) {
  const n = B.length; if (n < 2) return;
  let mr = 2; for (let i = 0; i < n; i++) if (B[i].r > mr) mr = B[i].r;
  const cs = mr * 2 + 1, gx0 = -200, gy0 = -400, gw = Math.ceil(1480 / cs) + 2, gh = Math.ceil(2720 / cs) + 2, nc = gw * gh;
  if (gHead.length < nc) gHead = new Int32Array(nc);
  if (gNext.length < n) gNext = new Int32Array(n * 2);
  gHead.fill(-1, 0, nc);
  for (let i = 0; i < n; i++) { const b = B[i], c = clamp(Math.floor((b.x - gx0) / cs), 0, gw - 1) + clamp(Math.floor((b.y - gy0) / cs), 0, gh - 1) * gw; gNext[i] = gHead[c]; gHead[c] = i; }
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

const E = {
  interp: true, // core draws balls between physics steps (smooth motion)
  params: [
    R_('arcs', 'Полуколец', 2, 8, 1), R_('spin', 'Скорость вращения полуколец', 0, 2, .05),
    S_('spinMode', 'Как двигаются полукольца', [['alt', 'Крутятся навстречу'], ['same', 'Крутятся в одну сторону'], ['swing', 'Качаются']]),
    R_('hole', 'Отверстие в полукольце, °', 0, 60, 1),
    R_('coins', 'Монеток-множителей', 1, 14, 1), R_('vMin', 'Множитель от', 2, 10, 1), R_('vMax', 'Множитель до', 2, 10, 1),
    S_('coinMove', 'Монетки', [['fixed', 'Стоят на месте'], ['slide', 'Скользят по дуге']]), R_('coinR', 'Размер монеток', 24, 56, 1),
    S_('side', 'Откуда выстрел', [['left', 'Слева'], ['right', 'Справа'], ['random', 'Случайно']]), R_('shot', 'Сила выстрела', 600, 2000, 10),
    R_('fan', 'Скорость вылета из монетки', 300, 1400, 10),
    R_('grav', 'Скорость падения', 300, 2500, 10), R_('ballR', 'Размер шарика', 6, 20, 1), R_('bounce', 'Упругость', .05, .95, .01), R_('kick', 'Минимальная скорость отскока', 0, 1400, 10),
    R_('maxBalls', 'Максимум шариков', 20, 800, 10), C_('collide', 'Шарики сталкиваются'),
    S_('ballCol', 'Цвет шариков', [['red', 'Красные'], ['white', 'Белые'], ['gold', 'Золотые'], ['mint', 'Мятные'], ['gen', 'По поколению (палитра)']]),
    S_('palette', 'Палитра', palOpts), C_('glow', 'Неоновое свечение'), TRAIL,
  ],
  init(S, p) {
    const n = clamp(p.arcs | 0, 2, 8), Rmax = 430, R0 = n > 5 ? 56 : 66, sp = (Rmax - R0) / (n - 1), th = 6;
    const cr = Math.max(14, Math.min(p.coinR, sp / 2 - 2));
    const r = Math.max(5, Math.min(p.ballR, (sp - th - cr) / 2 - 3, (sp - th) / 2 - 4));
    S.br = r; S.cr = cr; S.th = th; S.log = []; S.fx = []; S.pend = 0; S.capped = false; S.capT = 0; S.flash = 0; S.endT = 0;
    const ph0 = rr(0, TAU);
    S.arcs = [];
    for (let i = 0; i < n; i++) {
      const R = R0 + sp * i, sg = p.spinMode === 'same' ? 1 : (i % 2 ? -1 : 1);
      let hw = 0, hc = Math.PI / 2;
      const hole = p.hole > 0 ? p.hole : (p.spinMode === 'swing' || !(p.spin > 0) ? 16 : 0); // swinging/static rings need a hole
      if (hole > 0) { hw = Math.max(hole * Math.PI / 360, Math.asin(Math.min(.95, 1.35 * r / R))); hc = Math.PI / 2 + (i % 2 ? 1 : -1) * Math.min(.55, Math.PI / 2 - hw - .25) * (i ? 1 : 0); }
      S.arcs.push({ i, R, hw, hc, sg, k: 1 + i * .09, ph: ph0 + i * .8, rot: 0, w: 0, f: 0 });
    }
    this.swing(S, p, 0);
    // coins: on arcs big enough, on the solid lower half, away from holes and from each other
    S.coins = [];
    const vMin = Math.min(p.vMin, p.vMax), vMax = Math.max(p.vMin, p.vMax), ok = S.arcs.filter(a => a.R >= cr * 2.3);
    for (let tries = 0; S.coins.length < Math.min(14, p.coins | 0) && tries < 2000 && ok.length; tries++) {
      // the first coin sits at the bottom between the outer ring and the arena wall: every ball that leaves the rings rolls into it
      const first = !S.coins.length && tries < 200, a = first ? S.arcs[n - 1] : ok[(rnd() * ok.length) | 0], m = (cr + 6) / a.R, up = S.arcs[a.i - 1];
      // static rings: prefer spots right under the hole of the ring above, where falling balls land
      let la = first ? Math.PI / 2 + rr(-.3, .3) : up && up.hw && !p.spin && tries < 600 && rnd() < .7 ? up.hc + rr(-.15, .15) : rr(m + .05, Math.PI - m - .05);
      if (la < m + .05 || la > Math.PI - m - .05) continue;
      if (a.hw && Math.abs(la - a.hc) < a.hw + m + .05) continue;
      const pos = c => [Math.cos(c.la + c.a.rot) * c.a.R, Math.sin(c.la + c.a.rot) * c.a.R];
      const c = { id: S.coins.length, a, la, la0: la, ro: first ? Math.max(0, AR - a.R - cr - 2) : 0, v: vMin + ((rnd() * (vMax - vMin + 1)) | 0), f: 0, A: p.coinMove === 'slide' && !first ? Math.min(.6, la - m, Math.PI - m - la) : 0, sw: rr(.7, 1.3) * (rnd() < .5 ? -1 : 1), sph: rr(0, TAU) };
      const [x, y] = pos(c);
      // no two coins may ever touch (coins on neighbouring arcs keep a different angle)
      if (S.coins.some(o => { const [ox, oy] = pos(o); const da = Math.abs(o.la - la), gap = o.A + c.A; return Math.hypot(ox - x, oy - y) < 2 * cr + 8 || (o.a === a && da < (2 * cr + 8) / a.R + gap) || (Math.abs(o.a.i - a.i) === 1 && da < (2 * cr + 2 * r + 12) / Math.min(a.R, o.a.R) + gap); })) continue;
      S.coins.push(c);
    }
    S.coins.forEach((c, i) => c.id = i);
    S.ng = Math.max(1, S.coins.length);
    S.capLim = Math.floor(.45 * Math.PI * AR * AR / (2 * Math.sqrt(3) * r * r));
    S.cap = Math.max(1, Math.min(p.maxBalls | 0, S.capLim));
    // launcher on the left or right rim, a bit above the centre; the run starts with exactly one ball shot from it
    const dir = p.side === 'right' ? 1 : p.side === 'left' ? -1 : (rnd() < .5 ? -1 : 1), la = dir > 0 ? -.42 : Math.PI + .42;
    S.lch = { dir, x: CX + Math.cos(la) * RA, y: CY + Math.sin(la) * RA, a: dir > 0 ? Math.PI + .62 : -.62, f: 1 };
    this.shoot(S, p, this.mk(S, p, r, 0, 0));
  },
  mk(S, p, r, gen, mask) {
    const b = { x: CX, y: CY - AR + r + 6, r, vx: 0, vy: 0, tr: [], gen, mask, lv: -1, lt: 0, plv: -1, cj: rnd() * .25, c: '' };
    this.recolor(S, p, b); S.balls.push(b); return b;
  },
  recolor(S, p, b) { b.c = p.ballCol === 'gen' ? pal(p.palette, (b.gen * .27 + b.cj) % 1) : (BALL_COL[p.ballCol] || BALL_COL.red); },
  /* fire a ball from the side launcher on a clear arc into the rings */
  shoot(S, p, b) {
    const L = S.lch, a = L.a + (S.redrop ? rr(-.22, .22) : rr(-.05, .05)), sp = p.shot * Math.sqrt(p.grav / 1100) * (S.redrop ? rr(.8, 1.05) : rr(.97, 1.03)) /* same arc shape at any gravity */, ux = CX - L.x, uy = CY - L.y, ul = Math.hypot(ux, uy);
    b.x = L.x + ux / ul * (b.r + 12); b.y = L.y + uy / ul * (b.r + 12); b.vx = Math.cos(a) * sp; b.vy = Math.sin(a) * sp;
    b.lv = -1; b.plv = -1; b.lt = 0; b.tr.length = 0; b.shot = .5; L.f = 1; S.sfx(9, .25);
    if (S.parts.length < 1500) burst(S, b.x, b.y, 10, '#ffffff', 420, 7, .45);
  },
  swing(S, p, t) {
    for (const a of S.arcs) {
      if (p.spinMode === 'swing') { const q = a.k * p.spin * 1.6 * t + a.ph; a.rot = .7 * Math.sin(q); a.w = .7 * a.k * p.spin * 1.6 * Math.cos(q); }
      else { a.w = a.sg * a.k * p.spin; a.rot = a.w * t; }
    }
  },
  coinPos(S, p, c) {
    const la = c.A ? c.la0 + c.A * Math.sin(S.t * c.sw * 1.3 + c.sph) : c.la0, ang = la + c.a.rot; c.la = la;
    const rad = c.a.R + c.ro; c.x = CX + Math.cos(ang) * rad; c.y = CY + Math.sin(ang) * rad;
    const lw = c.A ? c.A * c.sw * 1.3 * Math.cos(S.t * c.sw * 1.3 + c.sph) : 0, om = c.a.w + lw;
    c.vx = -om * rad * Math.sin(ang); c.vy = om * rad * Math.cos(ang);
  },
  region(S, d) { let lv = 0; while (lv < S.arcs.length && d > S.arcs[lv].R) lv++; return lv; },
  /* solid part of a ring: its lower half (local angles 0..π) minus the hole; x widens the hole for a ball stuck too long */
  isSolid(a, la, x) { return la >= 0 && la <= Math.PI && Math.abs(wrap(la - a.hc)) >= a.hw + (x || 0); },
  stuckX: b => Math.min(.4, Math.max(0, b.lt - 5) * .05),
  fire(S, p, c, b) {
    const want = c.v - 1, room = Math.max(0, S.cap - S.balls.length - S.pend), n = Math.min(want, room);
    S.pend += n;
    if (S.log.length < 20000) S.log.push({ before: S.balls.length + S.pend - n, want, n, cap: S.cap, v: c.v });
    c.f = 1;
    if (S.fx.length < 40) S.fx.push({ x: c.x, y: c.y, t: 0, k: Math.min(1.8, .8 + c.v * .1) });
    if (S.parts.length < 1500) burst(S, c.x, c.y, 6 + Math.min(n, 12), RIM, 380, 8, .55);
    S.sfx(3 + Math.min(12, c.v), .2);
    if (S.balls.length + S.pend >= S.cap && !S.capped) { S.capped = true; S.flash = 1; S.sfx(15, .3); }
    return n;
  },
  step(S, p, h) {
    this.swing(S, p, S.t + h);
    for (const c of S.coins) this.coinPos(S, p, c);
    const A = S.arcs, na = A.length, e = p.bounce, vf = Math.min(1600, 200 * S.br), act = S.act || (S.act = []), born = [];
    act.length = 0;
    for (const b of S.balls) {
      act.push(b);
      b.vy += p.grav * h; if (b.shot > 0) b.shot -= h; capSpeed(b, b.shot > 0 ? Math.max(vf, 2000) : vf); b.x += b.vx * h; b.y += b.vy * h;
      let dx = b.x - CX, dy = b.y - CY, d = Math.hypot(dx, dy) || 1e-6, hv = 0;
      if (b.lv < 0) b.lv = this.region(S, d);
      if (b.lv !== b.plv) { b.plv = b.lv; b.lt = 0; } else b.lt += h;
      const hx = this.stuckX(b);
      for (const k of [b.lv, b.lv - 1]) {
        if (k < 0 || k >= na) continue;
        const a = A[k], side = k === b.lv ? -1 : 1, ht = S.th / 2, la = wrap(Math.atan2(dy, dx) - a.rot), ux = dx / d, uy = dy / d;
        if (this.isSolid(a, la, hx)) {
          const td = side < 0 ? a.R - ht - b.r : a.R + ht + b.r;
          if (side < 0 ? d > td : d < td) { b.x = CX + ux * td; b.y = CY + uy * td; hv = Math.max(hv, bounceV(b, side * ux, side * uy, e, -a.w * td * uy, a.w * td * ux)); }
        } else {
          const ends = a.hw || hx ? [0, Math.PI, a.hc - a.hw - hx, a.hc + a.hw + hx] : [0, Math.PI];
          for (const ea of ends) { const wa = ea + a.rot; if (pointHit(b, CX + Math.cos(wa) * a.R, CY + Math.sin(wa) * a.R, ht, e)) hv = Math.max(hv, 150); }
          const d2 = Math.hypot(b.x - CX, b.y - CY);
          if (side < 0 && d2 > a.R) { b.lv++; break; }
          if (side > 0 && d2 < a.R) { b.lv--; break; }
        }
      }
      hv = Math.max(hv, arenaIn(b, e));
      // coins: bumpers that multiply on the first touch
      for (const c of S.coins) {
        const cx = b.x - c.x, cy = b.y - c.y, m = c.a ? S.cr + b.r : 0, dd = cx * cx + cy * cy;
        if (dd >= m * m || dd < 1e-9) continue;
        const dc = Math.sqrt(dd), nx = cx / dc, ny = cy / dc;
        b.x = c.x + nx * m; b.y = c.y + ny * m; bounceV(b, nx, ny, Math.max(e, .55), c.vx, c.vy); hv = Math.max(hv, 300);
        const bit = 2 ** c.id;
        if (!(Math.floor(b.mask / bit) % 2)) {
          b.mask += bit; b.gen++; this.recolor(S, p, b);
          born.push([b, c, this.fire(S, p, c, b), nx, ny]);
        }
      }
      if (hv > 150 && p.kick > 0) Z.kick(b, p.kick);
      if (hv > 260) S.sfx(2 + (b.lv % 8), clamp(hv / 15000, .02, .08));
    }
    // the coin fires the ball back out as N balls (itself + N-1 new ones) in a fan centred on the hit side
    for (const [b, c, k, nx, ny] of born) {
      const N = k + 1, span = Math.min(TAU * (N - 1) / N, .5 * (N - 1) + .3), a0 = Math.atan2(ny, nx), dist = S.cr + b.r + 3;
      for (let j = 0; j < N; j++) {
        const q = j ? this.mk(S, p, b.r, b.gen, b.mask) : b, an = a0 + (N > 1 ? (j / (N - 1) - .5) * span : 0) + rr(-.04, .04), sp = p.fan * rr(.92, 1.08);
        q.x = c.x + Math.cos(an) * dist; q.y = c.y + Math.sin(an) * dist; q.vx = c.vx + Math.cos(an) * sp; q.vy = c.vy + Math.sin(an) * sp;
        q.lv = this.region(S, Math.hypot(q.x - CX, q.y - CY)); q.plv = q.lv; q.lt = 0; q.tr.length = 0; q.shot = .25;
        if (j) act.push(q);
      }
    }
    S.pend = 0;
    if (p.collide) collideGrid(act, e * .6);
    // re-assert rings and arena after collision pushes (the side is known from lv, so nothing can tunnel)
    for (const b of act) {
      const hx = this.stuckX(b);
      for (const k of [b.lv, b.lv - 1]) {
        if (k < 0 || k >= na) continue;
        const a = A[k], ht = S.th / 2, dx = b.x - CX, dy = b.y - CY, d = Math.hypot(dx, dy) || 1e-6;
        if (!this.isSolid(a, wrap(Math.atan2(dy, dx) - a.rot), hx)) continue;
        const td = k === b.lv ? Math.min(d, a.R - ht - b.r) : Math.max(d, a.R + ht + b.r);
        b.x = CX + dx / d * td; b.y = CY + dy / d * td;
      }
      arenaIn(b, e);
    }
    for (const c of S.coins) c.f = Math.max(0, c.f - h * 3);
    for (const f of S.fx) f.t += h;
    if (S.fx.length && S.fx[0].t > .6) S.fx = S.fx.filter(f => f.t < .6);
    S.flash = Math.max(0, S.flash - h * 1.2);
    if (S.capped) S.capT += h;
    if (S.log.length !== S.nlog) { S.nlog = S.log.length; S.lastHit = S.t; }
    // nothing hit for a while: the ball idling longest in the outer area is shot again from the launcher (a few times per run)
    if (!S.capped && S.t < 22 && (S.redrop || 0) < 14 && S.t - Math.max(S.lastHit || 0, S.lastDrop || 0) > 1.8) {
      let best = null; for (const b of S.balls) if (b.lv >= na && (!best || b.lt > best.lt)) best = b;
      if (best) {
        if (S.parts.length < 1500) burst(S, best.x, best.y, 8, '#ffffff', 300, 7, .5);
        S.redrop = (S.redrop || 0) + 1; S.lastDrop = S.t; this.shoot(S, p, best);
      }
    }
    const idle = S.t - Math.max(S.lastHit || 0, S.lastDrop || 0) > clamp(4 - (S.t - 12) / 4, 1.2, 4) && ((S.redrop || 0) >= 14 || S.t > 26) && (S.t > 26 || !S.balls.some(b => b.lv < na));
    S.lch.f = Math.max(0, S.lch.f - h * 2);
    if (S.capT > 3 || idle || S.t > 32) S.endT += h; else S.endT = 0;
  },
  done: S => S.endT > 2.5 || S.t > 40,
  count: S => `Шариков: ${S.balls.length}`,
  draw(c, S, p) {
    const g = p.glow;
    c.lineCap = 'round';
    // arena
    if (g) { c.globalAlpha = .18; c.strokeStyle = NEON; c.lineWidth = 18; c.beginPath(); c.arc(CX, CY, RA, 0, TAU); c.stroke(); c.globalAlpha = 1; }
    c.strokeStyle = NEON; c.lineWidth = 6; c.beginPath(); c.arc(CX, CY, RA, 0, TAU); c.stroke();
    // side launcher: a short barrel on the rim aimed along the shot, with a chevron and a muzzle flash
    const L = S.lch;
    c.save(); c.translate(L.x, L.y); c.rotate(L.a);
    const kb = -L.f * 10; // recoil
    if (g) { c.globalAlpha = .2; c.fillStyle = NEON; c.beginPath(); c.roundRect ? c.roundRect(kb - 46, -34, 128, 68, 26) : c.rect(kb - 46, -34, 128, 68); c.fill(); c.globalAlpha = 1; }
    c.fillStyle = '#0b1418'; c.strokeStyle = NEON; c.lineWidth = 6;
    c.beginPath(); c.roundRect ? c.roundRect(kb - 36, -25, 108, 50, 18) : c.rect(kb - 36, -25, 108, 50); c.fill(); c.stroke();
    c.fillStyle = '#fff';
    for (const o of [0, 24]) { c.beginPath(); c.moveTo(kb + o - 6, -14); c.lineTo(kb + o + 12, 0); c.lineTo(kb + o - 6, 14); c.lineTo(kb + o, 0); c.closePath(); c.fill(); }
    if (L.f > 0) { c.globalAlpha = L.f * .7; c.beginPath(); c.arc(84, 0, 12 + L.f * 26, 0, TAU); c.fill(); c.globalAlpha = 1; }
    c.restore();
    // rings: lower half minus the hole
    for (const a of S.arcs) {
      const segs = a.hw ? [[0, a.hc - a.hw], [a.hc + a.hw, Math.PI]] : [[0, Math.PI]];
      for (const [f, t] of segs) {
        if (t - f < .005) continue;
        if (g) { c.globalAlpha = .2; c.strokeStyle = NEON; c.lineWidth = 16; c.beginPath(); c.arc(CX, CY, a.R, f + a.rot, t + a.rot); c.stroke(); c.globalAlpha = 1; }
        c.strokeStyle = NEON; c.lineWidth = S.th; c.beginPath(); c.arc(CX, CY, a.R, f + a.rot, t + a.rot); c.stroke();
      }
    }
    for (const b of S.balls) {
      trail(c, b); c.fillStyle = b.c; c.beginPath(); c.arc(b.x, b.y, b.r, 0, TAU); c.fill();
    }
    drawParts(c, S);
    for (const f of S.fx) { c.globalAlpha = clamp(1 - f.t / .6, 0, 1) * .7; c.strokeStyle = RIM; c.lineWidth = 4 * f.k; c.beginPath(); c.arc(f.x, f.y, S.cr + f.t * 140 * f.k, 0, TAU); c.stroke(); }
    c.globalAlpha = 1;
    for (const cn of S.coins) this.coin(c, cn.x, cn.y, S.cr * (1 + cn.f * .18), cn.v, cn.f, S.capped);
    if (S.flash > 0) { c.globalAlpha = S.flash; c.strokeStyle = '#fff'; c.lineWidth = 10; c.beginPath(); c.arc(CX, CY, RA * (1 - S.flash) + 20, 0, TAU); c.stroke(); c.globalAlpha = 1; }
  },
  /* multiplier coin: soft gold glow, gold rim, pastel face by value, dark "xN" */
  coin(c, x, y, R, v, f, dim) {
    c.globalAlpha = .22 + f * .4; c.fillStyle = RIM; c.beginPath(); c.arc(x, y, R + 9 + f * 8, 0, TAU); c.fill(); c.globalAlpha = 1;
    c.fillStyle = COIN_FILL[v] || '#eee'; c.beginPath(); c.arc(x, y, R, 0, TAU); c.fill();
    c.strokeStyle = RIM; c.lineWidth = Math.max(3, R * .11); c.stroke();
    c.strokeStyle = 'rgba(255,255,255,.55)'; c.lineWidth = 2; c.beginPath(); c.arc(x, y, R * .8, 0, TAU); c.stroke();
    c.fillStyle = INK; c.font = `800 ${Math.round(R * (v >= 10 ? .7 : .8))}px Manrope, Unbounded, system-ui, sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText('x' + v, x, y + R * .04);
    if (dim) { c.globalAlpha = .35; c.fillStyle = '#000'; c.beginPath(); c.arc(x, y, R + 1, 0, TAU); c.fill(); c.globalAlpha = 1; }
  },
  randomize(card, R) {
    const pick = a => a[(R() * a.length) | 0], rg = (a, b, s) => +(Math.round((a + R() * (b - a)) / s) * s).toFixed(2);
    const o = { ...card.def };
    o.arcs = rg(3, 7, 1); o.spinMode = pick(['alt', 'alt', 'same', 'swing']); o.spin = rg(.2, 1, .05);
    o.hole = R() < .35 ? rg(14, 36, 1) : 0; if (R() < .15) { o.spin = 0; o.hole = rg(16, 34, 1); }
    o.coins = rg(5, 9, 1); o.vMin = rg(3, 5, 1); o.vMax = rg(Math.max(5, o.vMin), R() < .3 ? 10 : 8, 1);
    o.coinMove = R() < .4 ? 'slide' : 'fixed'; o.coinR = rg(40, 56, 1); o.arcs = Math.min(o.arcs, 6);
    o.side = pick(['left', 'right', 'random']); o.shot = rg(1000, 1500, 10); o.fan = rg(600, 1000, 10); o.grav = rg(700, 1600, 10); o.ballR = rg(9, 15, 1);
    o.bounce = rg(.2, .55, .01); o.maxBalls = rg(120, 260, 10); o.collide = R() < .85;
    o.ballCol = pick(['red', 'red', 'white', 'gold', 'mint', 'gen', 'gen']); o.palette = pick(palOpts)[0];
    o.glow = R() < .5; o.trail = pick(['0', '0', '10', '36']);
    return o;
  },
};

const base = { arcs: 5, spin: 0, spinMode: 'alt', hole: 22, coins: 6, vMin: 3, vMax: 7, coinMove: 'fixed', coinR: 50, side: 'left', shot: 1250, fan: 800,
  grav: 1100, ballR: 14, bounce: .6, kick: 650, maxBalls: 220, collide: true, ballCol: 'red', palette: 'rainbow', glow: true, trail: '0' };
Z.register('multipliers', E, [
  { id: 'multipliers', title: 'Сколько шариков будет в конце?', name: 'Множители',
    desc: 'Один шарик выстреливает сбоку, попадает в монетку x3…x7 — и монетка выстреливает столько же шариков, они бьют следующие монетки.',
    def: { ...base } },
  { id: 'multipliersslide', title: 'Монетки ездят — успеешь посчитать?', name: 'Скользящие монетки',
    desc: 'Выстрел справа, монетки-множители катаются туда-сюда по дугам и отстреливают белые шарики веером.',
    def: { ...base, arcs: 5, hole: 26, coins: 7, vMin: 4, vMax: 7, maxBalls: 180, coinMove: 'slide', side: 'right', ballCol: 'white' } },
  { id: 'multipliersspin', title: 'Вихрь множителей', name: 'Вихрь множителей',
    desc: 'Полукольца крутятся навстречу друг другу, монетки x2–x4 едут вместе с ними, шарики меняют цвет с каждым множителем.',
    def: { ...base, arcs: 6, spin: .45, hole: 0, coins: 8, vMin: 3, vMax: 5, coinR: 40, ballR: 11, side: 'random', ballCol: 'gen', palette: 'rainbow', maxBalls: 200 } },
  { id: 'multipliersbig', title: 'x10 — сколько выдержит круг?', name: 'Крупные множители',
    desc: 'Мало монеток, но жирные: x6…x10 — одна монетка выстреливает сразу десяток шариков. Полукольца качаются.',
    def: { ...base, arcs: 4, spinMode: 'swing', spin: .7, hole: 0, coins: 5, vMin: 5, vMax: 10, coinR: 54, side: 'right', ballCol: 'gold', maxBalls: 320, ballR: 12 } },
]);
})(globalThis.Z);
