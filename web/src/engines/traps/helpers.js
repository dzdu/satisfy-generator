/* traps: shared constants and geometry helpers. */
import { ARENA, CX, CY, TAU, burst, clamp, pal, rnd, rr, wrap } from '../../core/index.js';

export const VMAX = 1700; // speed cap (px/s): keeps per-step travel well below wall thickness + radius
export const WIN = 0.2; // squeeze window: touching two different traps within this time = squeezed
export const SQZ = 3; // ...or touching one trap while the other trap's wall is closer than (SQZ-1)·r
export const T_RING = 0.45,
  T_POP = 0.22;
export const MAX_RING = 70,
  MAX_PARTS = 1400;
/* ===== Geometry ===== */
// Gaps of an arc trap, widened by the finale "opening" (t.open 0..1 → arc vanishes).
export function gapsOf(t) {
  if (!t.open) return t.gaps;
  const full = Math.PI / t.gaps.length;
  return t.gaps.map((g) => ({ c: g.c, h: g.h + (full - g.h) * t.open }));
}
// Penetration depth of a disc (x,y,r) into trap t's solid walls (>0 = overlapping).
export function penTrap(x, y, r, t) {
  if (t.open >= 0.999) return -1e9;
  if (t.bars) {
    const L = t.R * (1 - t.open);
    let m = -1e9;
    for (const f of t.bars) {
      const ux = Math.cos(t.rot + f),
        uy = Math.sin(t.rot + f),
        s = clamp((x - t.x) * ux + (y - t.y) * uy, -L, L);
      m = Math.max(m, r + t.ht - Math.hypot(x - t.x - ux * s, y - t.y - uy * s));
    }
    return m;
  }
  const dx = x - t.x,
    dy = y - t.y,
    d = Math.hypot(dx, dy),
    a = Math.atan2(dy, dx) - t.rot;
  for (const g of gapsOf(t))
    if (Math.abs(wrap(a - g.c)) < g.h) {
      let m = -1e9;
      for (const s of [-1, 1]) {
        const ea = g.c + s * g.h + t.rot;
        m = Math.max(m, r + t.ht - Math.hypot(x - t.x - Math.cos(ea) * t.R, y - t.y - Math.sin(ea) * t.R));
      }
      return m;
    }
  return r + t.ht - Math.abs(d - t.R);
}
export function penAll(S, x, y, r) {
  let m = Math.hypot(x - CX, y - CY) + r - ARENA;
  for (const t of S.traps) m = Math.max(m, penTrap(x, y, r, t));
  return m;
}
export const free = (S, x, y, r) => penAll(S, x, y, r) < -1;
export function pathFree(S, x1, y1, x2, y2, r) {
  for (let i = 1; i <= 8; i++) {
    const k = i / 8;
    if (penAll(S, x1 + (x2 - x1) * k, y1 + (y2 - y1) * k, r) > 0) return false;
  }
  return true;
}
/* ===== Collisions with moving walls ===== */
export function bounceW(b, nx, ny, wx, wy) {
  const vn = (b.vx - wx) * nx + (b.vy - wy) * ny;
  if (vn < 0) {
    b.vx -= 2 * vn * nx;
    b.vy -= 2 * vn * ny;
  }
}
// Push ball out of a round point (cap / bar section) of trap t; the wall moves with the trap's rotation.
export function pushPt(b, t, px, py, rad) {
  const dx = b.x - px,
    dy = b.y - py,
    d = Math.hypot(dx, dy),
    m = b.r + rad;
  if (d >= m) return false;
  let nx, ny;
  if (d > 1e-6) {
    nx = dx / d;
    ny = dy / d;
  } else {
    const q = Math.hypot(b.x - t.x, b.y - t.y) || 1;
    nx = (b.x - t.x) / q;
    ny = (b.y - t.y) / q;
  }
  b.x = px + nx * m;
  b.y = py + ny * m;
  bounceW(b, nx, ny, -t.w * (py - t.y), t.w * (px - t.x));
  return true;
}
// Returns 0 = no contact, 1 = inner side of arc, 2 = outer side / bar, 3 = arc end cap.
export function hitTrap(b, t) {
  if (t.open >= 0.999) return 0;
  if (t.bars) {
    const L = t.R * (1 - t.open);
    let h = 0;
    for (const f of t.bars) {
      const ux = Math.cos(t.rot + f),
        uy = Math.sin(t.rot + f),
        s = clamp((b.x - t.x) * ux + (b.y - t.y) * uy, -L, L);
      if (pushPt(b, t, t.x + ux * s, t.y + uy * s, t.ht)) h = 2;
    }
    return h;
  }
  const dx = b.x - t.x,
    dy = b.y - t.y,
    d = Math.hypot(dx, dy) || 1e-6;
  if (Math.abs(d - t.R) >= t.ht + b.r) return 0;
  const a = Math.atan2(dy, dx) - t.rot;
  for (const g of gapsOf(t))
    if (Math.abs(wrap(a - g.c)) < g.h) {
      let h = 0;
      for (const s of [-1, 1]) {
        const ea = g.c + s * g.h + t.rot;
        if (pushPt(b, t, t.x + Math.cos(ea) * t.R, t.y + Math.sin(ea) * t.R, t.ht)) h = 3;
      }
      return h;
    }
  const inside = d < t.R,
    ux = dx / d,
    uy = dy / d,
    td = inside ? t.R - t.ht - b.r : t.R + t.ht + b.r;
  b.x = t.x + ux * td;
  b.y = t.y + uy * td;
  bounceW(b, inside ? -ux : ux, inside ? -uy : uy, 0, 0);
  return inside ? 1 : 2;
}
/* ===== Helpers ===== */
// Is ball b close to trap t's wall (arcs) or inside the sweep circle of its rotating bars? → "between" two traps
export const near = (b, t, q) => {
  const m = Math.max(b.r, 9) * q;
  return t.bars ? Math.hypot(b.x - t.x, b.y - t.y) < t.R + t.ht + m : penTrap(b.x, b.y, m, t) > 0;
};
export const radOf = (S, p, g) => Math.max(S.rMin, S.r0 * Math.pow(1 - p.shrink, g));
export function colOf(S, p, g, k) {
  if (p.colorMode === 'rand') return pal(p.palette, rnd());
  if (p.colorMode === 'trap' && k >= 0) return pal(p.palette, clamp(S.traps[k].ct + rr(-0.06, 0.06), 0, 1));
  if (p.colorMode === 'same') return pal(p.palette, 0.55);
  return pal(p.palette, (S.c0 + g * 0.27) % 1);
}
export function mkBall(S, p, x, y, g, k, vx, vy) {
  const r = radOf(S, p, g);
  const b = {
    x,
    y,
    r,
    c: colOf(S, p, g, k),
    vx,
    vy,
    tr: [],
    g,
    cd: S.t + p.cool,
    born: S.t,
    lc: S.traps.map(() => -9),
    cm: 0,
  };
  b.in = S.traps.map((t) => Math.hypot(x - t.x, y - t.y) < t.R);
  return b;
}
// Would a new piece at (x,y) land on top of another ball (other than the parent b)?
export function crowded(S, b, x, y, r) {
  for (const L of [S.balls, S.add])
    for (const o of L)
      if (
        o !== b &&
        Math.abs(o.x - x) < r + o.r &&
        Math.abs(o.y - y) < r + o.r &&
        Math.hypot(o.x - x, o.y - y) < (r + o.r) * 0.95
      )
        return true;
  return false;
}
export function sibling(b, o) {
  const dx = o.x - b.x,
    dy = o.y - b.y,
    d = Math.hypot(dx, dy),
    m = b.r + o.r;
  if (d >= m) return;
  const nx = d > 1e-6 ? dx / d : 1,
    ny = d > 1e-6 ? dy / d : 0,
    ov = (m - d) / 2;
  b.x -= nx * ov;
  b.y -= ny * ov;
  o.x += nx * ov;
  o.y += ny * ov;
  const vn = (o.vx - b.vx) * nx + (o.vy - b.vy) * ny;
  if (vn < 0) {
    b.vx += vn * nx;
    b.vy += vn * ny;
    o.vx -= vn * nx;
    o.vy -= vn * ny;
  }
}
/* Split ball b (it touched trap k). Pieces are placed side by side along an axis and fly apart. */
export function multiply(S, p, b, k) {
  const room = p.maxBalls - S.balls.length - S.add.length;
  if (room <= 0 || S.fin != null) return false;
  const n = Math.min(p.split - 1, room),
    m = n + 1,
    g = b.g + 1,
    nr = radOf(S, p, g);
  let sp = Math.hypot(b.vx, b.vy);
  const va = sp > 1 ? Math.atan2(b.vy, b.vx) : rnd() * TAU;
  sp = clamp(sp, Math.max(p.kick, 450), VMAX * 0.9);
  let pts = null,
    ax = 0;
  const off = nr * 2.35,
    crowd = p.collide && !(b.pend != null && S.t - b.pendT > 0.15);
  for (let tr = 0; tr < 24 && !pts; tr++) {
    const sc = tr < 12 ? 1 : 0.86;
    ax = va + Math.PI / 2 + (((tr % 12) * Math.PI) / 12) * (tr % 2 ? -1 : 1);
    const cs = Math.cos(ax),
      sn = Math.sin(ax),
      list = [];
    // keep the pieces centred on the parent when possible, otherwise shift the whole group to one side
    for (const shift of [0, 0.5, -0.5]) {
      list.length = 0;
      let ok = true;
      for (let i = 0; i < m && ok; i++) {
        const o = (i - (m - 1) / 2 + shift * (m - 1)) * off * sc,
          x = b.x + cs * o,
          y = b.y + sn * o;
        if (
          !free(S, x, y, nr) ||
          !pathFree(S, b.x, b.y, x, y, Math.min(nr * 0.4, 6)) ||
          (crowd && crowded(S, b, x, y, nr))
        )
          ok = false;
        else list.push([x, y, i - (m - 1) / 2]);
      }
      if (ok) {
        pts = list.slice();
        break;
      }
    }
  }
  if (!pts) {
    if (b.pend == null) {
      b.pend = k;
      b.pendT = S.t;
    }
    return false;
  } // no room yet: retry next steps
  b.pend = null;
  const cs = Math.cos(ax),
    sn = Math.sin(ax),
    ux = Math.cos(va),
    uy = Math.sin(va);
  const vel = (q) => {
    const vx = ux * 0.8 + cs * q * 0.75,
      vy = uy * 0.8 + sn * q * 0.75,
      l = Math.hypot(vx, vy) || 1;
    return [(vx / l) * sp, (vy / l) * sp];
  };
  // parent becomes piece 0
  const v0 = vel(pts[0][2]);
  b.x = pts[0][0];
  b.y = pts[0][1];
  b.vx = v0[0];
  b.vy = v0[1];
  b.g = g;
  b.r = nr;
  b.cd = S.t + p.cool;
  b.born = S.t;
  if (p.colorMode === 'gen') b.c = colOf(S, p, g, k);
  b.par = null;
  for (let i = 1; i < m; i++) {
    const v = vel(pts[i][2]),
      c = mkBall(S, p, pts[i][0], pts[i][1], g, k, v[0], v[1]);
    c.par = b;
    c.lc = b.lc.slice();
    S.add.push(c);
  }
  // effects
  S.muls++;
  S.lastMul = S.t;
  const t = S.traps[k];
  if (t) t.fl = 1;
  const rings = S.fx.length;
  if (rings < MAX_RING) S.fx.push({ k: 'ring', x: b.x, y: b.y, t: S.t, c: b.c, r: nr });
  if (S.parts.length < MAX_PARTS) burst(S, b.x, b.y, 12, b.c, 420, 8, 0.5);
  S.sfx(5 + (S.muls % 11), 0.2);
  return true;
}
export function startFinale(S) {
  S.fin = S.t;
  S.peak = S.balls.length;
  S.fx.push({ k: 'ring', x: CX, y: CY, t: S.t, c: '#fff', r: 60, big: 1 });
  for (const t of S.traps) {
    t.fl = 1;
    if (S.parts.length < MAX_PARTS + 600) burst(S, t.x, t.y, 40, t.c, 900, 10, 1.1);
  }
  S.sfx(15, 0.35);
  S.sfx(12, 0.3);
  S.popAcc = 0;
}
/* Set b's velocity so that (under gravity g) it reaches (tx,ty) at roughly speed v. */
export function aim(b, tx, ty, g, v) {
  const dx = tx - b.x,
    dy = ty - b.y,
    T = Math.max(0.25, Math.hypot(dx, dy) / v);
  b.vx = dx / T;
  b.vy = dy / T - 0.5 * g * T;
}
/* Where to throw a ball so that it soon multiplies. */
export function target(S, p, b) {
  const nt = S.traps.length,
    pp = pinchPoints(S);
  if (p.rule === 'squeeze' && pp.length) {
    const q = pp[Math.floor(rnd() * pp.length)];
    if (!S.traps[0].bars) return q;
    // rollers: aim inside the sweep circle next to the pinch, where an arm is sure to hit
    const t = S.traps.reduce((a, o) =>
      Math.hypot(o.x - q[0], o.y - q[1]) < Math.hypot(a.x - q[0], a.y - q[1]) ? o : a,
    );
    const dx = q[0] - t.x,
      dy = q[1] - t.y,
      d = Math.hypot(dx, dy) || 1;
    return [t.x + (dx / d) * t.R * 0.75, t.y + (dy / d) * t.R * 0.75];
  }
  const t = S.traps[Math.floor(rnd() * nt)];
  if (t.bars) return [t.x, t.y];
  // through the gap: where the gap will be when the ball arrives
  const T = Math.hypot(t.x - b.x, t.y - b.y) / 900,
    g = t.gaps[Math.floor(rnd() * t.gaps.length)];
  const a = t.rot + g.c + t.w * T;
  return [t.x + Math.cos(a) * t.R * 0.45, t.y + Math.sin(a) * t.R * 0.45];
}
/* Squeeze targets for the anti-stall nudge: the pinch point between adjacent traps. */
export function pinchPoints(S) {
  const pts = [],
    n = S.traps.length;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    if (j === i || (!S.ring && j === 0)) continue;
    const a = S.traps[i],
      b = S.traps[j],
      mx = (a.x + b.x) / 2,
      my = (a.y + b.y) / 2,
      dx = b.x - a.x,
      dy = b.y - a.y,
      d = Math.hypot(dx, dy);
    const q = a.R * a.R - (d * d) / 4;
    if (q <= 0) {
      pts.push([mx, my]);
      continue;
    }
    const hh = Math.sqrt(q) + a.ht + S.r0 * 1.5; // just outside the crossing point of the two rims
    for (const sg of [-1, 1]) {
      const x = mx - (dy / d) * hh * sg,
        y = my + (dx / d) * hh * sg;
      if (Math.hypot(x - CX, y - CY) < ARENA - 2 * S.r0) pts.push([x, y]);
    }
  }
  return pts;
}
