/* shaft: wall geometry, spawning bodies and wall collisions. */
import { CX, TAU, clamp, pal, rnd, rr } from '../../core/index.js';
import { SHP, SHAPES, BAND, support, vertHit, wedgeHit, faceHit } from './helpers.js';

export default {
  mults(p, n) {
    const s = clamp(Math.round(p.spawn) || 2, 1, 4);
    if (p.exitMode !== 'mixed' || n === 1) return Array(n).fill(s);
    const base = n === 2 ? [Math.max(1, s - 1), s + 1] : [Math.max(1, s - 1), s, s + 1];
    for (let i = base.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      [base[i], base[j]] = [base[j], base[i]];
    }
    return base;
  },
  // move the walls to time t (breathe: both walls move in/out; sway: both move left/right together)
  walls(S, t) {
    const g = S.g;
    if (!g.A) return;
    const om = 1.3,
      oL = Math.sin(t * om) * g.A,
      vL = Math.cos(t * om) * g.A * om,
      k = g.mv === 'breathe' ? -1 : 1;
    for (let i = 0; i < g.nv; i++) {
      const s = g.side[i];
      if (s === 1) {
        g.x[i] = g.bx[i] + oL;
        g.vx[i] = vL;
      } else if (s === 2) {
        g.x[i] = g.bx[i] + k * oL;
        g.vx[i] = k * vL;
      }
    }
    for (const i of g.mixed) {
      const j = (i + 1) % g.nv,
        ex = g.x[j] - g.x[i],
        ey = g.y[j] - g.y[i],
        l = Math.hypot(ex, ey) || 1;
      g.nx[i] = (-g.sg * ey) / l;
      g.ny[i] = (g.sg * ex) / l;
    }
  },
  newBody(S, p, x, y) {
    const k = p.shape === 'mix' ? SHAPES[Math.floor(rnd() * 4)] : SHP[p.shape] ? p.shape : 'circle',
      d = SHP[k],
      r = p.ballR,
      m = (r * r) / 400;
    return {
      id: ++S.uid,
      x,
      y,
      r,
      c: pal(p.palette, rnd()),
      vx: rr(-90, 90),
      vy: rr(0, 80),
      tr: [],
      shape: k,
      v: d.v ? d.v.map(([a, b]) => [a * r, b * r]) : null,
      en: d.en,
      ro: d.ro * r,
      ri: d.ri * r,
      a0: d.a0 === undefined ? -Math.PI / 2 : d.a0,
      ang: rnd() * TAU,
      w: rr(-3, 3),
      ca: 1,
      sa: 0,
      m,
      I: d.k * m * (d.ro * r) ** 2,
      bt: S.t,
      sx: x,
      sy: y,
      cx: x,
      cy: y,
      ct: 0,
      still: 0,
    };
  },
  trySpawn(S, p) {
    const g = S.g,
      ro = g.roM,
      y0 = g.top + ro + 10;
    for (let tries = 0; S.pend > 0 && tries < 8; tries++) {
      const x = g.inR - g.inL > 2 * ro + 12 ? rr(g.inL + ro + 6, g.inR - ro - 6) : CX,
        y = rr(y0, y0 + 2.5 * ro);
      let ok = true;
      for (const o of S.balls)
        if (
          Math.abs(o.y - y) < o.ro + ro + 112 &&
          Math.hypot(o.x - x, o.y - y) < o.ro + ro + 6 + Math.hypot(o.vx, o.vy) * 0.04
        ) {
          ok = false;
          break;
        }
      if (!ok) continue;
      const b = this.newBody(S, p, x, y);
      b.ca = Math.cos(b.ang);
      b.sa = Math.sin(b.ang);
      S.balls.push(b);
      S.pend--;
      S.total++;
      S.rings.push({ x, y, t: 0, c: b.c, r: b.ro });
    }
  },
  // point in the free region (ray cast to +x)
  inside(S, x, y) {
    const g = S.g;
    if (!(y >= g.y0 && y < g.y0 + g.bands.length * BAND)) return false;
    let c = false;
    for (const i of g.bands[g.bi(y)]) {
      const j = (i + 1) % g.nv,
        y1 = g.y[i],
        y2 = g.y[j];
      if (y1 > y !== y2 > y) {
        const xi = g.x[i] + ((y - y1) / (y2 - y1)) * (g.x[j] - g.x[i]);
        if (xi > x) c = !c;
      }
    }
    return c;
  },
  // centre ended up outside the shaft: put it back in front of the nearest wall face (or at its last valid spot)
  rescue(S, b) {
    const g = S.g;
    let best = 1e18,
      bi = -1,
      bt = 0;
    for (let i = 0; i < g.nv; i++) {
      if (!g.solid[i]) continue;
      const j = (i + 1) % g.nv,
        ex = g.x[j] - g.x[i],
        ey = g.y[j] - g.y[i],
        l2 = ex * ex + ey * ey || 1;
      const t = clamp(((b.x - g.x[i]) * ex + (b.y - g.y[i]) * ey) / l2, 0, 1),
        d = (b.x - g.x[i] - ex * t) ** 2 + (b.y - g.y[i] - ey * t) ** 2;
      if (d < best) {
        best = d;
        bi = i;
        bt = t;
      }
    }
    S.rescue++;
    if (bi >= 0) {
      const j = (bi + 1) % g.nv,
        nx = g.nx[bi],
        ny = g.ny[bi],
        qx = g.x[bi] + (g.x[j] - g.x[bi]) * bt,
        qy = g.y[bi] + (g.y[j] - g.y[bi]) * bt,
        s = support(b, -nx, -ny) + 0.5;
      const x = qx + nx * s,
        y = qy + ny * s;
      if (this.inside(S, x, y)) {
        b.x = x;
        b.y = y;
        const vn = b.vx * nx + b.vy * ny;
        if (vn < 0) {
          b.vx -= 1.3 * vn * nx;
          b.vy -= 1.3 * vn * ny;
        }
        b.sx = x;
        b.sy = y;
        return;
      }
    }
    b.x = b.sx;
    b.y = b.sy;
    b.vx *= -0.4;
    b.vy *= -0.4;
  },
  collideWalls(S, b, e, mu) {
    const g = S.g,
      a = g.bi(b.y - b.ro - 2),
      z = g.bi(b.y + b.ro + 2),
      q = ++g.q;
    let hit = 0;
    for (let k = a; k <= z; k++) {
      for (const i of g.bands[k]) {
        if (g.stamp[i] === q || !g.solid[i]) continue;
        g.stamp[i] = q;
        const j = (i + 1) % g.nv;
        const v = faceHit(b, g.x[i], g.y[i], g.x[j], g.y[j], 0, g.vx[i], 0, g.vx[j], 0, e, mu, g.nx[i], g.ny[i]);
        if (v > hit) hit = v;
      }
    }
    for (let k = a; k <= z; k++)
      for (const i of g.vbands[k]) {
        let v;
        if (!b.v) v = vertHit(b, g.x[i], g.y[i], 0, g.vx[i], 0, e, mu);
        else if (g.cvx[i]) {
          const h = (i + g.nv - 1) % g.nv;
          v = wedgeHit(b, g.x[i], g.y[i], g.nx[h], g.ny[h], g.nx[i], g.ny[i], g.vx[i], e, mu);
        } else continue;
        if (v > hit) hit = v;
      }
    for (const o of S.bars) {
      if (Math.abs(b.x - o.x) > o.L + b.ro + g.bt || Math.abs(b.y - o.y) > o.L + b.ro + g.bt) continue;
      const c = Math.cos(o.a) * o.L,
        s = Math.sin(o.a) * o.L,
        x1 = o.x - c,
        y1 = o.y - s,
        x2 = o.x + c,
        y2 = o.y + s;
      // velocity of a bar point = w x (P - pivot)
      let v = faceHit(b, x1, y1, x2, y2, g.bt, o.w * s, -o.w * c, -o.w * s, o.w * c, e, mu);
      v = Math.max(
        v,
        vertHit(b, x1, y1, g.bt, o.w * s, -o.w * c, e, mu),
        vertHit(b, x2, y2, g.bt, -o.w * s, o.w * c, e, mu),
      );
      if (v > 0) {
        o.fl = 1;
        if (v > hit) hit = v;
      }
    }
    for (let i = 0; i < S.bump.length; i++) {
      const o = S.bump[i],
        v = vertHit(b, o.x, o.y, o.r, 0, 0, 1, 0.05);
      if (v >= 0) {
        const dx = b.x - o.x,
          dy = b.y - o.y,
          d = Math.hypot(dx, dy) || 1,
          kk = S.water ? 140 : 260;
        b.vx += (dx / d) * kk;
        b.vy += (dy / d) * kk;
        o.fl = 1;
        if (v > 60) S.sfx(5 + (i % 8), 0.12);
      }
    }
    return hit;
  },
};
