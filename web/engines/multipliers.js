/* Mode: multipliers (Множители).
   Balls travel along a track and pass multiplier gates (×2, ×3, +5 …); every pass spawns new balls.
   Layouts (one engine, param `layout`):
   - spiral: a rotating Archimedean spiral tube works as a screw conveyor; balls ride in 1-D (no tunneling possible),
             gates sit inside the tube; at the outer end balls drop into a jar.
   - bowls:  nested half-bowls swing back and forth; each has a hole with a gate; balls fall bowl to bowl into the jar.
   - plinko: peg board above multiplier bins; a ball landing in a ×N bin returns to the top as N balls. */
(function (Z) {
'use strict';
const { H, CX, TAU, rnd, rr, wrap, clamp, pal, palOpts, pointHit, collideAll, burst, drawParts, trail, drawBall, R_, S_, C_, TRAIL } = Z;

const JAR = { L: 190, R: 890, T: 1150, B: 1690, c: 56, th: 3 };
const GATE_COL = { 2: '#4dff8a', 3: '#3fd8ff', 4: '#ff5cf0', 5: '#ffd23f', 1: '#a9a4b4' };
const gateCol = v => v.a ? '#ffb03a' : (GATE_COL[v.m] || '#ff6a5c');
const label = v => v.a ? '+' + v.a : '×' + v.m;
const extra = v => v.a ? v.a : v.m - 1;
const SY = 770, BY = 640; // spiral centre y, bowls centre y

/* --- reflection off a moving wall (wall velocity wx, wy) --- */
function bounceV(b, nx, ny, e, wx, wy) {
  const vn = (b.vx - wx) * nx + (b.vy - wy) * ny;
  if (vn < 0) { b.vx -= (1 + e) * vn * nx; b.vy -= (1 + e) * vn * ny; return -vn; }
  return 0;
}
function capSpeed(b, m) { const s = Math.hypot(b.vx, b.vy); if (s > m) { b.vx *= m / s; b.vy *= m / s; } }
/* half-plane: keep ball on the side of normal (nx, ny) through (px, py), with wall half-thickness t */
function halfPlane(b, px, py, nx, ny, t, e) {
  const d = (b.x - px) * nx + (b.y - py) * ny - b.r - t;
  if (d >= 0) return 0; b.x -= d * nx; b.y -= d * ny; return bounceV(b, nx, ny, e, 0, 0);
}
/* Jar: hard constraints, a ball can never get out (used by spiral and bowls). Applied only below the rim. */
function jarHit(b, e) {
  const J = JAR, t = J.th; let hit = 0;
  if (b.y < J.T - b.r - t) return 0;
  if (b.x < J.L + b.r + t) { b.x = J.L + b.r + t; if (b.vx < 0) { hit = -b.vx; b.vx = -b.vx * e; } }
  if (b.x > J.R - b.r - t) { b.x = J.R - b.r - t; if (b.vx > 0) { hit = b.vx; b.vx = -b.vx * e; } }
  if (b.y > J.B - b.r - t) { b.y = J.B - b.r - t; if (b.vy > 0) { hit = b.vy; b.vy = -b.vy * e; } }
  const s = Math.SQRT1_2;
  hit = Math.max(hit, halfPlane(b, J.L, J.B - J.c, s, -s, t, e), halfPlane(b, J.R, J.B - J.c, -s, -s, t, e));
  return hit;
}
function drawJar(c) {
  const J = JAR;
  c.fillStyle = 'rgba(255,255,255,.035)';
  c.beginPath(); c.moveTo(J.L, J.T); c.lineTo(J.L, J.B - J.c); c.lineTo(J.L + J.c, J.B); c.lineTo(J.R - J.c, J.B); c.lineTo(J.R, J.B - J.c); c.lineTo(J.R, J.T); c.fill();
  c.strokeStyle = 'rgba(255,255,255,.55)'; c.lineWidth = J.th * 2; c.lineJoin = 'round'; c.lineCap = 'round'; c.stroke();
  c.strokeStyle = 'rgba(255,255,255,.12)'; c.lineWidth = 2;
  for (let y = J.B - 100; y > J.T + 40; y -= 100) { c.beginPath(); c.moveTo(J.L + 6, y); c.lineTo(J.L + 34, y); c.moveTo(J.R - 6, y); c.lineTo(J.R - 34, y); c.stroke(); }
}
function jarCap(r) { const J = JAR, area = (J.R - J.L) * (J.B - J.T) - J.c * J.c; return Math.floor(.72 * area / (2 * Math.sqrt(3) * r * r)); }

/* --- multiplier values --- */
function makeVals(p, n) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const k = p.values;
    if (k === 'x2') out.push({ m: 2 });
    else if (k === 'plus') out.push({ a: [3, 4, 5, 6, 8, 10][(rnd() * 6) | 0] });
    else if (k === 'big') out.push({ m: 3 + ((rnd() * 3) | 0) });
    else if (k === 'mix') out.push(rnd() < .35 ? { a: [3, 5, 10][(rnd() * 3) | 0] } : { m: rnd() < .55 ? 2 : 3 });
    else out.push({ m: rnd() < .5 ? 2 : 3 });
  }
  return out;
}

