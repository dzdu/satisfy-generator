/* Mode: escape from rings (Побег из колец, Неоновые кольца, ...).
   Concentric rotating rings with gaps; a ball with gravity bounces inside the innermost intact ring
   and escapes ring by ring; a passed ring breaks.

   Physics model ("inside" model): every ball is always inside the innermost intact ring S.lvl and collides
   only with it. The solid part of the ring always pushes the ball back INSIDE (never outside), so a fast ball
   can never tunnel out; movement is also sub-stepped (each sub-step moves less than ~0.4·(ball radius + half
   thickness)) and the speed is capped (vmax). A ring counts as passed only when the ball is angularly inside a
   gap and has pushed deep enough into it (S.thr[i]); the pass depth is chosen so the ball never overlaps the next
   ring at that moment. Gap layouts are repaired at init so that the gaps of a ring and of the next ring that rotates
   together with it (the neighbour, or the one after it when neighbours counter-rotate) never line up
   (separation >= both half-gaps + the ball's angular size + margin), which removes the "falls through all rings
   in one go" bug. Optional durability: a ring also breaks after N hits (shown as pips, no text — the engine draws no text at all). */
(function (Z) {
'use strict';
const { W, H, CX, CY, TAU, D, rnd, rr, wrap, clamp, pal, palOpts, reflect, kick, pointHit, collideAll,
  ball, burst, drawParts, trail, drawBall, R_, S_, C_, TRAIL } = Z;

const MARGIN = 7 * D;          // extra angular clearance between gaps of neighbouring rings
const MAX_PARTS = 2600, MAX_SHARDS = 260;
const ANIM = { fade: .5, flash: .32 };

/* Angular distance between the gap sets of two rings (in their own frames, rotation offsets equal). */
function gapSep(a, b) {
  let m = Math.PI;
  for (const g of a.gaps) for (const q of b.gaps) m = Math.min(m, Math.abs(wrap(g.c - q.c)));
  return m;
}
const needSep = (a, b) => (a.gaps.length && b.gaps.length) ? a.gaps[0].h + b.gaps[0].h + Math.max(a.beta, b.beta) + MARGIN : 0;

/* Smallest gap half-angle through which the ball (plus round gap edges) clearly fits. */
const hminOf = (bl, ht, R) => Math.asin(Math.min(.95, (bl * 1.25 + ht + 3) / R));

function setGaps(r, k, h, off) { r.gaps = []; for (let j = 0; j < k; j++) r.gaps.push({ c: wrap(off + j * TAU / k), h }); r.off = off; }

const E = {
  params: [
    R_('rings', 'Колец', 1, 80, 1), R_('outerR', 'Внешний радиус', 250, 520, 5), R_('innerR', 'Внутренний радиус', 40, 300, 5),
    R_('th', 'Толщина кольца', 1, 40, 1),
    S_('look', 'Вид колец', [['solid', 'Сплошные'], ['dashed', 'Пунктир (сегменты)'], ['lines', 'Тонкие линии (текстура)'], ['double', 'Двойная линия'], ['gradient', 'Градиент по кругу']]),
    C_('glow', 'Неоновое свечение'),
    R_('gaps', 'Проходов в кольце (0 — только прочность)', 0, 4, 1), R_('gap', 'Размер прохода, °', 8, 120, 1),
    S_('layout', 'Расположение проходов', [['spiral', 'Спираль (сдвиг)'], ['zigzag', 'Зигзаг (напротив)'], ['random', 'Вразброс']]),
    R_('shift', 'Сдвиг проходов (спираль), °', 0, 180, 1),
    S_('rotMode', 'Вращение', [['same', 'Все в одну сторону'], ['alt', 'Соседние навстречу'], ['accel', 'Ускоряется с каждым кольцом'], ['osc', 'Качается волной']]),
    R_('spin', 'Скорость вращения', 0, 4, .05),
    R_('hp', 'Прочность кольца (ударов, 0 — нет)', 0, 12, 1), C_('hpUp', 'Прочность растёт к краю'),
    R_('ballR', 'Размер шарика', 5, 60, 1), R_('grow', 'Шарик растёт с каждым кольцом', 0, 4, .5),
    S_('ballColor', 'Цвет шарика', [['white', 'Белый'], ['ring', 'Цвет разбитого кольца'], ['palette', 'Из палитры']]),
    R_('balls', 'Шариков в начале', 1, 8, 1), C_('split', 'Шарик делится, пробив кольцо'), R_('maxBalls', 'Максимум шариков', 2, 100, 1),
    R_('grav', 'Гравитация', 0, 3000, 10), R_('kick', 'Минимальная скорость отскока', 0, 2000, 10), R_('vmax', 'Максимальная скорость', 600, 3500, 50),
    S_('brk', 'Разрушение кольца', [['dots', 'Осыпается точками'], ['shards', 'Разлетается осколками'], ['fade', 'Растворяется'], ['flash', 'Вспышка']]),
    S_('palette', 'Палитра', palOpts),
    S_('trailStyle', 'Вид следа', [['line', 'Линия'], ['dots', 'Точки'], ['comet', 'Комета']]), TRAIL,
    C_('pitch', 'Звук выше с каждым кольцом'),
  ],

  init(S, p) {
    const n = clamp(Math.round(p.rings) || 1, 1, 80);
    const ir0 = clamp(p.innerR, 40, 300), or = Math.max(clamp(p.outerR, 250, 520), ir0 + (n > 1 ? 4 * n : 0));
    const sp = n > 1 ? (or - ir0) / (n - 1) : 0;
    let th = clamp(p.th, 1, 40); if (n > 1) th = Math.max(1, Math.min(th, sp - 1.5));
    const ht = th / 2;
    const br0 = clamp(Math.min(p.ballR, (ir0 - ht) * .42), 4, 60), grow = clamp(+p.grow || 0, 0, 4);
    const hp0 = Math.round(clamp(+p.hp || 0, 0, 12));
    let k0 = Math.round(clamp(+p.gaps, 0, 4)); if (!(k0 > 0) && hp0 === 0) k0 = 1;
    S.th = th; S.ht = ht; S.or = or; S.br = br0; S.rings = []; S.brL = [];
    const mode = ['same', 'alt', 'accel', 'osc'].includes(p.rotMode) ? p.rotMode : 'same';
    S.mode = mode; S.sgn = rnd() < .5 ? 1 : -1;
    // spiral: turn so that the next ring's gap comes towards the place where the ball just escaped (rhythmic funnel)
    if (p.layout === 'spiral' && p.shift > 0 && mode !== 'alt') S.sgn = -1;
    for (let i = 0; i <= n; i++) S.brL.push(Math.min(60, br0 + grow * i));
    for (let i = 0; i < n; i++) {
      const R = ir0 + sp * i, bl = Math.min(S.brL[i], (R - ht) * .45); S.brL[i] = bl;
      const beta = 2 * Math.asin(Math.min(1, bl / R));
      // gap half-angle: wide enough for the ball (+caps) to fit, at most 40 % of the circle in total,
      // and with several gaps leave room so that the neighbour's gaps can sit in between.
      let k = k0, h = 0;
      const hmin = hminOf(bl, ht, R);
      for (; k > 0; k--) {
        const hmax = Math.min(TAU * .4 / (2 * k), (Math.PI / k - beta - MARGIN) / 2);
        h = clamp(p.gap * D / 2, hmin, Math.max(hmin, hmax));
        if (hmin <= hmax || k === 1) break;
      }
      const hp = hp0 ? Math.min(12, Math.round(hp0 + (p.hpUp ? i * Math.max(1, hp0) * .34 : 0))) : 0;
      const r = { i, R, rot: 0, w: 0, beta, alive: true, hp, hp0: hp, lastHit: -1, pulse: 0, bt: 0,
        c: pal(p.palette, n > 1 ? i / (n - 1) : .5), dir: mode === 'alt' && i % 2 ? -1 : 1 };
      setGaps(r, k, h, 0); S.rings.push(r);
    }
    // ---- gap layout + repair (no alignment of gaps of rings that turn together) ----
    const lay = p.layout, sh = (+p.shift || 0) * D;
    for (let i = 0; i < n; i++) {
      const r = S.rings[i]; if (!r.gaps.length) continue;
      const P = TAU / r.gaps.length;
      let off = -Math.PI / 2 + rr(-.3, .3);
      if (i > 0) {
        const pr = S.rings[i - 1].off;
        if (lay === 'zigzag') off = pr + P / 2 + (i % 2 ? 1 : -1) * Math.min(P / 6, 22 * D);
        else if (lay === 'random') off = rr(0, TAU);
        else off = pr + sh;
      }
      // search the closest offset that keeps the clearance; if impossible, shrink the gap, then use fewer gaps
      const hmin = hminOf(S.brL[i], ht, r.R);
      let best = off, bestBad = Infinity, bestK = r.gaps.length, bestH = r.gaps[0].h;
      search: for (let k = r.gaps.length; k >= 1; k--) {
        for (let hh = k === r.gaps.length ? r.gaps[0].h : Math.min(r.gaps[0].h, TAU * .4 / (2 * k)); ; hh = Math.max(hmin, hh - 2 * D)) {
          for (let t = 0; t < 120; t++) {
            const o = off + (t % 2 ? 1 : -1) * Math.ceil(t / 2) * 3 * D;
            setGaps(r, k, hh, o);
            let bad = 0;
            const q = S.rings[i - (mode === 'alt' ? 2 : 1)];
            if (q && q.gaps.length) bad = needSep(r, q) - gapSep(r, q);
            if (bad < bestBad) { bestBad = bad; best = o; bestK = k; bestH = hh; }
            if (bad <= 0) break search;
          }
          if (hh <= hmin) break;
        }
      }
      setGaps(r, bestK, bestH, best);
    }
    // oscillation: wave phase limited so neighbours never close the clearance
    let slack = Math.PI;
    for (let i = 1; i < n; i++) {
      const a = S.rings[i], b = S.rings[i - 1]; if (!a.gaps.length || !b.gaps.length) continue;
      slack = Math.min(slack, gapSep(a, b) - needSep(a, b));
    }
    S.oscA = clamp(.45 + .22 * p.spin, .3, 1.2); S.oscW = 1.3 + .35 * p.spin;
    S.oscPh = slack > 0 ? 2 * Math.asin(Math.min(1, slack * .8 / (2 * S.oscA))) : 0;
    // pass depth for each ring: ball centre must reach this radius while inside a gap
    S.thr = S.rings.map((r, i) => {
      const bl = S.brL[i], nb = S.brL[i + 1], Rn = i + 1 < n ? S.rings[i + 1].R : Infinity;
      return Math.max(r.R - ht - bl + 2, Math.min(r.R - ht, Rn - ht - nb - 1.5));
    });
    S.R0 = S.rings[0].R; S.kexp = .6; S.lvl = 0; S.broken = 0; S.lastBreak = 0; S.log = []; S.shards = []; S.hits = 0;
    S.kickMin = clamp(+p.kick || 0, 300, 2000); S.vmax = Math.max(clamp(+p.vmax || 1800, 600, 3500), S.kickMin * 1.15);
    const nb = Math.min(clamp(Math.round(p.balls) || 1, 1, 8), this.capacity(S));
    for (let k = 0; k < nb; k++) {
      const a = k / nb * TAU, d = nb > 1 ? Math.min(ir0 * .4, S.brL[0] * 1.3) : 0;
      const b = ball(CX + Math.cos(a) * d + rr(-3, 3), CY + Math.sin(a) * d + rr(-3, 3), S.brL[0], this.ballCol(p, k / nb), Math.min(600, S.vmax * .5));
      b.tc = b.c; S.balls.push(b);
    }
  },

  /* How many balls fit comfortably inside the current innermost ring. */
  capacity(S) {
    const n = S.rings.length, L = Math.min(S.lvl, n - 1), R = S.rings[L].R - S.ht, br = S.brL[Math.min(S.lvl, n)];
    return Math.max(1, Math.floor(.3 * (R / br) * (R / br)));
  },

  ballCol(p, t) { return p.ballColor === 'palette' ? pal(p.palette, t) : '#fbf7ee'; },

  /* Rotation of all rings at time S.t */
  spinRings(S, p, h) {
    const n = S.rings.length, w0 = S.sgn * p.spin;
    if (S.mode === 'osc') {
      const t = S.t + h, A = S.oscA, om = S.oscW;
      for (const r of S.rings) {
        const ph = om * t - r.i * S.oscPh;
        r.rot = .3 * w0 * t + S.sgn * A * Math.sin(ph); r.w = .3 * w0 + S.sgn * A * om * Math.cos(ph);
      }
      return;
    }
    const m = S.mode === 'accel' ? 1 + 2.2 * S.broken / Math.max(1, n) : 1;
    for (const r of S.rings) { r.w = w0 * m * r.dir; r.rot += r.w * h; }
  },

  /* Collision of a ball with ring r, ball assumed inside. 0 = no bounce, 1 = solid, 2 = gap edge. */
  hitRing(b, r, ht, kn) {
    const dx = b.x - CX, dy = b.y - CY, d = Math.hypot(dx, dy) || 1e-6;
    if (d + b.r <= r.R - ht) return 0;
    const a = Math.atan2(dy, dx) - r.rot;
    for (const g of r.gaps) if (Math.abs(wrap(a - g.c)) < g.h) {
      let hit = 0;
      for (const s of [-1, 1]) { const ea = g.c + s * g.h + r.rot; if (pointHit(b, CX + Math.cos(ea) * r.R, CY + Math.sin(ea) * r.R, ht, 1)) hit = 2; }
      return hit;
    }
    // solid part: always push back inside (no tunnelling possible)
    const ux = dx / d, uy = dy / d, td = r.R - ht - b.r;
    b.x = CX + ux * td; b.y = CY + uy * td;
    const vn = b.vx * ux + b.vy * uy;
    if (vn <= 0) return 0;
    reflect(b, -ux, -uy, 1);
    // drag along the rotating surface a little (makes the ball roll with the ring)
    const tx = -uy, ty = ux, vt = b.vx * tx + b.vy * ty, dv = (r.w * r.R - vt) * .1;
    b.vx += tx * dv; b.vy += ty * dv;
    // the bounce always leaves the wall with a real inward speed: no endless sliding/orbiting along the ring
    const vin = -(b.vx * ux + b.vy * uy);
    if (vin < kn) { b.vx -= ux * (kn - vin); b.vy -= uy * (kn - vin); }
    return 1;
  },

  inGap(r, x, y) {
    const a = Math.atan2(y - CY, x - CX) - r.rot;
    for (const g of r.gaps) if (Math.abs(wrap(a - g.c)) < g.h) return true;
    return false;
  },

  step(S, p, h) {
    const n = S.rings.length, ht = S.ht, add = [];
    this.spinRings(S, p, h);
    for (const r of S.rings) if (r.pulse > 0) r.pulse = Math.max(0, r.pulse - h * 5);
    const live = S.balls.filter(b => !b.out);
    if (live.length > 1) collideAll(live, 1);
    for (const b of live) {
      const v = Math.hypot(b.vx, b.vy), ns = clamp(Math.ceil(v * h / (.4 * (ht + b.r))), 1, 16), hh = h / ns;
      for (let s = 0; s < ns; s++) {
        b.vy += p.grav * hh; b.x += b.vx * hh; b.y += b.vy * hh;
        if (S.lvl >= n) {
          if (b.y > H + 120 || b.y < -600 || b.x < -150 || b.x > W + 150) { b.out = true; break; }
          continue;
        }
        const r = S.rings[S.lvl], vk = Math.min(S.vmax * .9, S.kickMin * Math.pow(r.R / S.R0, S.kexp)), hit = this.hitRing(b, r, ht, vk * .6);
        if (hit) {
          const a = rr(-.07, .07), cs = Math.cos(a), sn = Math.sin(a), vx = b.vx;   // tiny jitter: no endless periodic orbits
          b.vx = vx * cs - b.vy * sn; b.vy = vx * sn + b.vy * cs;
          kick(b, vk);
          r.pulse = 1; S.hits++;
          S.sfx(p.pitch ? Math.min(15, Math.floor(S.broken * 12 / n)) : (n - S.lvl) % 16, .1);
          if (r.hp > 0 && S.t - r.lastHit > .07 && S.t - S.lastBreak > .12) {
            r.lastHit = S.t; r.hp--;
            if (r.hp <= 0) { this.breakRing(S, p, r, b, 'hp', add); continue; }
          }
        }
        if (Math.hypot(b.x - CX, b.y - CY) >= S.thr[S.lvl] && this.inGap(r, b.x, b.y)) this.breakRing(S, p, r, b, 'pass', add);
      }
    }
    if (add.length) S.balls.push(...add);
    for (const b of S.balls) { const v2 = Math.hypot(b.vx, b.vy); if (v2 > S.vmax) { b.vx *= S.vmax / v2; b.vy *= S.vmax / v2; } }
    // shards
    if (S.shards.length) {
      for (const q of S.shards) { q.vy += 1500 * h; q.x += q.vx * h; q.y += q.vy * h; q.ang += q.w * h; q.l -= h; }
      S.shards = S.shards.filter(q => q.l > 0 && q.y < H + 200);
    }
  },

  breakRing(S, p, r, b, cause, add) {
    const n = S.rings.length;
    r.alive = false; r.bt = S.t; S.broken++; S.lastBreak = S.t;
    while (S.lvl < n && !S.rings[S.lvl].alive) S.lvl++;
    S.log.push({ t: S.t, i: r.i, cause, x: b.x, y: b.y, rot: r.rot, inGap: this.inGap(r, b.x, b.y) });
    const st = p.brk;
    if (st === 'shards') this.shards(S, p, r);
    else if (st === 'flash') { if (S.parts.length < MAX_PARTS) burst(S, b.x, b.y, 16, '#fff', 520, Math.max(4, S.th), .6); }
    else if (st !== 'fade') this.crumble(S, p, r);
    if (p.ballColor === 'ring') { b.c = r.c; b.tc = r.c; }
    const nr = S.brL[Math.min(S.lvl, n)];
    for (const o of S.balls) o.r = nr;
    if (p.split && S.balls.length + add.length < Math.min(clamp(p.maxBalls, 1, 100), this.capacity(S))) {
      const c = ball(b.x, b.y, nr, p.ballColor === 'palette' ? pal(p.palette, rnd()) : b.c, Math.max(S.kickMin, Math.hypot(b.vx, b.vy)));
      const dx = CX - b.x, dy = CY - b.y, dd = Math.hypot(dx, dy) || 1; c.x += dx / dd * nr; c.y += dy / dd * nr;   // a bit inward
      c.tc = c.c; add.push(c);
    }
    const pi = p.pitch ? Math.min(15, 3 + Math.floor(S.broken * 12 / n)) : (n - r.i + 4) % 16;
    S.sfx(pi, .32);
  },

  /* solid arcs of a ring in world angles: [[from, to], ...] */
  arcs(r) {
    if (!r.gaps.length) return [[0, TAU]];
    const gs = r.gaps.map(g => g.c).sort((a, b) => a - b), k = gs.length, h = r.gaps[0].h, out = [];
    for (let j = 0; j < k; j++) {
      const a0 = gs[j] + h, a1 = (j + 1 < k ? gs[j + 1] : gs[0] + TAU) - h;
      if (a1 > a0) out.push([a0 + r.rot, a1 + r.rot]);
    }
    return out;
  },

  crumble(S, p, r) {
    const room = MAX_PARTS - S.parts.length; if (room <= 0) return;
    const per = Math.min(Math.round(r.R * TAU / 16), 120, room), sz = Math.max(3, Math.min(10, S.th * .9));
    for (let i = 0; i < per; i++) {
      const a = i / per * TAU, la = a - r.rot;
      if (r.gaps.some(g => Math.abs(wrap(la - g.c)) < g.h)) continue;
      const x = CX + Math.cos(a) * r.R, y = CY + Math.sin(a) * r.R, s = rr(60, 300);
      S.parts.push({ x: x + rr(-3, 3), y: y + rr(-3, 3), vx: Math.cos(a) * s + rr(-80, 80), vy: Math.sin(a) * s + rr(-260, 20), c: r.c, s: sz * rr(.6, 1.1), l: rr(.8, 1.6), m: 1.6 });
    }
  },

  shards(S, p, r) {
    const room = MAX_SHARDS - S.shards.length; if (room <= 0) return;
    const len = clamp(r.R * .35, 40, 110);
    let cnt = 0;
    for (const [a0, a1] of this.arcs(r)) {
      const m = Math.max(1, Math.round((a1 - a0) * r.R / len));
      for (let j = 0; j < m && cnt < room; j++, cnt++) {
        const s0 = a0 + (a1 - a0) * j / m, s1 = a0 + (a1 - a0) * (j + 1) / m, am = (s0 + s1) / 2, sp = rr(180, 520);
        S.shards.push({ x: 0, y: 0, vx: Math.cos(am) * sp + rr(-90, 90), vy: Math.sin(am) * sp - rr(100, 380), ang: 0, w: rr(-5, 5),
          R: r.R, a0: s0 + .02, a1: s1 - .02, am, c: r.c, l: rr(.9, 1.4) });
      }
    }
  },

  done(S, p) {
    if (S.lvl < S.rings.length) return false;
    return S.balls.every(b => b.out) || S.t - S.lastBreak > 4;
  },

  count(S, p) {
    const left = S.rings.length - S.broken;
    if (p.split) return `Шариков: ${S.balls.length} · колец: ${left}`;
    return `Колец: ${left} / ${S.rings.length}`;
  },

  /* ---------- drawing ---------- */
  pathArcs(c, R, arcs) {
    c.beginPath();
    for (const [a0, a1] of arcs) { c.moveTo(CX + Math.cos(a0) * R, CY + Math.sin(a0) * R); c.arc(CX, CY, R, a0, a1); }
  },

  drawRing(c, S, p, r, alpha, wMul, col) {
    const arcs = this.arcs(r), th = S.th * wMul, R = r.R, look = p.look;
    col = col || r.c;
    c.globalAlpha = alpha;
    if (p.glow) { c.strokeStyle = col; c.lineCap = 'round'; c.globalAlpha = alpha * .2; c.lineWidth = Math.max(th * 3, th + 10); this.pathArcs(c, R, arcs); c.stroke(); c.globalAlpha = alpha; }
    if (look === 'lines') {
      const m = clamp(Math.round(th / 2.6), 2, 6), lw = Math.max(1, th / (2 * m) + .3);
      c.strokeStyle = col; c.lineCap = 'butt'; c.lineWidth = lw; c.beginPath();
      for (let j = 0; j < m; j++) {
        const rr2 = R - th / 2 + (j + .5) * th / m;
        for (const [a0, a1] of arcs) { c.moveTo(CX + Math.cos(a0) * rr2, CY + Math.sin(a0) * rr2); c.arc(CX, CY, rr2, a0, a1); }
      }
      c.stroke();
    } else if (look === 'double') {
      const lw = Math.max(1.5, th * .3); c.strokeStyle = col; c.lineCap = 'round'; c.lineWidth = lw; c.beginPath();
      for (const s of [-1, 1]) {
        const rr2 = R + s * Math.max(0, th / 2 - lw / 2);
        for (const [a0, a1] of arcs) { c.moveTo(CX + Math.cos(a0) * rr2, CY + Math.sin(a0) * rr2); c.arc(CX, CY, rr2, a0, a1); }
      }
      c.stroke();
    } else if (look === 'dashed') {
      const seg = TAU * R / Math.max(8, Math.round(TAU * R / (22 + th * 2.4)));
      c.setLineDash([seg * .74, seg * .26]); c.lineDashOffset = 0;
      c.strokeStyle = col; c.lineCap = 'butt'; c.lineWidth = th;
      for (const [a0, a1] of arcs) { c.beginPath(); c.arc(CX, CY, R, a0, a1); c.stroke(); }
      c.setLineDash([]);
    } else {
      let st = col;
      if (look === 'gradient' && c.createConicGradient && alpha >= 1) {
        const g = c.createConicGradient(r.rot + (r.gaps.length ? r.gaps[0].c : 0), CX, CY), t = S.rings.length > 1 ? r.i / (S.rings.length - 1) : .5;
        g.addColorStop(0, col); g.addColorStop(.5, pal(p.palette, 1 - t)); g.addColorStop(1, col); st = g;
      }
      c.strokeStyle = st; c.lineCap = 'round'; c.lineWidth = th; this.pathArcs(c, R, arcs); c.stroke();
    }
    if (r.pulse > 0 && alpha >= 1) {
      c.globalAlpha = r.pulse * .55; c.strokeStyle = '#fff'; c.lineCap = 'round'; c.lineWidth = Math.max(1.2, th * .45); this.pathArcs(c, R, arcs); c.stroke();
    }
    c.globalAlpha = 1;
  },

  draw(c, S, p) {
    const now = S.t;
    for (const r of S.rings) {
      if (r.alive) { this.drawRing(c, S, p, r, 1, 1); continue; }
      const age = now - r.bt;
      if (p.brk === 'fade' && age < ANIM.fade) {
        const k = age / ANIM.fade, rr0 = r.R;
        r.R = rr0 + 26 * k; this.drawRing(c, S, p, r, (1 - k) * (1 - k), 1 - .6 * k); r.R = rr0;
      } else if (p.brk === 'flash' && age < ANIM.flash) {
        const k = age / ANIM.flash;
        this.drawRing(c, S, p, r, 1 - k, 1 + 2.5 * (1 - k), '#ffffff');
      }
    }
    // durability: no text — remaining hits are pips on the ring, and a worn ring gets darker
    if (S.rings.some(r => r.hp0 > 0)) {
      const thick = S.th >= 12, pr = thick ? clamp(S.th * .34, 3, 10) : clamp(S.th * .75, 3, 6);
      for (const r of S.rings) {
        if (!r.alive || r.hp0 <= 0) continue;
        const arcs = this.arcs(r), wear = 1 - r.hp / r.hp0;
        if (wear > 0) { c.globalAlpha = wear * .5; c.strokeStyle = '#000'; c.lineCap = 'round'; c.lineWidth = S.th + .5; this.pathArcs(c, r.R, arcs); c.stroke(); c.globalAlpha = 1; }
        c.fillStyle = thick ? '#120e16' : '#fff';
        const [a0, a1] = arcs[0], am = (a0 + a1) / 2, st = pr * 3.2 / r.R;
        for (let j = 0; j < r.hp; j++) {
          const a = am + (j - (r.hp - 1) / 2) * st;
          c.beginPath(); c.arc(CX + Math.cos(a) * r.R, CY + Math.sin(a) * r.R, pr, 0, TAU); c.fill();
        }
      }
    }
    if (S.shards.length) {
      c.lineCap = 'round'; c.lineWidth = Math.max(2, S.th);
      for (const q of S.shards) {
        const mx = CX + Math.cos(q.am) * q.R + q.x, my = CY + Math.sin(q.am) * q.R + q.y;
        c.save(); c.translate(mx, my); c.rotate(q.ang); c.globalAlpha = clamp(q.l / .5, 0, 1);
        c.strokeStyle = q.c; c.beginPath(); c.arc(-Math.cos(q.am) * q.R, -Math.sin(q.am) * q.R, q.R, q.a0, q.a1); c.stroke(); c.restore();
      }
      c.globalAlpha = 1;
    }
    drawParts(c, S);
    for (const b of S.balls) {
      if (b.out) continue;
      const ts = p.trailStyle, t = b.tr;
      if (ts === 'dots' && t.length > 1) {
        c.fillStyle = b.tc || b.c;
        for (let i = 0; i < t.length; i += 2) { const k = (i + 1) / t.length; c.globalAlpha = k * .7; c.beginPath(); c.arc(t[i][0], t[i][1], b.r * (.25 + .55 * k), 0, TAU); c.fill(); }
        c.globalAlpha = 1;
      } else if (ts === 'comet' && t.length > 1) {
        c.fillStyle = b.tc || b.c;
        for (let i = 0; i < t.length; i++) { const k = (i + 1) / t.length; c.globalAlpha = k * k * .45; c.beginPath(); c.arc(t[i][0], t[i][1], b.r * (.3 + .9 * k), 0, TAU); c.fill(); }
        c.globalAlpha = 1;
      } else trail(c, b);
      drawBall(c, b, p.glow);
    }
  },

  /* Random but always watchable params. */
  randomize(card, rng) {
    const R = (a, b) => a + (b - a) * rng(), pick = a => a[(rng() * a.length) | 0], q = (v, s) => +(Math.round(v / s) * s).toFixed(3);
    const p = { ...card.def };
    const fam = rng() < .5 ? (card.def.rings > 24 ? 'dense' : card.def.hp > 0 ? 'hp' : 'normal') : pick(['dense', 'normal', 'normal', 'hp']);
    p.innerR = q(R(85, 150), 5); p.outerR = q(R(430, 500), 5);
    p.balls = fam !== 'hp' && rng() < .2 ? pick([2, 3]) : 1;
    p.split = fam !== 'hp' && rng() < .15; p.maxBalls = q(R(6, 14), 1);
    // pacing: one ring takes roughly 0.2 s / (share of the circle that is gap); aim at a 20-45 s video
    const many = p.split ? 1.7 : p.balls > 1 ? 1.3 : 1;
    let f;
    if (fam === 'hp') { f = R(.06, .1); p.rings = q(R(5, 8), 1); p.hp = q(R(2, 4), 1); p.hpUp = rng() < .4; }
    else {
      f = fam === 'dense' ? R(.16, .22) : R(.11, .19); p.hp = 0; p.hpUp = false;
      p.rings = clamp(q(R(22, 42) * f / .2 * many, 1), fam === 'dense' ? 22 : 6, fam === 'dense' ? 44 : 20);
    }
    const sp = (p.outerR - p.innerR) / Math.max(1, p.rings - 1);
    p.th = clamp(q(sp * R(.3, fam === 'hp' ? .75 : .6), 1), 2, fam === 'hp' ? 30 : 24);
    p.look = pick(['solid', 'solid', 'dashed', 'lines', 'double', 'gradient']);
    if (p.look === 'lines' && p.th < 6) p.look = 'solid';
    if (p.look === 'double' && p.th < 7) p.look = 'gradient';
    p.glow = rng() < .45;
    p.gaps = fam === 'hp' ? 1 : pick([1, 1, 1, 2, 2, 3]);
    p.gap = clamp(q(f * 360 / p.gaps, 1), 8, 120);
    p.layout = pick(['spiral', 'spiral', 'zigzag', 'random']);
    p.shift = q(R(25, 90), 1);
    p.rotMode = pick(['same', 'same', 'alt', 'accel', 'osc']);
    p.spin = q(R(.5, 1.8), .05);
    p.ballR = q(R(10, Math.min(24, (p.innerR - p.th / 2) * .36)), 1);
    p.grow = rng() < .25 ? q(R(.5, 1), .5) : 0;
    p.ballColor = pick(['white', 'ring', 'ring', 'palette']);
    p.grav = q(R(700, 1300), 10); p.kick = q(R(850, 1100), 10); p.vmax = q(R(1900, 2400), 50);
    p.brk = pick(['dots', 'shards', 'fade', 'flash']);
    p.palette = pick(palOpts.map(o => o[0]));
    p.trailStyle = pick(['line', 'dots', 'comet']); p.trail = pick(['0', '10', '10', '36']);
    p.pitch = rng() < .8;
    return p;
  },
};

const base = { outerR: 470, innerR: 110, th: 6, look: 'solid', glow: false, gaps: 1, gap: 50, layout: 'spiral', shift: 40, rotMode: 'same', spin: 1,
  hp: 0, hpUp: false, ballR: 16, grow: 0, ballColor: 'white', balls: 1, split: false, maxBalls: 24, grav: 900, kick: 1000, vmax: 2300,
  brk: 'dots', palette: 'sunset', trailStyle: 'line', trail: '10', pitch: true };

Z.register('escape', E, [
  { id: 'escape', title: 'Сможет ли шарик выбраться?', name: 'Побег из колец', desc: 'Плотная оранжевая спираль колец: шарик пробивает их по одному, кольцо осыпается точками.',
    def: { ...base, rings: 26, innerR: 105, outerR: 480, th: 6, gap: 54, shift: 80, spin: 1.1, ballR: 16, palette: 'sunset', brk: 'dots', trail: '0' } },
  { id: 'neon', title: 'Сколько колец он пробьёт?', name: 'Неоновые кольца', desc: 'Светящиеся зелёные кольца крутятся навстречу друг другу, пробитое кольцо вспыхивает.',
    def: { ...base, rings: 10, innerR: 100, outerR: 470, th: 9, glow: true, gap: 44, layout: 'zigzag', shift: 40, rotMode: 'alt', spin: .9, ballR: 15,
      ballColor: 'ring', palette: 'lime', brk: 'flash', trailStyle: 'comet', trail: '36', grav: 1000 } },
  { id: 'escapespiral', title: 'Шарик в спиральной воронке', name: 'Спиральная воронка', desc: 'Десятки колец с проходами по спирали, градиент по кругу; кольца разлетаются осколками, шарик растёт.',
    def: { ...base, rings: 20, innerR: 90, outerR: 490, th: 10, look: 'gradient', gap: 48, shift: 75, rotMode: 'accel', spin: .8, ballR: 12, grow: .5,
      ballColor: 'ring', palette: 'rainbow', brk: 'shards', trailStyle: 'line', trail: '10' } },
  { id: 'escapedash', title: 'Пунктир не удержит', name: 'Пунктирные кольца', desc: 'Белые сегментированные кольца с двумя проходами, пробитое растворяется.',
    def: { ...base, rings: 15, innerR: 110, outerR: 485, th: 11, look: 'dashed', gaps: 2, gap: 34, layout: 'random', rotMode: 'same', spin: .8, ballR: 14,
      ballColor: 'palette', palette: 'mono', brk: 'fade', trailStyle: 'comet', trail: '10', glow: false } },
  { id: 'escapehp', title: 'Хватит ли ударов?', name: 'Кольца с прочностью', desc: 'Толстые кольца с точками прочности: каждое нужно проскочить через проход или выбить ударами.',
    def: { ...base, rings: 8, innerR: 120, outerR: 470, th: 26, look: 'solid', gaps: 1, gap: 22, layout: 'zigzag', rotMode: 'same', spin: .7, hp: 3, hpUp: true,
      ballR: 18, ballColor: 'white', palette: 'candy', brk: 'shards', trailStyle: 'line', trail: '10', grav: 1100 } },
  { id: 'escapewave', title: 'Каждое кольцо — новый шарик', name: 'Кольца-волна', desc: 'Двойные кольца качаются волной; пробив кольцо, шарик делится — к концу их целая стая.',
    def: { ...base, rings: 20, innerR: 110, outerR: 480, th: 10, look: 'double', gaps: 1, gap: 40, shift: 90, rotMode: 'osc', spin: 1, balls: 1, split: true, maxBalls: 8,
      ballR: 13, ballColor: 'palette', palette: 'candy', brk: 'dots', trailStyle: 'dots', trail: '10', glow: false } },
  { id: 'escapegroove', title: 'Пластинка с секретом', name: 'Виниловые кольца', desc: 'Широкие кольца из тонких линий, как бороздки пластинки; проходы вразброс.',
    def: { ...base, rings: 12, innerR: 100, outerR: 480, th: 22, look: 'lines', gaps: 1, gap: 50, layout: 'random', rotMode: 'same', spin: 1.3, ballR: 16,
      ballColor: 'ring', palette: 'ice', brk: 'dots', trailStyle: 'comet', trail: '36', glow: false } },
]);
})(globalThis.Z);
