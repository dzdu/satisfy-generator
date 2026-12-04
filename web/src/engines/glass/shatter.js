/* glass: the glass sheet: reachability, collisions and cracking. */
import { CX, CY, TAU, clamp, rnd, rr } from '../../core/index.js';
import { CELL, GW, GH, BW, BH, AR, COIN, CHIPV, zig, jagCircle, inPolys, polyArea, crack } from './helpers.js';

/* ---------- glass ---------- */
/* Cells a ball can reach from the spawn point without breaking glass (arena circle + glass only; rings ignored). */
export function reach(S, r) {
  const own = S.own,
    R = new Uint8Array(GW * GH),
    cl = Math.ceil((r * 0.8) / CELL),
    q = [];
  const ok = (i, j) => {
    const x = (i + 0.5) * CELL,
      y = (j + 0.5) * CELL;
    if (Math.hypot(x - CX, y - CY) > AR - r * 0.8) return false;
    for (let b = -cl; b <= cl; b++)
      for (let a = -cl; a <= cl; a++) if (a * a + b * b <= cl * cl && own[(j + b) * GW + i + a]) return false;
    return true;
  };
  const si = Math.floor(S.launch.x / CELL),
    sj = Math.floor(S.launch.y / CELL);
  if (!ok(si, sj)) return R;
  R[sj * GW + si] = 1;
  q.push(si, sj);
  while (q.length) {
    const j = q.pop(),
      i = q.pop();
    for (const [a, b] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      const x = i + a,
        y = j + b,
        k = y * GW + x;
      if (!R[k] && ok(x, y)) {
        R[k] = 1;
        q.push(x, y);
      }
    }
  }
  return R;
}
export function covered(S, cn) {
  // sealed behind glass; a coin riding a rotating ring must be sealed all the way round
  if (!S.ride) return covered1(S, cn);
  const x = cn.x,
    y = cn.y,
    a0 = Math.atan2(y - CY, x - CX),
    R = Math.hypot(x - CX, y - CY);
  let ok = true;
  for (let i = 0; i < 24 && ok; i++) {
    const a = a0 + (i * TAU) / 24;
    ok = covered1(S, { x: CX + Math.cos(a) * R, y: CY + Math.sin(a) * R });
  }
  return ok;
}
export function covered1(S, cn) {
  // no reachable cell within the coin (plus a safety margin)
  const m = COIN + 30,
    i0 = Math.floor((cn.x - m) / CELL),
    i1 = Math.floor((cn.x + m) / CELL),
    j0 = Math.floor((cn.y - m) / CELL),
    j1 = Math.floor((cn.y + m) / CELL);
  for (let j = j0; j <= j1; j++)
    for (let i = i0; i <= i1; i++)
      if (S.reach[j * GW + i] && Math.hypot((i + 0.5) * CELL - cn.x, (j + 0.5) * CELL - cn.y) < m) return false;
  return true;
}
export function isGlass(S, x, y) {
  const i = Math.floor(x / CELL),
    j = Math.floor(y / CELL);
  return i >= 0 && j >= 0 && i < GW && j < GH && S.own[j * GW + i] === 1;
}
export function buildGlass(S) {
  const top = CY - AR - 40,
    bot = CY + AR + 40,
    L = CX - AR - 40,
    R = CX + AR + 40,
    ar = S.arcR,
    step = S.arcStep;
  S.gEdgeR = [];
  let polys, edge; // edge: points of the initial fracture front (for the initial cracks)
  if (S.lay === 'right') {
    const ex = CX + 30,
      P = [[ex, top]];
    zig(P, ex, top, ex, bot, 26, 16);
    edge = P.slice(1);
    P.push([ex, bot], [R, bot], [R, top]);
    polys = [P];
  } else if (S.lay === 'bottom') {
    const yb = CY + ar[0] * 0.55,
      P = [[L, yb]];
    zig(P, L, yb, R, yb, 26, 14);
    edge = P.slice(1);
    P.push([R, yb], [R, bot], [L, bot]);
    polys = [P];
  } else if (S.lay === 'ring') {
    const k = ar.length >= 5 ? 1 : 0,
      rA = ar[k] + step * 0.5,
      rB = ar[Math.min(ar.length - 2, k + 2)] + step * 0.5;
    const o = jagCircle(CX, CY, rB, 12),
      i = jagCircle(CX, CY, rA, 12);
    polys = [o, i];
    edge = o.concat(i);
    S.gEdgeR = [rA, rB];
  } else {
    // core
    const rA = ar[Math.min(ar.length - 3, 2)] + step * 0.5,
      o = jagCircle(CX, CY, rA, 14);
    polys = [o];
    edge = o;
    S.gEdgeR = [rA];
  }
  S.gpolys = polys;
  S.own = new Uint8Array(GW * GH);
  S.bc = new Uint16Array(BW * BH);
  let n = 0;
  const i0 = Math.floor((CX - AR) / CELL),
    i1 = Math.ceil((CX + AR) / CELL),
    j0 = Math.floor((CY - AR) / CELL),
    j1 = Math.ceil((CY + AR) / CELL);
  for (let j = j0; j <= j1; j++)
    for (let i = i0; i <= i1; i++) {
      const x = (i + 0.5) * CELL,
        y = (j + 0.5) * CELL;
      if (Math.hypot(x - CX, y - CY) > AR || !inPolys(x, y, polys)) continue;
      S.own[j * GW + i] = 1;
      S.bc[(j >> 3) * BW + (i >> 3)]++;
      n++;
    }
  S.g0 = n;
  S.gn = n;
  S.gops = [];
  S.gdone = 0;
  S.hits = [];
  S.cracks = [];
  S.sh = [];
  const init = []; // initial cracks along the fracture front, pointing into the glass
  for (let q = 0; q < edge.length; q += 2) {
    const [x, y] = edge[q];
    if (Math.hypot(x - CX, y - CY) > AR - 8) continue;
    let best = null;
    for (let t = 0; t < 8; t++) {
      const a = (t * TAU) / 8;
      if (isGlass(S, x + Math.cos(a) * 20, y + Math.sin(a) * 20)) {
        best = a;
        break;
      }
    }
    if (best !== null) for (let c = 0; c < 2; c++) init.push(...crack(x, y, best + rr(-0.8, 0.8), rr(20, 110)));
  }
  S.gops.push({ t: 'cracks', cr: init });
}
export function glassHit(S, p, b, e) {
  const r = b.r,
    x0 = Math.max(0, Math.floor((b.x - r) / CELL)),
    x1 = Math.min(GW - 1, Math.floor((b.x + r) / CELL));
  const y0 = Math.max(0, Math.floor((b.y - r) / CELL)),
    y1 = Math.min(GH - 1, Math.floor((b.y + r) / CELL));
  if (x0 > x1 || y0 > y1) return;
  let any = 0;
  for (let j = y0 >> 3; j <= y1 >> 3; j++) for (let i = x0 >> 3; i <= x1 >> 3; i++) any += S.bc[j * BW + i];
  if (!any) return;
  const own = S.own,
    r2 = r * r;
  let sx = 0,
    sy = 0,
    dm = 0;
  for (let j = y0; j <= y1; j++)
    for (let i = x0; i <= x1; i++) {
      if (!own[j * GW + i]) continue;
      const qx = clamp(b.x, i * CELL, i * CELL + CELL),
        qy = clamp(b.y, j * CELL, j * CELL + CELL);
      let dx = b.x - qx,
        dy = b.y - qy;
      const d2 = dx * dx + dy * dy;
      if (d2 >= r2) continue;
      let d = Math.sqrt(d2),
        dep;
      if (d > 1e-6) {
        dx /= d;
        dy /= d;
        dep = r - d;
      } else {
        dx = b.x - (i + 0.5) * CELL;
        dy = b.y - (j + 0.5) * CELL;
        d = Math.hypot(dx, dy);
        if (d < 1e-6) {
          dx = -b.vx;
          dy = -b.vy;
          d = Math.hypot(dx, dy) || 1;
        }
        dx /= d;
        dy /= d;
        dep = r;
      }
      sx += dx * dep;
      sy += dy * dep;
      if (dep > dm) dm = dep;
    }
  if (!dm) return;
  const l = Math.hypot(sx, sy);
  if (l < 1e-9) return;
  const nx = sx / l,
    ny = sy / l,
    vn = b.vx * nx + b.vy * ny;
  b.x += nx * dm;
  b.y += ny * dm;
  if (vn < 0) {
    b.vx -= (1 + e) * vn * nx;
    b.vy -= (1 + e) * vn * ny;
    if (-vn > CHIPV && b.cd <= 0 && !S.fin) {
      b.cd = 0.08;
      hitGlass(S, p, b.x - nx * r, b.y - ny * r, nx, ny);
    }
  }
}
/* A hit at contact point (px,py); (nx,ny) points from the glass to the ball. After `hard` hits near the same spot
   a jagged chunk polygon with the area of chip% of the original sheet, centred a bit inside the glass, breaks out. */
