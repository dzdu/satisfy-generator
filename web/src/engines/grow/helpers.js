/* grow: shared constants and geometry helpers. */
import { ARENA, CX, CY, H, TAU, W, clamp, rnd } from '../../core/index.js';

/* ---------- container shapes: exact signed distance (px, negative inside), local coords ---------- */
export const SQ_A = 420,
  SQ_RC = 46,
  HEX_R = 425,
  HEART_S = 760,
  HEART_C = 0.56;
export function sdHeart(x, y) {
  // IQ heart: y up, tip at origin, top ~1.104
  x = Math.abs(x);
  if (y + x > 1) return Math.hypot(x - 0.25, y - 0.75) - Math.SQRT2 / 4;
  const m = 0.5 * Math.max(x + y, 0),
    a = x * x + (y - 1) * (y - 1),
    b = (x - m) * (x - m) + (y - m) * (y - m);
  return Math.sqrt(Math.min(a, b)) * Math.sign(x - y);
}
export const SDF = {
  circle: (u, v) => Math.hypot(u, v) - ARENA,
  square: (u, v) => {
    const qx = Math.abs(u) - SQ_A + SQ_RC,
      qy = Math.abs(v) - SQ_A + SQ_RC;
    return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - SQ_RC;
  },
  hex: (u, v) => {
    // pointy top/bottom (flat sides left/right), inradius HEX_R
    let px = Math.abs(v),
      py = Math.abs(u);
    const kx = -0.866025404,
      ky = 0.5,
      kz = 0.577350269;
    const d = 2 * Math.min(kx * px + ky * py, 0);
    px -= d * kx;
    py -= d * ky;
    px -= clamp(px, -kz * HEX_R, kz * HEX_R);
    py -= HEX_R;
    return Math.hypot(px, py) * Math.sign(py);
  },
  heart: (u, v) => sdHeart(u / HEART_S, HEART_C - v / HEART_S) * HEART_S,
};
export const boxCache = {};
export function makeBox(shape) {
  if (!SDF[shape]) shape = 'circle';
  if (boxCache[shape]) return boxCache[shape];
  const f = SDF[shape],
    N = 720,
    pts = new Float32Array(N * 2);
  let maxR = 0;
  for (let i = 0; i < N; i++) {
    // boundary by bisection along rays from the centre (all shapes are star-shaped)
    const a = -Math.PI / 2 + (i * TAU) / N,
      ux = Math.cos(a),
      uy = Math.sin(a);
    let lo = 0,
      hi = 700;
    for (let k = 0; k < 34; k++) {
      const m = (lo + hi) / 2;
      if (f(ux * m, uy * m) < 0) lo = m;
      else hi = m;
    }
    pts[i * 2] = ux * lo;
    pts[i * 2 + 1] = uy * lo;
    maxR = Math.max(maxR, lo);
  }
  let area = 0,
    per = 0;
  for (let i = 0; i < N; i++) {
    const j = (i + 1) % N,
      x1 = pts[i * 2],
      y1 = pts[i * 2 + 1],
      x2 = pts[j * 2],
      y2 = pts[j * 2 + 1];
    area += x1 * y2 - x2 * y1;
    per += Math.hypot(x2 - x1, y2 - y1);
  }
  return (boxCache[shape] = { shape, f, pts, N, area: Math.abs(area) / 2, per, maxR });
}
// signed distance + outward unit normal (numeric gradient), screen coords
export function wallN(box, x, y) {
  const u = x - CX,
    v = y - CY,
    d = box.f(u, v),
    e = 0.5;
  let nx = box.f(u + e, v) - box.f(u - e, v),
    ny = box.f(u, v + e) - box.f(u, v - e);
  const l = Math.hypot(nx, ny);
  if (l > 1e-6) {
    nx /= l;
    ny /= l;
  } else {
    const q = Math.hypot(u, v) || 1;
    nx = u / q;
    ny = v / q;
  }
  return [d, nx, ny];
}
/* ---------- growth curves: target fill (relative to the fill target) at u = t / T ---------- */
export const beats = (p) => Math.max(4, Math.round(p.time * 0.75));
export function curve(p, u) {
  if (u >= 1) return p.curve === 'accel' ? 1 + 2 * (u - 1) : u;
  if (p.curve === 'accel') return u * u;
  if (p.curve === 'pulse') {
    const nb = beats(p),
      w = u * nb,
      j = Math.floor(w),
      f = w - j;
    return (j + (f < 0.32 ? 1 - (1 - f / 0.32) ** 3 : 1)) / nb;
  }
  return u;
}
/* ---------- pair relaxation ---------- */
export const GX0 = -300,
  GY0 = -300,
  GW = W + 600,
  GH = H + 600;
