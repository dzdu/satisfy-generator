/* shaft: shared constants and geometry helpers. */
import { TAU, clamp } from '../../core/index.js';

/* ===== Shapes (local vertices in units of r; null = circle) ===== */
export const POLY = (n, R, a0) =>
  Array.from({ length: n }, (_, i) => [Math.cos(a0 + (i * TAU) / n) * R, Math.sin(a0 + (i * TAU) / n) * R]);
export const SHP = {
  circle: { v: null, ro: 1, ri: 1, k: 0.5 },
  tri: { v: POLY(3, 1.38, -Math.PI / 2), ro: 1.38, ri: 0.69, k: 0.33 },
  square: { v: POLY(4, 1.25, -Math.PI / 4), ro: 1.25, ri: 0.884, k: 0.33, a0: -Math.PI / 4 },
  star: {
    v: Array.from({ length: 10 }, (_, i) => {
      const a = -Math.PI / 2 + (i * TAU) / 10,
        q = i % 2 ? 0.62 : 1.4;
      return [Math.cos(a) * q, Math.sin(a) * q];
    }),
    ro: 1.4,
    ri: 0.6,
    k: 0.3,
  },
};
export const SHAPES = ['circle', 'tri', 'square', 'star'];
for (const k of SHAPES) {
  // outward unit normals of the (convex hull) edges
  const d = SHP[k];
  if (!d.v) continue;
  const h = k === 'star' ? d.v.filter((_, i) => i % 2 === 0) : d.v;
  d.en = h.map(([x, y], i) => {
    const [x2, y2] = h[(i + 1) % h.length],
      l = Math.hypot(y2 - y, x - x2);
    return [(y2 - y) / l, (x - x2) / l];
  });
}
export const VMAX = 2600,
  BAND = 24;
// distance from the body centre to its boundary along unit direction (ux,uy) (world)
export function rho(b, ux, uy) {
  const v = b.v;
  if (!v) return b.r;
  const lx = ux * b.ca + uy * b.sa,
    ly = -ux * b.sa + uy * b.ca,
    n = v.length;
  let a = Math.atan2(ly, lx) - b.a0;
  a = ((a % TAU) + TAU) % TAU;
  const k = Math.min(n - 1, Math.floor(a / (TAU / n))),
    p = v[k],
    q = v[(k + 1) % n];
  const ex = q[0] - p[0],
    ey = q[1] - p[1],
    den = lx * ey - ly * ex;
  return den > 1e-9 ? (p[0] * q[1] - p[1] * q[0]) / den : b.ro;
}
// support: max extent along world direction (nx,ny); sets SX,SY = world offset of that vertex
export let SX = 0,
  SY = 0;