export function hitGlass(S, p, px, py, nx, ny) {
  const tA = (S.g0 * CELL * CELL * p.chip) / 100,
    r0 = Math.sqrt(tA / Math.PI),
    hard = Math.max(1, Math.round(p.hard));
  if (hard > 1) {
    let cr = null;
    for (const q of S.cracks)
      if (Math.hypot(q.x - px, q.y - py) < r0) {
        cr = q;
        break;
      }
    if (!cr) {
      cr = { x: px, y: py, n: 0 };
      S.cracks.push(cr);
    }
    if (++cr.n < hard) {
      const lines = [];
      for (let k = 0; k < 5; k++) lines.push(...crack(px, py, Math.atan2(-ny, -nx) + rr(-1.2, 1.2), rr(0.5, 1.2) * r0));
      S.gops.push({ t: 'cracks', cr: lines });
      S.hits.push({ x: px, y: py, rem: 0 });
      S.sfx(12, 0.06);
      shards(S, px, py, nx, ny, 3);
      return;
    }
    S.cracks.splice(S.cracks.indexOf(cr), 1);
  }
  const cx = px - nx * r0 * 0.55,
    cy = py - ny * r0 * 0.55,
    nv = 9 + ((rnd() * 6) | 0),
    a0 = rnd() * TAU,
    P = [];
  for (let k = 0; k < nv; k++) {
    const a = a0 + ((k + rr(-0.35, 0.35)) * TAU) / nv,
      f = k % 2 ? rr(0.45, 0.8) : rr(0.95, 1.5);
    P.push([Math.cos(a) * f, Math.sin(a) * f]);
  }
  const sc = Math.sqrt(tA / polyArea(P));
  for (const q of P) {
    q[0] = cx + q[0] * sc;
    q[1] = cy + q[1] * sc;
  }
  let mx = 1e9,
    Mx = -1e9,
    my = 1e9,
    My = -1e9;
  for (const q of P) {
    mx = Math.min(mx, q[0]);
    Mx = Math.max(Mx, q[0]);
    my = Math.min(my, q[1]);
    My = Math.max(My, q[1]);
  }
  const own = S.own,
    polys = [P];
  let rem = 0,
    sx = 0,
    sy = 0;
  for (let j = Math.max(0, Math.floor(my / CELL)); j <= Math.min(GH - 1, Math.floor(My / CELL)); j++)
    for (let i = Math.max(0, Math.floor(mx / CELL)); i <= Math.min(GW - 1, Math.floor(Mx / CELL)); i++) {
      const k = j * GW + i;
      if (!own[k]) continue;
      const x = (i + 0.5) * CELL,
        y = (j + 0.5) * CELL;
      if (!inPolys(x, y, polys)) continue;
      own[k] = 0;
      S.bc[(j >> 3) * BW + (i >> 3)]--;
      rem++;
      sx += x;
      sy += y;
    }
  S.gn -= rem;
  S.hits.push({
    x: px,
    y: py,
    cx,
    cy,
    r0,
    poly: P,
    rem,
    tgt: tA / (CELL * CELL),
    mx: rem ? sx / rem : cx,
    my: rem ? sy / rem : cy,
  });
  if (!rem) return;
  const lines = [];
  for (const q of P)
    for (let c = 0; c < 2; c++)
      if (rnd() < 0.8)
        lines.push(...crack(q[0], q[1], Math.atan2(q[1] - cy, q[0] - cx) + rr(-0.7, 0.7), rr(0.3, 1.1) * r0));
  S.gops.push({ t: 'chunk', poly: P, cr: lines });
  shards(S, cx, cy, nx, ny, 10 + Math.min(14, rem / 40));
  S.sfx(11 + ((rnd() * 5) | 0), 0.16);
}
export function shards(S, x, y, nx, ny, n) {
  for (let q = 0; q < n && S.sh.length < 500; q++) {
    const s = rr(120, 520),
      a = Math.atan2(ny, nx) + rr(-1.4, 1.4);
    S.sh.push({
      x: x + rr(-14, 14),
      y: y + rr(-14, 14),
      vx: Math.cos(a) * s,
      vy: Math.sin(a) * s,
      a: rnd() * TAU,
      va: rr(-12, 12),
      s: rr(3, 9),
      k: rr(0.3, 0.8),
      l: rr(0.6, 1.1),
    });
  }
}
