/* grow: spawning, colouring and releasing balls. */
import { CX, CY, TAU, burst, clamp, pal, rnd, rr } from '../../core/index.js';

/* ---------- helpers ---------- */
export const OVG = 0.03; // growth stops for a ball squeezed by more than this fraction of its radius
export function fillOf(S) {
  let a = 0;
  for (const b of S.balls) a += Math.PI * b.r * b.r;
  return a / S.box.area;
}
export function spawnBall(S, p, tries) {
  const box = S.box,
    g = S.gw[S.made % S.gw.length],
    r = Math.max(4, g * S.rho * 0.2);
  for (let k = 0; k < tries; k++) {
    const x = CX + rr(-box.maxR, box.maxR),
      y = CY + rr(-box.maxR, box.maxR);
    if (box.f(x - CX, y - CY) > -(r + 3)) continue;
    let ok = true;
    for (const o of S.balls) {
      const m = o.r + r + 2;
      if ((o.x - x) ** 2 + (o.y - y) ** 2 < m * m) {
        ok = false;
        break;
      }
    }
    if (!ok) continue;
    const a = rnd() * TAU,
      sp = p.speed * rr(0.7, 1.1);
    const b = {
      x,
      y,
      vx: Math.cos(a) * sp,
      vy: Math.sin(a) * sp,
      r,
      g,
      ct: S.gc[S.made % S.gc.length],
      ub: S.u,
      ph: rnd() * TAU,
      tr: [],
      ov: 0,
      w: 1,
    };
    S.balls.push(b);
    S.made++;
    return b;
  }
  return null;
}
export function colOf(S, p, b) {
  const t = p.color === 'size' ? clamp(b.r / (S.rho * S.gmax), 0, 1) : b.ct,
    k = Math.round(t * 47);
  return S.cc[k] || (S.cc[k] = pal(p.palette, k / 47));
}
export function startCollapse(S) {
  S.phase = 'col';
  S.pt = 0;
  S.sfx(0, 0.9);
  for (const b of S.balls) b.r0 = b.r;
}
export function release(S, p) {
  // end of the collapse animation: send everything flying
  const st = p.collapse,
    box = S.box;
  S.phase = 'out';
  S.pt = 0;
  S.flash = 1;
  S.sfx(15, 0.7);
  if (st !== 'fall')
    S.rings.push(
      { x: CX, y: CY, t: 0, c: '#ffffff', sp: 2600 },
      { x: CX, y: CY, t: -0.08, c: pal(p.palette, 0.5), sp: 1900 },
    );
  if (st === 'implode') {
    burst(S, CX, CY, 120, '#ffffff', 2200, 12, 1.1);
    burst(S, CX, CY, 80, pal(p.palette, 0.3), 1600, 14, 1.2);
    for (const b of S.balls) {
      const dx = b.x - CX,
        dy = b.y - CY,
        a = (Math.hypot(dx, dy) < 1e-3 ? rnd() * TAU : Math.atan2(dy, dx)) + rr(-0.25, 0.25),
        s = rr(1500, 2700);
      b.vx = Math.cos(a) * s;
      b.vy = Math.sin(a) * s;
      b.rT = b.r0 * rr(0.55, 0.85);
    }
  } else if (st === 'shatter') {
    S.shards = [];
    const n = 22,
      N = box.N;
    let i0 = 0;
    while (i0 < N) {
      const i1 = Math.min(N, i0 + Math.max(8, Math.round((N / n) * rr(0.6, 1.4))));
      const pts = [];
      let mx = 0,
        my = 0;
      for (let i = i0; i <= i1; i++) {
        const q = i % N;
        pts.push(box.pts[q * 2], box.pts[q * 2 + 1]);
        mx += box.pts[q * 2];
        my += box.pts[q * 2 + 1];
      }
      const m = pts.length / 2;
      mx /= m;
      my /= m;
      for (let k = 0; k < pts.length; k += 2) {
        pts[k] -= mx;
        pts[k + 1] -= my;
      }
      const d = Math.hypot(mx, my) || 1,
        sp = rr(500, 1300);
      S.shards.push({
        x: CX + mx,
        y: CY + my,
        vx: (mx / d) * sp + rr(-150, 150),
        vy: (my / d) * sp - rr(200, 600),
        a: 0,
        va: rr(-9, 9),
        pts,
        l: 1,
      });
      i0 = i1;
    }
    for (let i = 0; i < box.N; i += 12)
      burst(S, CX + box.pts[i * 2], CY + box.pts[i * 2 + 1], 2, '#e8f6ff', 900, 9, 1.2);
    for (const b of S.balls) {
      const dx = b.x - CX,
        dy = b.y - CY,
        d = Math.hypot(dx, dy) || 1,
        s = rr(150, 400) + (750 * d) / box.maxR;
      b.vx = (dx / d) * s + rr(-150, 150);
      b.vy = (dy / d) * s - rr(500, 1000);
    }
  } else if (st === 'pop') {
    for (let i = 0; i < box.N; i += 8) {
      const x = box.pts[i * 2],
        y = box.pts[i * 2 + 1],
        d = Math.hypot(x, y) || 1;
      for (let k = 0; k < 2; k++)
        S.parts.push({
          x: CX + x,
          y: CY + y,
          vx: (x / d) * rr(300, 1100) + rr(-100, 100),
          vy: (y / d) * rr(300, 1100) - 200,
          c: k ? '#ffffff' : pal(p.palette, i / box.N),
          s: rr(6, 13),
          l: rr(0.5, 0.9),
          m: 0.9,
        });
    }
    for (const b of S.balls) {
      const dx = b.x - CX,
        dy = b.y - CY,
        d = Math.hypot(dx, dy) || 1,
        k = rr(1.5, 2.1);
      b.vx = dx * k + (dx / d) * 260;
      b.vy = dy * k + (dy / d) * 260;
      b.rT = b.r * rr(0.8, 1);
    }
  } else {
    // fall: the container splits in two halves that swing away; gravity pours the pack down
    S.flash = 0.55;
    for (const b of S.balls) {
      b.vx = (b.x - CX) * rr(0.2, 0.5) + rr(-60, 60);
      b.vy = rr(-60, 20);
    }
  }
}