export function buildPairs(S, B, margin) {
  let mr = 4;
  for (const b of B) if (b.r > mr) mr = b.r;
  const cs = Math.max(12, 2 * mr + margin + 1),
    gw = Math.ceil(GW / cs),
    gh = Math.ceil(GH / cs),
    nc = gw * gh,
    n = B.length;
  if (!S.head || S.head.length < nc) S.head = new Int32Array(nc);
  if (!S.next || S.next.length < n) {
    S.next = new Int32Array(n * 2 + 64);
    S.cxs = new Int32Array(n * 2 + 64);
    S.cys = new Int32Array(n * 2 + 64);
  }
  const head = S.head,
    next = S.next,
    cxs = S.cxs,
    cys = S.cys;
  head.fill(-1, 0, nc);
  for (let i = 0; i < n; i++) {
    const b = B[i],
      gx = clamp(Math.floor((b.x - GX0) / cs), 0, gw - 1),
      gy = clamp(Math.floor((b.y - GY0) / cs), 0, gh - 1);
    cxs[i] = gx;
    cys[i] = gy;
    const c = gy * gw + gx;
    next[i] = head[c];
    head[c] = i;
  }
  let np = 0,
    pr = S.pr && S.pr.length >= n * 8 ? S.pr : (S.pr = new Int32Array(n * 24 + 256));
  for (let i = 0; i < n; i++) {
    const b = B[i],
      gx = cxs[i],
      gy = cys[i];
    for (let oy = -1; oy <= 1; oy++) {
      const yy = gy + oy;
      if (yy < 0 || yy >= gh) continue;
      for (let ox = -1; ox <= 1; ox++) {
        const xx = gx + ox;
        if (xx < 0 || xx >= gw) continue;
        for (let j = head[yy * gw + xx]; j >= 0; j = next[j]) {
          if (j <= i) continue;
          const o = B[j],
            m = b.r + o.r + margin,
            dx = o.x - b.x,
            dy = o.y - b.y;
          if (dx * dx + dy * dy >= m * m) continue;
          if (np * 2 + 2 > pr.length) {
            const q = new Int32Array(pr.length * 2);
            q.set(pr);
            pr = S.pr = q;
          }
          pr[np * 2] = i;
          pr[np * 2 + 1] = j;
          np++;
        }
      }
    }
  }
  return np;
}
/* `iters` passes: pair overlaps (mass-weighted position correction; restitution impulse on pass 0) + walls.
   Records b.ov = max penetration / r seen in the final pass (the "pressure" that gates growth). */
export function relax(S, B, iters, e, box, ew) {
  const np = buildPairs(S, B, 3),
    pr = S.pr;
  for (const b of B) {
    b.w = 1 / b.r;
    b.ov = 0;
  } // inverse mass ~ 1/r: big balls dominate, but corrections still converge
  S.ovMax = 0;
  for (let it = 0; it < iters; it++) {
    const last = it === iters - 1,
      rel = it === 0 ? 1 : 0.9;
    for (let k = 0; k < np; k++) {
      const b = B[pr[k * 2]],
        o = B[pr[k * 2 + 1]],
        dx = o.x - b.x,
        dy = o.y - b.y,
        mm = b.r + o.r,
        d2 = dx * dx + dy * dy;
      if (d2 >= mm * mm) continue;
      let d = Math.sqrt(d2),
        nx,
        ny;
      if (d < 1e-6) {
        const a = rnd() * TAU;
        nx = Math.cos(a);
        ny = Math.sin(a);
        d = 0;
      } else {
        nx = dx / d;
        ny = dy / d;
      }
      const pen = mm - d,
        ws = b.w + o.w,
        cb = (pen * rel * b.w) / ws,
        co = (pen * rel * o.w) / ws;
      if (last) {
        const q1 = pen / b.r,
          q2 = pen / o.r;
        if (q1 > b.ov) b.ov = q1;
        if (q2 > o.ov) o.ov = q2;
      }
      b.x -= nx * cb;
      b.y -= ny * cb;
      o.x += nx * co;
      o.y += ny * co;
      if (it === 0) {
        const vn = (o.vx - b.vx) * nx + (o.vy - b.vy) * ny;
        if (vn < 0) {
          const j = (-(1 + e) * vn) / ws;
          b.vx -= j * b.w * nx;
          b.vy -= j * b.w * ny;
          o.vx += j * o.w * nx;
          o.vy += j * o.w * ny;
        }
      }
    }
    if (box)
      for (const b of B) {
        if (box.f(b.x - CX, b.y - CY) + b.r <= 0) continue;
        const [d, nx, ny] = wallN(box, b.x, b.y),
          pen = d + b.r;
        if (last && pen / b.r > b.ov) b.ov = pen / b.r;
        b.x -= nx * pen;
        b.y -= ny * pen;
        if (it === 0) {
          const vn = b.vx * nx + b.vy * ny;
          if (vn > 0) {
            b.vx -= (1 + ew) * vn * nx;
            b.vy -= (1 + ew) * vn * ny;
          }
        }
      }
  }
  for (const b of B) if (b.ov > S.ovMax) S.ovMax = b.ov;
}
// hard wall projection after relaxation: guarantees every ball is inside the container
export function clampIn(box, B) {
  for (const b of B) {
    if (box.f(b.x - CX, b.y - CY) + b.r <= 0) continue;
    for (let k = 0; k < 3; k++) {
      const [d, nx, ny] = wallN(box, b.x, b.y);
      if (d + b.r <= 0) break;
      b.x -= nx * (d + b.r + 0.05);
      b.y -= ny * (d + b.r + 0.05);
    }
  }
}