export function support(b, nx, ny) {
  const v = b.v;
  if (!v) {
    SX = nx * b.r;
    SY = ny * b.r;
    return b.r;
  }
  let best = -1e9;
  for (const [x, y] of v) {
    const wx = x * b.ca - y * b.sa,
      wy = x * b.sa + y * b.ca,
      d = wx * nx + wy * ny;
    if (d > best) {
      best = d;
      SX = wx;
      SY = wy;
    }
  }
  return best;
}
// rigid contact: push out by pen along n, impulse at offset (rx,ry) against a wall moving with (wvx,wvy)
export function contact(b, nx, ny, pen, rx, ry, wvx, wvy, e, mu) {
  b.x += nx * pen;
  b.y += ny * pen;
  const vcx = b.vx - b.w * ry - wvx,
    vcy = b.vy + b.w * rx - wvy,
    vn = vcx * nx + vcy * ny;
  if (vn >= 0) return 0;
  const im = 1 / b.m,
    iI = 1 / b.I,
    rn = rx * ny - ry * nx,
    ee = vn > -70 ? 0 : e;
  const jn = (-(1 + ee) * vn) / (im + rn * rn * iI);
  b.vx += jn * nx * im;
  b.vy += jn * ny * im;
  b.w += rn * jn * iI;
  const tx = -ny,
    ty = nx,
    vt = (b.vx - b.w * ry - wvx) * tx + (b.vy + b.w * rx - wvy) * ty,
    rt = rx * ty - ry * tx;
  const jt = clamp(-vt / (im + rt * rt * iI), -mu * jn, mu * jn);
  b.vx += jt * tx * im;
  b.vy += jt * ty * im;
  b.w = clamp(b.w + rt * jt * iI, -30, 30);
  return -vn;
}
// body vs a point (spike tip, bar end cap, bumper) of radius th
export function vertHit(b, px, py, th, wvx, wvy, e, mu) {
  const dx = b.x - px,
    dy = b.y - py,
    d = Math.hypot(dx, dy);
  if (d >= b.ro + th || d < 1e-6) return -1;
  const nx = dx / d,
    ny = dy / d,
    r = rho(b, -nx, -ny),
    pen = r + th - d;
  if (pen <= 0) return -1;
  return contact(b, nx, ny, pen, -nx * r, -ny * r, wvx, wvy, e, mu);
}
// polygon vs a convex wall corner P (spike tip, floor peak, exit edge) = the wedge behind both faces (inward normals n1, n2).
// Separating-axis test on the two face normals + the shape's (hull) edge normals that point into the wedge's normal cone,
// so a thin tip can never skewer a shape and get stuck poking out of its far side.
export function wedgeHit(b, px, py, n1x, n1y, n2x, n2y, wvx, e, mu) {
  if (Math.hypot(b.x - px, b.y - py) >= b.ro) return -1;
  const V = b.v,
    ca = b.ca,
    sa = b.sa;
  let o1 = -1e9,
    o2 = -1e9,
    c1x = 0,
    c1y = 0,
    c2x = 0,
    c2y = 0;
  for (const [x, y] of V) {
    const wx = x * ca - y * sa,
      wy = x * sa + y * ca,
      rx = b.x + wx - px,
      ry = b.y + wy - py;
    const d1 = -(rx * n1x + ry * n1y),
      d2 = -(rx * n2x + ry * n2y);
    if (d1 > o1) {
      o1 = d1;
      c1x = wx;
      c1y = wy;
    }
    if (d2 > o2) {
      o2 = d2;
      c2x = wx;
      c2y = wy;
    }
  }
  if (o1 <= 0 || o2 <= 0) return -1;
  let best = o1,
    ax = n1x,
    ay = n1y,
    cx = c1x,
    cy = c1y;
  if (o2 < best) {
    best = o2;
    ax = n2x;
    ay = n2y;
    cx = c2x;
    cy = c2y;
  }
  const det = n1x * n2y - n1y * n2x;
  if (Math.abs(det) > 1e-9)
    for (const [lx, ly] of b.en) {
      const wx = lx * ca - ly * sa,
        wy = lx * sa + ly * ca,
        al = (wx * n2y - wy * n2x) / det,
        be = (n1x * wy - n1y * wx) / det;
      if (al < -1e-9 || be < -1e-9) continue; // wedge unbounded along this axis
      let mn = 1e9;
      for (const [x, y] of V) {
        const q = (b.x + x * ca - y * sa - px) * wx + (b.y + x * sa + y * ca - py) * wy;
        if (q < mn) mn = q;
      }
      const ov = -mn;
      if (ov <= 0) return -1;
      if (ov < best) {
        best = ov;
        ax = wx;
        ay = wy;
        cx = px - b.x;
        cy = py - b.y;
      }
    }
  return contact(b, ax, ay, best, cx, cy, wvx, 0, e, mu);
}
// body vs the face of a segment (thickness th); returns impact speed or -1.
// With an inward normal (inx,iny) the face is one-sided: a centre behind it is left to the safety net.
// Polygons: the deepest of the vertices that project onto the segment; corners past the ends are left to vertHit.
export function faceHit(b, x1, y1, x2, y2, th, wv1x, wv1y, wv2x, wv2y, e, mu, inx, iny) {
  const ex = x2 - x1,
    ey = y2 - y1,
    l2 = ex * ex + ey * ey;
  if (l2 < 1e-6) return -1;
  const t = ((b.x - x1) * ex + (b.y - y1) * ey) / l2,
    sl = (b.ro + th) / Math.sqrt(l2);
  if (t <= -sl || t >= 1 + sl) return -1;
  let nx, ny, d;
  if (inx !== undefined) {
    d = (b.x - x1) * inx + (b.y - y1) * iny;
    if (d >= b.ro + th) return -1;
    // centre behind the face: inside the face's slab means it tunnelled (safety net); outside the slab a corner of the
    // shape may still be stuck in the wall next to a convex corner (e.g. the exit edge): handled below if really in the wall
    if (d <= 0 && (!b.v || d <= -b.ro || (t >= 0 && t <= 1))) return -1;
    nx = inx;
    ny = iny;
  } else {
    const tc = clamp(t, 0, 1),
      dx = b.x - x1 - ex * tc,
      dy = b.y - y1 - ey * tc;
    d = Math.hypot(dx, dy);
    if (d >= b.ro + th || d < 1e-6 || t <= 0 || t >= 1) return -1;
    nx = dx / d;
    ny = dy / d;
  }
  let best = -1e9,
    cx = 0,
    cy = 0;
  if (!b.v) {
    if (t <= 0 || t >= 1) return -1;
    best = b.r;
    cx = -nx * b.r;
    cy = -ny * b.r;
  } else
    for (const [x, y] of b.v) {
      const wx = x * b.ca - y * b.sa,
        wy = x * b.sa + y * b.ca,
        tv = ((b.x + wx - x1) * ex + (b.y + wy - y1) * ey) / l2;
      if (tv < 0 || tv > 1) continue;
      const s = -(wx * nx + wy * ny);
      if (s <= best) continue;
      if (d <= 0 && (s + th - d <= 0 || INSIDE(b.x + wx, b.y + wy))) continue;
      best = s;
      cx = wx;
      cy = wy;
    }
  const pen = best + th - d;
  if (pen <= 0) return -1;
  const tt = clamp(t, 0, 1);
  return contact(b, nx, ny, pen, cx, cy, wv1x + (wv2x - wv1x) * tt, wv1y + (wv2y - wv1y) * tt, e, mu);
}
export let INSIDE = () => true; // set per step: point-in-free-region test
export function setInside(fn) {
  INSIDE = fn;
}
// two bodies
export function pairHit(a, b, e, mu) {
  const dx = b.x - a.x,
    dy = b.y - a.y,
    d = Math.hypot(dx, dy);
  if (d >= a.ro + b.ro || d < 1e-6) return 0;
  const ux = dx / d,
    uy = dy / d,
    ra = rho(a, ux, uy),
    rb = rho(b, -ux, -uy);
  if (ra + rb - d <= 0) return 0;
  const pen = Math.min(ra + rb - d, 0.35 * Math.min(a.ri, b.ri)); // capped: never shove a centre through a wall
  const ima = 1 / a.m,
    imb = 1 / b.m,
    sm = ima + imb;
  a.x -= (ux * pen * ima) / sm;
  a.y -= (uy * pen * ima) / sm;
  b.x += (ux * pen * imb) / sm;
  b.y += (uy * pen * imb) / sm;
  const rax = ux * ra,
    ray = uy * ra,
    rbx = -ux * rb,
    rby = -uy * rb;
  let rvx = b.vx - b.w * rby - (a.vx - a.w * ray),
    rvy = b.vy + b.w * rbx - (a.vy + a.w * rax);
  const vn = rvx * ux + rvy * uy;
  if (vn >= 0) return 0;
  const jn = (-(1 + (vn > -70 ? 0 : e)) * vn) / sm;
  a.vx -= jn * ux * ima;
  a.vy -= jn * uy * ima;
  b.vx += jn * ux * imb;
  b.vy += jn * uy * imb;
  const tx = -uy,
    ty = ux;
  rvx = b.vx - b.w * rby - (a.vx - a.w * ray);
  rvy = b.vy + b.w * rbx - (a.vy + a.w * rax);
  const vt = rvx * tx + rvy * ty,
    rat = rax * ty - ray * tx,
    rbt = rbx * ty - rby * tx;
  const jt = clamp(-vt / (sm + (rat * rat) / a.I + (rbt * rbt) / b.I), -mu * jn, mu * jn);
  a.vx -= jt * tx * ima;
  a.vy -= jt * ty * ima;
  a.w = clamp(a.w - (rat * jt) / a.I, -30, 30);
  b.vx += jt * tx * imb;
  b.vy += jt * ty * imb;
  b.w = clamp(b.w + (rbt * jt) / b.I, -30, 30);
  return -vn;
}
/* ===== Spike profiles: points after the wall point (0,y0), ending at (0,y1); x is towards the shaft (×s) ===== */
export function profile(style, s, y0, y1, dep) {
  const seg = y1 - y0,
    mid = (y0 + y1) / 2;
  if (style === 'saw')
    return [
      [s * dep, y1 - seg * 0.14],
      [0, y1],
    ];
  if (style === 'teeth') {
    const th = seg * 0.62,
      rise = dep * 0.42;
    return [
      [s * dep, y0 + rise],
      [s * dep, y0 + th],
      [0, y0 + th],
      [0, y1],
    ];
  }
  if (style === 'round') {
    // triangle with a big fillet at the tip -> dome
    const T = [s * dep, mid],
      la = Math.hypot(dep, seg / 2),
      ua = [(-s * dep) / la, -seg / 2 / la],
      ub = [(-s * dep) / la, seg / 2 / la];
    const g = Math.acos(clamp(ua[0] * ub[0] + ua[1] * ub[1], -1, 1)) / 2,
      lt = la * 0.55,
      bl = Math.hypot(ua[0] + ub[0], ua[1] + ub[1]);
    const bx = (ua[0] + ub[0]) / bl,
      by = (ua[1] + ub[1]) / bl,
      oc = lt / Math.cos(g),
      O = [T[0] + bx * oc, T[1] + by * oc],
      rad = lt * Math.tan(g);
    const P1 = [T[0] + ua[0] * lt, T[1] + ua[1] * lt],
      P2 = [T[0] + ub[0] * lt, T[1] + ub[1] * lt];
    const a1 = Math.atan2(P1[1] - O[1], P1[0] - O[0]);
    let da = Math.atan2(P2[1] - O[1], P2[0] - O[0]) - a1;
    while (da > Math.PI) da -= TAU;
    while (da < -Math.PI) da += TAU;
    const out = [P1];
    for (let k = 1; k < 7; k++)
      out.push([O[0] + Math.cos(a1 + (da * k) / 7) * rad, O[1] + Math.sin(a1 + (da * k) / 7) * rad]);
    out.push(P2, [0, y1]);
    return out;
  }
  return [
    [s * dep, mid],
    [0, y1],
  ]; // tri
}
export const maxDep = (style, seg) =>
  style === 'teeth' ? (seg * 0.62 - 8) / 0.42 : style === 'saw' ? seg * 1.8 : seg * 1.4;
export const MULTC = { 1: '#ffd23f', 2: '#4dff7a', 3: '#3fd8ff', 4: '#ff5cf0', 5: '#ff8a3d' };

/* Body-body collisions through a uniform grid with cells of size `cs` (each pair is resolved once). */
export function collidePairs(B, cs, e) {
  const m = new Map();
  for (let i = 0; i < B.length; i++) {
    const kk = Math.floor(B[i].x / cs) * 4096 + Math.floor(B[i].y / cs);
    let a = m.get(kk);
    if (!a) m.set(kk, (a = []));
    a.push(i);
  }
  for (let i = 0; i < B.length; i++) {
    const b = B[i],
      gx = Math.floor(b.x / cs),
      gy = Math.floor(b.y / cs);
    for (let ox = -1; ox <= 1; ox++)
      for (let oy = -1; oy <= 1; oy++) {
        const a = m.get((gx + ox) * 4096 + gy + oy);
        for (const j of a || []) if (j > i) pairHit(b, B[j], e, 0.08);
      }
  }
}