const E = {
  params: [
    S_('layout', 'Трасса', [['spiral', 'Спираль-труба'], ['bowls', 'Качающиеся чаши'], ['plinko', 'Плинко с лунками']]),
    R_('start', 'Шариков в начале', 1, 12, 1), R_('gates', 'Множителей (ворот / чаш / лунок)', 2, 9, 1),
    S_('values', 'Значения множителей', [['x23', '×2 и ×3'], ['x2', 'Только ×2'], ['big', 'Крупные ×3…×5'], ['plus', 'Плюсы +3…+10'], ['mix', 'Микс ×2, ×3, +N']]),
    R_('turns', 'Витков спирали / рядов колышков', 2, 12, 1), R_('tubeW', 'Ширина трубы', 24, 90, 1),
    R_('spin', 'Скорость вращения / качания', 0, 3, .05), R_('grav', 'Скорость падения', 400, 3000, 10),
    R_('ballR', 'Размер шарика', 5, 20, 1), R_('bounce', 'Упругость', .05, .9, .01), R_('maxBalls', 'Максимум шариков', 20, 800, 10),
    C_('collide', 'Шарики сталкиваются'), S_('palette', 'Палитра', palOpts), C_('glow', 'Неоновое свечение'), TRAIL,
  ],
  init(S, p) {
    S.lay = ['spiral', 'bowls', 'plinko'].includes(p.layout) ? p.layout : 'spiral';
    S.fl = []; S.log = []; S.endT = 0; S.capped = false; S.flash = 0; S.pend = 0;
    S.cap = Math.max(1, p.maxBalls | 0);
    this['init_' + S.lay](S, p);
    S.cap = Math.max(S.balls.length, Math.min(p.maxBalls | 0, S.capLim));
  },
  /* create a ball; gen = number of gates passed (drives colour) */
  mk(S, p, x, y, r, gen) {
    const b = { x, y, r, vx: 0, vy: 0, tr: [], gen, c: '', cj: rnd() * .3 };
    this.recolor(S, p, b); S.balls.push(b); return b;
  },
  recolor(S, p, b) { b.c = pal(p.palette, (b.gen * .3 + b.cj) % 1); },
  /* fire gate `g` at (x, y): returns the number of new balls allowed (gate value, limited by the cap) */
  fire(S, p, g, x, y) {
    const want = extra(g.v), room = Math.max(0, S.cap - S.balls.length - S.pend), n = Math.min(want, room);
    S.pend += n;
    if (S.log.length < 20000) S.log.push({ before: S.balls.length + S.pend - n, want, n, cap: S.cap, v: label(g.v) });
    g.f = 1;
    if (S.fl.length < 40 && !(S.t - (g.lf || -9) < .35)) g.lf = S.t, S.fl.push({ x, y, t: 0, s: n > 0 ? label(g.v) : 'MAX', c: gateCol(g.v) });
    if (S.parts.length < 1600) burst(S, x, y, n > 0 ? 10 : 4, gateCol(g.v), 420, 9, .6);
    S.sfx(4 + Math.min(11, g.i * 2 + (g.v.m || 2)), .18);
    if (S.balls.length + S.pend >= S.cap && !S.capped) { S.capped = true; S.flash = 1; S.sfx(15, .3); }
    return n;
  },
  tag(c, x, y, txt, col, size, pill) {
    if (pill) {
      c.font = `800 ${size | 0}px Unbounded, Manrope, system-ui, sans-serif`;
      const w = c.measureText(txt).width + size * .7, hh = size * 1.25;
      c.fillStyle = 'rgba(10,8,16,.82)'; c.strokeStyle = col; c.lineWidth = 3;
      c.beginPath(); c.roundRect ? c.roundRect(x - w / 2, y - hh / 2, w, hh, hh / 2) : c.rect(x - w / 2, y - hh / 2, w, hh); c.fill(); c.stroke();
      c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = col; c.fillText(txt, x, y + size * .04); return;
    }
    c.font = `800 ${size | 0}px Unbounded, Manrope, system-ui, sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.lineJoin = 'round'; c.lineWidth = size * .28; c.strokeStyle = 'rgba(8,6,12,.92)'; c.strokeText(txt, x, y);
    c.fillStyle = col; c.fillText(txt, x, y);
  },

  /* ================= SPIRAL ================= */
  init_spiral(S, p) {
    const n = clamp(p.turns | 0, 2, 7), R0 = 50, R1 = 315, pitch = (R1 - R0) / n;
    const w = Math.max(18, Math.min(p.tubeW, pitch - 10)), r = Math.max(4, Math.min(p.ballR, w / 2 - 3));
    const b = (R1 - R0) / (TAU * n), Th = TAU * n, M = 30000;
    // sample theta finely, then resample uniformly in arc length (ds = 2)
    const ts = new Float64Array(M + 1), ss = new Float64Array(M + 1);
    let px = R0, py = 0;
    for (let i = 1; i <= M; i++) { const t = Th * i / M, rad = R0 + b * t, x = rad * Math.cos(t), y = rad * Math.sin(t); ss[i] = ss[i - 1] + Math.hypot(x - px, y - py); ts[i] = t; px = x; py = y; }
    const ds = 2, K = Math.floor(ss[M] / ds) + 1, X = new Float32Array(K), Y = new Float32Array(K), TX = new Float32Array(K), TY = new Float32Array(K);
    let j = 0;
    for (let k = 0; k < K; k++) {
      const s = k * ds; while (j < M - 1 && ss[j + 1] < s) j++;
      const f = clamp((s - ss[j]) / (ss[j + 1] - ss[j] || 1), 0, 1), t = ts[j] + (ts[j + 1] - ts[j]) * f, rad = R0 + b * t;
      X[k] = rad * Math.cos(t); Y[k] = rad * Math.sin(t);
      const dx = b * Math.cos(t) - rad * Math.sin(t), dy = b * Math.sin(t) + rad * Math.cos(t), dl = Math.hypot(dx, dy);
      TX[k] = dx / dl; TY[k] = dy / dl;
    }
    const sp = { n, R0, R1, w, r, L: (K - 1) * ds, ds, K, X, Y, TX, TY, phi: rr(0, TAU), om: -p.spin, smin: r + 2 };
    S.sp = sp; S.tube = [];
    const G = clamp(p.gates | 0, 2, 9), vals = makeVals(p, G);
    S.gates = vals.map((v, i) => ({ i, v, s: sp.L * (.08 + .84 * (G > 1 ? i / (G - 1) : .5)), f: 0 }));
    S.ng = G; S.capLim = jarCap(r);
    for (let i = 0; i < clamp(p.start | 0, 1, 12); i++) {
      const q = this.mk(S, p, 0, 0, r, 0); q.s = sp.smin + i * r * 2.05; q.v = 0; q.ps = q.s; q.gm = 0; q.tube = true; S.tube.push(q);
    }
    this.place(S);
  },
  place(S) {
    const sp = S.sp, c = Math.cos(sp.phi), s = Math.sin(sp.phi);
    for (const b of S.tube) {
      const k = clamp(b.s / sp.ds, 0, sp.K - 1.001), i = k | 0, f = k - i;
      const lx = sp.X[i] + (sp.X[i + 1] - sp.X[i]) * f, ly = sp.Y[i] + (sp.Y[i + 1] - sp.Y[i]) * f;
      const tx = sp.TX[i], ty = sp.TY[i];
      const wx = lx * c - ly * s, wy = lx * s + ly * c, twx = tx * c - ty * s, twy = tx * s + ty * c;
      b.x = CX + wx; b.y = SY + wy;
      b.vx = b.v * twx - sp.om * wy; b.vy = b.v * twy + sp.om * wx;
    }
  },
  step_spiral(S, p, h) {
    const sp = S.sp, g = p.grav, om = sp.om, fr = 1.6, vmax = 1800;
    sp.phi += om * h;
    const c = Math.cos(sp.phi), s = Math.sin(sp.phi), T = S.tube;
    for (const b of T) {
      b.ps = b.s;
      const i = clamp((b.s / sp.ds) | 0, 0, sp.K - 1), tx = sp.TX[i], ty = sp.TY[i];
      const twy = tx * s + ty * c, pt = sp.X[i] * tx + sp.Y[i] * ty;
      b.v += (g * twy + om * om * pt - fr * b.v) * h;
      b.v = clamp(b.v, -vmax, vmax); b.s += b.v * h;
    }
    for (let i = 1; i < T.length; i++) { const x = T[i]; let j = i - 1; while (j >= 0 && T[j].s > x.s) { T[j + 1] = T[j]; j--; } T[j + 1] = x; }
    this.tube1d(S);
    // gates
    let add = null;
    for (const b of T) {
      if (b.s <= b.ps) continue;
      for (const gt of S.gates) {
        const bit = 1 << gt.i;
        if (b.ps < gt.s && b.s >= gt.s && !(b.gm & bit)) {
          b.gm |= bit; b.gen++; this.recolor(S, p, b);
          const n = this.fire(S, p, gt, b.x, b.y);
          for (let k = 0; k < n; k++) {
            const q = this.mk(S, p, b.x, b.y, b.r, b.gen); q.s = Math.max(sp.smin, gt.s - (k + 1) * b.r * .6); q.v = b.v; q.ps = q.s; q.gm = b.gm; q.tube = true;
            (add = add || []).push(q);
          }
          S.pend -= n;
        }
      }
    }
    if (add) { for (const q of add) T.push(q); T.sort((a, b) => a.s - b.s); this.tube1d(S); }
    this.place(S);
    while (T.length && T[T.length - 1].s > sp.L) { const b = T.pop(); b.tube = false; b.age = 0; S.sfx(2 + (b.gen % 6), .06); }
    // free balls: fell out of the tube into the jar
    const F = S.free || (S.free = []);
    F.length = 0;
    const vf = Math.min(1700, 190 * sp.r), rim = sp.R1 + sp.w / 2 + 4;
    for (const b of S.balls) {
      if (b.tube) continue; F.push(b);
      b.age += h; b.vy += g * h; capSpeed(b, vf); b.x += b.vx * h; b.y += b.vy * h;
      if (b.age > .12) { // never fall back into the spiral disc
        const dx = b.x - CX, dy = b.y - SY, d = Math.hypot(dx, dy);
        if (d < rim + b.r && d > 1e-6) { b.x = CX + dx / d * (rim + b.r); b.y = SY + dy / d * (rim + b.r); bounceV(b, dx / d, dy / d, p.bounce, 0, 0); }
      }
      const hv = jarHit(b, p.bounce);
      if (hv > 300) S.sfx(1 + ((b.x / 120) | 0), clamp(hv / 12000, .02, .1));
    }
    if (p.collide && F.length > 1) collideAll(F, p.bounce * .6);
    for (const b of F) jarHit(b, p.bounce);
    for (const gt of S.gates) gt.f = Math.max(0, gt.f - h * 2.5);
  },
  /* 1-D collisions inside the tube: balls can't pass each other, the inner end is closed */
  tube1d(S) {
    const T = S.tube, sp = S.sp, e = .15;
    for (let pass = 0; pass < 3; pass++) {
      for (let i = 0; i + 1 < T.length; i++) {
        const a = T[i], q = T[i + 1], ov = a.r + q.r - (q.s - a.s);
        if (ov > 0) {
          a.s -= ov / 2; q.s += ov / 2;
          if (a.v > q.v) { const m = (a.v + q.v) / 2; a.v = m - e * (a.v - m); q.v = m - e * (q.v - m); }
        }
      }
      if (T.length && T[0].s < sp.smin) { T[0].s = sp.smin; if (T[0].v < 0) T[0].v *= -.3; }
    }
    for (let i = 0; i + 1 < T.length; i++) { const a = T[i], q = T[i + 1], m = a.s + a.r + q.r; if (q.s < m) q.s = m; }
  },
  draw_spiral(c, S, p) {
    const sp = S.sp, w = sp.w, off = w / 2 + 2;
    c.save(); c.translate(CX, SY); c.rotate(sp.phi);
    const path = side => { c.beginPath(); for (let k = 0; k < sp.K; k += 3) { const x = sp.X[k] - sp.TY[k] * side, y = sp.Y[k] + sp.TX[k] * side; k ? c.lineTo(x, y) : c.moveTo(x, y); } };
    c.lineJoin = 'round'; c.lineCap = 'round';
    path(0); c.strokeStyle = 'rgba(255,255,255,.06)'; c.lineWidth = w; c.stroke();
    const wc = pal(p.palette, .12);
    if (p.glow) { c.globalAlpha = .2; c.strokeStyle = wc; c.lineWidth = 14; path(off); c.stroke(); path(-off); c.stroke(); c.globalAlpha = 1; }
    c.strokeStyle = wc; c.lineWidth = 5; path(off); c.stroke(); path(-off); c.stroke();
    const a0 = Math.atan2(sp.TY[0], sp.TX[0]); c.beginPath(); c.arc(sp.X[0], sp.Y[0], off, a0 + Math.PI / 2, a0 + Math.PI * 1.5); c.stroke();
    for (const g of S.gates) {
      const k = Math.round(g.s / sp.ds), x = sp.X[k], y = sp.Y[k], nx = -sp.TY[k], ny = sp.TX[k];
      c.strokeStyle = gateCol(g.v); c.lineWidth = 7 + g.f * 8;
      c.beginPath(); c.moveTo(x - nx * off, y - ny * off); c.lineTo(x + nx * off, y + ny * off); c.stroke();
    }
    c.restore();
    c.fillStyle = 'rgba(255,255,255,.08)'; c.beginPath(); c.arc(CX, SY, Math.max(8, sp.R0 - w / 2 - 6), 0, TAU); c.fill();
    drawJar(c);
    for (const b of S.balls) { trail(c, b); drawBall(c, b, p.glow); }
    const co = Math.cos(sp.phi), si = Math.sin(sp.phi);
    for (const g of S.gates) {
      const k = Math.round(g.s / sp.ds), x = sp.X[k], y = sp.Y[k];
      this.tag(c, CX + x * co - y * si, SY + x * si + y * co, label(g.v), gateCol(g.v), 34 + g.f * 10, true);
    }
  },

  /* ================= BOWLS ================= */
  init_bowls(S, p) {
    const nb = clamp(p.gates | 0, 2, 7), th = 9, Rmax = 455, ph0 = rr(0, TAU);
    let sp = Math.max(p.tubeW, 2 * p.ballR + 10) + th; if (Rmax - sp * (nb - 1) < 70) sp = (Rmax - 70) / (nb - 1);
    const r = Math.max(4, Math.min(p.ballR, (sp - th) / 2 - 4)), R0 = Rmax - sp * (nb - 1);
    const vals = makeVals(p, nb);
    S.bowls = vals.map((v, i) => {
      const R = R0 + sp * i, hw = Math.min(.7, Math.asin(Math.min(.95, 1.5 * r / R)) + .03);
      return { i, v, R, hw, th, rot: 0, w: 0, A: .42, ph: ph0 + i * .75, k: 1 + i * .05, f: 0 };
    });
    S.ng = nb; S.br = r; S.capLim = jarCap(r);
    const n = clamp(p.start | 0, 1, 12);
    for (let i = 0; i < n; i++) { const b = this.mk(S, p, CX + rr(-2, 2), Math.max(380, BY + R0 - th - r - 6 - i * r * 2.2), r, 0); b.lv = -1; b.best = 0; }
    this.swing(S, p, 0);
  },
  swing(S, p, t) {
    const on = p.spin > 0 ? 1 : 0;
    for (const bw of S.bowls) { const a = bw.k * p.spin * t + bw.ph; bw.rot = on * bw.A * Math.sin(a); bw.w = on * bw.A * bw.k * p.spin * Math.cos(a); }
  },
  region(S, d) { let lv = 0; while (lv < S.bowls.length && d > S.bowls[lv].R) lv++; return lv; },
  isSolid(bw, a) { return a >= 0 && a <= Math.PI && Math.abs(wrap(a - Math.PI / 2)) >= bw.hw; },
  step_bowls(S, p, h) {
    this.swing(S, p, S.t + h);
    const B = S.bowls, nb = B.length, e = p.bounce, vf = Math.min(1700, 190 * S.br), born = [];
    for (const b of S.balls) {
      b.vy += p.grav * h; capSpeed(b, vf); b.x += b.vx * h; b.y += b.vy * h;
      const dx = b.x - CX, dy = b.y - BY, d = Math.hypot(dx, dy) || 1e-6;
      if (b.lv < 0) b.lv = this.region(S, d);
      let hv = 0;
      for (const k of [b.lv, b.lv - 1]) {
        if (k < 0 || k >= nb) continue;
        const bw = B[k], side = k === b.lv ? -1 : 1, ht = bw.th / 2;
        const a = wrap(Math.atan2(dy, dx) - bw.rot), inHole = Math.abs(wrap(a - Math.PI / 2)) < bw.hw;
        const ux = dx / d, uy = dy / d;
        if (this.isSolid(bw, a)) {
          const td = side < 0 ? bw.R - ht - b.r : bw.R + ht + b.r;
          if (side < 0 ? d > td : d < td) { b.x = CX + ux * td; b.y = BY + uy * td; hv = Math.max(hv, bounceV(b, side * ux, side * uy, e, -bw.w * td * uy, bw.w * td * ux)); }
        } else {
          for (const ea of [0, Math.PI, Math.PI / 2 - bw.hw, Math.PI / 2 + bw.hw]) {
            const wa = ea + bw.rot;
            if (pointHit(b, CX + Math.cos(wa) * bw.R, BY + Math.sin(wa) * bw.R, ht, e)) hv = Math.max(hv, 200);
          }
          const d2 = Math.hypot(b.x - CX, b.y - BY);
          if (side < 0 && d2 > bw.R) {
            b.lv++;
            if (inHole && k >= b.best) {
              b.best = k + 1; b.gen = k + 1; this.recolor(S, p, b);
              const n = this.fire(S, p, bw, b.x, b.y + 30);
              for (let j = 0; j < n; j++) born.push([b, j, n]);
            }
            break;
          } else if (side > 0 && d2 < bw.R) { b.lv--; break; }
        }
      }
      if (hv > 250) S.sfx(3 + b.lv * 2, clamp(hv / 14000, .02, .08));
      if (b.lv >= nb) { const jv = jarHit(b, e); if (jv > 300) S.sfx(1 + ((b.x / 120) | 0), clamp(jv / 12000, .02, .1)); }
    }
    for (const [b, j, n] of born) {
      const a = (j + 1) / (n + 1) * Math.PI, q = this.mk(S, p, b.x + Math.cos(a) * b.r * 1.2, b.y + Math.sin(a) * b.r * .6, b.r, b.gen);
      q.vx = b.vx + Math.cos(a) * 160; q.vy = b.vy + 40; q.lv = b.lv; q.best = b.best;
      const bw = B[b.lv - 1], dq = Math.hypot(q.x - CX, q.y - BY);
      if (bw && dq < bw.R + bw.th / 2 + q.r) { const td = bw.R + bw.th / 2 + q.r + .5; q.x = CX + (q.x - CX) / dq * td; q.y = BY + (q.y - BY) / dq * td; }
    }
    S.pend = 0;
    if (p.collide) collideAll(S.balls, e * .6);
    // re-assert walls after collision pushes (side is known from lv, so nothing can tunnel)
    for (const b of S.balls) {
      const dx = b.x - CX, dy = b.y - BY, d = Math.hypot(dx, dy) || 1e-6;
      for (const k of [b.lv, b.lv - 1]) {
        if (k < 0 || k >= nb) continue;
        const bw = B[k], ht = bw.th / 2;
        if (!this.isSolid(bw, wrap(Math.atan2(dy, dx) - bw.rot))) continue;
        const td = k === b.lv ? Math.min(d, bw.R - ht - b.r) : Math.max(d, bw.R + ht + b.r);
        b.x = CX + dx / d * td; b.y = BY + dy / d * td;
      }
      if (b.lv >= nb) jarHit(b, e);
    }
    for (const bw of B) bw.f = Math.max(0, bw.f - h * 2.5);
  },
  draw_bowls(c, S, p) {
    drawJar(c);
    c.lineCap = 'round';
    S.bowls.forEach((bw, i) => {
      const col = pal(p.palette, S.bowls.length > 1 ? i / (S.bowls.length - 1) : .5), r = bw.rot;
      for (const [f, t] of [[r, r + Math.PI / 2 - bw.hw], [r + Math.PI / 2 + bw.hw, r + Math.PI]]) {
        if (p.glow) { c.globalAlpha = .22; c.strokeStyle = col; c.lineWidth = bw.th * 3; c.beginPath(); c.arc(CX, BY, bw.R, f, t); c.stroke(); c.globalAlpha = 1; }
        c.strokeStyle = col; c.lineWidth = bw.th; c.beginPath(); c.arc(CX, BY, bw.R, f, t); c.stroke();
      }
    });
    for (const b of S.balls) { trail(c, b); drawBall(c, b, p.glow); }
    S.bowls.forEach((bw, i) => {
      const nxt = S.bowls[i + 1], rad = nxt ? (bw.R + nxt.R) / 2 : bw.R + 40, a = bw.rot + Math.PI / 2;
      this.tag(c, CX + Math.cos(a) * rad, BY + Math.sin(a) * rad, label(bw.v), gateCol(bw.v), 32 + bw.f * 10, true);
    });
  },

  /* ================= PLINKO ================= */
  init_plinko(S, p) {
    const nbin = clamp(p.gates | 0, 3, 9), rows = clamp(p.turns | 0, 4, 12), L = 150, R = 930;
    const r = Math.max(4, Math.min(p.ballR, (R - L) / nbin / 2 - 8));
    const top = 470, bot = 1150, dy = (bot - top) / Math.max(1, rows - 1), cols = Math.max(4, Math.round((R - L) / Math.max(4 * r + 26, 70)));
    const dx = (R - L) / cols;
    S.pl = { L, R, top, bot, rows, dy, dx, cols, binT: 1240, pegR: 7, r, nbin, bw: (R - L) / nbin, FL: H - 230 };
    S.pegRows = [];
    for (let k = 0; k < rows; k++) {
      const off = k % 2 ? dx / 2 : 0, row = [];
      for (let i = 0; i <= cols; i++) { const x = L + off + i * dx; if (x > L + 2 * r + 8 && x < R - 2 * r - 8) row.push(x); }
      S.pegRows.push({ y: top + k * dy, xs: row, off: 0, w: 0, ph: k * 1.3 });
    }
    // values: centre ×1 (ball stays), outward growing multipliers, mirrored
    const half = Math.ceil(nbin / 2), mv = makeVals(p, half).sort((a, b) => extra(a) - extra(b));
    S.bins = [];
    for (let i = 0; i < nbin; i++) {
      const m = Math.min(i, nbin - 1 - i), centre = nbin >= 5 && m >= half - 1;
      S.bins.push({ i, v: centre ? { m: 1 } : mv[clamp(half - 2 - m, 0, half - 1)], f: 0 });
    }
    S.ng = 5; S.capLim = Math.floor(.55 * (R - L) * (S.pl.FL - S.pl.binT) / (2 * Math.sqrt(3) * r * r));
    const n = clamp(p.start | 0, 1, 12);
    for (let i = 0; i < n; i++) this.drop(S, this.mk(S, p, 0, 0, r, 0));
  },
  /* queue a ball at the spout; it is released at S.rel (one ball every ~45 ms) */
  drop(S, b) {
    const pl = S.pl; S.qn = (S.qn || 0) + 1; S.rel = Math.max(S.rel || 0, S.t) + clamp(.6 / (S.qn + 8), .012, .05);
    b.wait = S.rel; b.x = CX + rr(-pl.dx * .4, pl.dx * .4); b.y = pl.top - 80; b.vx = rr(-50, 50); b.vy = 0; b.bin = -1; b.tr.length = 0; b.still = 0;
  },
  step_plinko(S, p, h) {
    const pl = S.pl, e = p.bounce, vf = Math.min(1700, 190 * pl.r);
    for (const row of S.pegRows) { const a = p.spin * S.t * 1.4 + row.ph; row.off = p.spin > 0 ? Math.sin(a) * pl.dx * .22 : 0; row.w = p.spin > 0 ? Math.cos(a) * pl.dx * .22 * p.spin * 1.4 : 0; }
    const recyc = [], act = S.act || (S.act = []);
    act.length = 0;
    for (const b of S.balls) {
      if (b.wait > S.t) { b.vx = b.vy = 0; continue; }
      if (b.wait) { b.wait = 0; b.tr.length = 0; S.qn--; }
      act.push(b);
      b.vy += p.grav * h; capSpeed(b, vf); b.x += b.vx * h; b.y += b.vy * h;
      const k0 = Math.round((b.y - pl.top) / pl.dy);
      for (let k = k0 - 1; k <= k0 + 1; k++) {
        const row = S.pegRows[k]; if (!row || Math.abs(b.y - row.y) > b.r + pl.pegR) continue;
        for (const x0 of row.xs) {
          const px = x0 + row.off; if (Math.abs(b.x - px) > b.r + pl.pegR) continue;
          const dxp = b.x - px, dyp = b.y - row.y, d = Math.hypot(dxp, dyp), m = b.r + pl.pegR;
          if (d < m && d > 1e-6) { const nx = dxp / d, ny = dyp / d; b.x = px + nx * m; b.y = row.y + ny * m; const hv = bounceV(b, nx, ny, e, row.w, 0); if (hv > 200) S.sfx(14 - Math.min(13, k), clamp(hv / 16000, .02, .07)); }
        }
      }
      this.plinkoWalls(S, b, e);
      if (b.bin < 0 && b.y > pl.binT + b.r + 6) {
        const i = clamp(((b.x - pl.L) / pl.bw) | 0, 0, pl.nbin - 1), bn = S.bins[i];
        b.bin = i;
        if (bn.v.m !== 1 && !S.capped) {
          const n = this.fire(S, p, bn, b.x, pl.binT + 44);
          b.gen++; this.recolor(S, p, b); recyc.push([b, n]);
        } else if (bn.v.m === 1) { bn.f = 1; S.sfx(1, .1); if (S.parts.length < 1600) burst(S, b.x, pl.binT + 20, 4, '#ffffff', 250, 6, .4); }
      }
      if (b.bin < 0 && b.y < pl.binT) { if (Math.abs(b.vx) + Math.abs(b.vy) < 15) { b.still += h; if (b.still > .3) { b.vx = rr(-80, 80); b.still = 0; } } else b.still = 0; }
    }
    for (const [b, n] of recyc) {
      this.drop(S, b);
      for (let j = 0; j < n; j++) this.drop(S, this.mk(S, p, 0, 0, b.r, b.gen));
    }
    S.pend = 0;
    if (p.collide) collideAll(act, e * .6);
    for (const b of act) this.plinkoWalls(S, b, e);
    for (const bn of S.bins) bn.f = Math.max(0, bn.f - h * 2.5);
  },
  plinkoWalls(S, b, e) {
    const pl = S.pl, t = 3;
    if (b.x < pl.L + b.r + t) { b.x = pl.L + b.r + t; if (b.vx < 0) b.vx = -b.vx * e; }
    if (b.x > pl.R - b.r - t) { b.x = pl.R - b.r - t; if (b.vx > 0) b.vx = -b.vx * e; }
    if (b.y > pl.FL - b.r - t) { b.y = pl.FL - b.r - t; if (b.vy > 0) b.vy = -b.vy * e; }
    if (b.y > pl.binT - b.r - t) {
      if (b.y < pl.binT && b.bin < 0) for (let i = 1; i < pl.nbin; i++) { const x = pl.L + i * pl.bw; if (Math.abs(b.x - x) < b.r + t + 1) pointHit(b, x, pl.binT, t, e); }
      if (b.y >= pl.binT || b.bin >= 0) {
        const i = b.bin >= 0 ? b.bin : clamp(((b.x - pl.L) / pl.bw) | 0, 0, pl.nbin - 1), lo = pl.L + i * pl.bw + b.r + t, hi = pl.L + (i + 1) * pl.bw - b.r - t;
        if (b.x < lo) { b.x = lo; if (b.vx < 0) b.vx = -b.vx * e; }
        if (b.x > hi) { b.x = hi; if (b.vx > 0) b.vx = -b.vx * e; }
      }
    }
  },
  draw_plinko(c, S, p) {
    const pl = S.pl, FL = pl.FL;
    S.bins.forEach((bn, i) => {
      const x0 = pl.L + i * pl.bw, col = gateCol(bn.v);
      c.fillStyle = col; c.globalAlpha = .07 + bn.f * .2; c.fillRect(x0 + 3, pl.binT, pl.bw - 6, FL - pl.binT); c.globalAlpha = 1;
      c.fillRect(x0 + 6, FL - 10, pl.bw - 12, 7);
    });
    c.strokeStyle = 'rgba(255,255,255,.6)'; c.lineWidth = 6; c.lineCap = 'round'; c.lineJoin = 'round';
    c.beginPath(); c.moveTo(pl.L, pl.top - 110); c.lineTo(pl.L, FL); c.lineTo(pl.R, FL); c.lineTo(pl.R, pl.top - 110);
    for (let i = 1; i < pl.nbin; i++) { const x = pl.L + i * pl.bw; c.moveTo(x, pl.binT); c.lineTo(x, FL); }
    c.stroke();
    c.fillStyle = 'rgba(255,255,255,.78)';
    for (const row of S.pegRows) for (const x of row.xs) { c.beginPath(); c.arc(x + row.off, row.y, pl.pegR, 0, TAU); c.fill(); }
    const q = S.balls.reduce((n, b) => n + (b.wait > S.t ? 1 : 0), 0);
    c.fillStyle = 'rgba(255,255,255,.14)'; c.beginPath(); c.roundRect ? c.roundRect(CX - 70, pl.top - 128, 140, 34, 17) : c.rect(CX - 70, pl.top - 128, 140, 34); c.fill();
    if (q) this.tag(c, CX, pl.top - 111, '+' + q, '#ffffff', 32);
    for (const b of S.balls) { if (b.wait > S.t) continue; trail(c, b); drawBall(c, b, p.glow); }
    S.bins.forEach((bn, i) => this.tag(c, pl.L + (i + .5) * pl.bw, pl.binT + 40, label(bn.v), gateCol(bn.v), Math.min(34, pl.bw * .3) + bn.f * 8, true));
  },

  /* ================= common ================= */
  step(S, p, h) {
    this['step_' + S.lay](S, p, h); S.pend = 0;
    for (const f of S.fl) f.t += h;
    if (S.fl.length && S.fl[0].t > 1.1) S.fl = S.fl.filter(f => f.t < 1.1);
    S.flash = Math.max(0, S.flash - h * .6);
    if (this.settled(S)) S.endT += h; else S.endT = 0;
  },
  settled(S) {
    if (S.lay === 'spiral') return !S.tube.length;
    if (S.lay === 'bowls') return S.balls.every(b => b.lv >= S.bowls.length);
    return S.balls.every(b => b.bin >= 0 && !(b.wait > S.t));
  },
  done: S => S.endT > 2 || S.t > 120,
  count: S => `Шариков: ${S.balls.length}` + (S.capped ? ' · МАКС' : ''),
  draw(c, S, p) {
    this['draw_' + S.lay](c, S, p);
    drawParts(c, S);
    for (const f of S.fl) { c.globalAlpha = clamp(1.4 - f.t * 1.3, 0, 1); this.tag(c, f.x, f.y - 30 - f.t * 110, f.s, f.c, 40 + f.t * 14); }
    c.globalAlpha = 1;
    if (S.flash > 0) { c.globalAlpha = clamp(S.flash * 1.5, 0, 1); this.tag(c, CX, 1050, 'МАКСИМУМ!', '#ffffff', 74); c.globalAlpha = 1; }
  },
  randomize(card, R) {
    const pick = a => a[(R() * a.length) | 0], rg = (a, b, s) => +(Math.round((a + R() * (b - a)) / s) * s).toFixed(2);
    const lay = card.def.layout, o = { ...card.def, layout: lay };
    o.palette = pick(palOpts)[0]; o.glow = R() < .4; o.trail = pick(['0', '0', '10', '36']); o.collide = R() < .85;
    o.values = pick(['x23', 'x23', 'x2', 'big', 'plus', 'mix', 'mix']); o.bounce = rg(.15, .6, .01);
    if (lay === 'spiral') {
      o.turns = rg(3, 6, 1); o.gates = rg(3, 6, 1); o.start = rg(1, 4, 1); o.tubeW = rg(30, 60, 1); o.ballR = rg(7, 13, 1);
      o.spin = rg(.9, 1.9, .05); o.grav = rg(1000, 2400, 10); o.maxBalls = rg(150, 500, 10);
    } else if (lay === 'bowls') {
      o.gates = rg(3, 6, 1); o.start = rg(1, 5, 1); o.tubeW = rg(36, 64, 1); o.ballR = rg(7, 13, 1);
      o.spin = rg(.7, 2, .05); o.grav = rg(900, 2200, 10); o.maxBalls = rg(150, 450, 10);
    } else {
      o.gates = pick([5, 6, 7, 7, 8, 9]); o.turns = rg(6, 12, 1); o.start = rg(2, 8, 1); o.ballR = rg(6, 11, 1);
      o.spin = R() < .4 ? 0 : rg(.4, 1.6, .05); o.grav = rg(900, 2200, 10); o.maxBalls = rg(150, 500, 10);
      if (o.values === 'x2' || o.values === 'plus') o.values = 'x23';
    }
    return o;
  },
};

const base = { start: 2, gates: 5, values: 'x23', turns: 4, tubeW: 50, spin: 1.7, grav: 1600, ballR: 12, bounce: .3, maxBalls: 300, collide: true, palette: 'rainbow', glow: false, trail: '0' };
Z.register('multipliers', E, [
  { id: 'multipliers', title: 'Сколько шариков выкатится?', name: 'Множители: спираль-труба',
    desc: 'Вращающаяся спираль катит шарики по трубе через ворота ×2, ×3 — каждое прохождение даёт новые шарики, все ссыпаются в банку.',
    def: { ...base, layout: 'spiral' } },
  { id: 'multipliersbowls', title: 'Сколько их вывалится из чаш?', name: 'Чаши-множители',
    desc: 'Вложенные чаши качаются, шарики падают через отверстия, и каждое отверстие умножает их число.',
    def: { ...base, layout: 'bowls', start: 3, gates: 4, tubeW: 60, ballR: 11, spin: .9, palette: 'sunset', glow: true } },
  { id: 'multipliersplinko', title: 'Сколько шариков наберётся?', name: 'Плинко-множители',
    desc: 'Шарики скачут по колышкам и падают в лунки ×2, ×3, +5 — оттуда возвращаются наверх размноженными, лунка ×1 оставляет шарик себе.',
    def: { ...base, layout: 'plinko', start: 4, gates: 7, turns: 9, ballR: 9, spin: .6, palette: 'candy', values: 'mix', bounce: .4 } },
]);
})(globalThis.Z);
