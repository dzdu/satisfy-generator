/* grow: simulation step. */
import { CX, CY, H, W, burst, clamp, kick } from '../../core/index.js';
import { beats, curve, relax, clampIn } from './helpers.js';
import { OVG, fillOf, spawnBall, colOf, startCollapse, release } from './balls.js';

export default {
  step(S, p, h) {
    const box = S.box,
      B = S.balls,
      ph = S.phase;
    S.pt += h;
    S.flash = Math.max(0, S.flash - h * 2.2);
    S.pulse = Math.max(0, S.pulse - h * 4);
    for (const q of S.rings) q.t += h;
    if (S.rings.length) S.rings = S.rings.filter((q) => q.t < 1.1);
    if (ph === 'grow' || ph === 'jam') {
      const T = p.time;
      S.u += h / T;
      const prog = clamp(S.phi / S.phiT, 0, 1),
        cap = ((p.curve === 'pulse' ? 7 : 3.2) * S.rho) / T;
      // spawning (stream mode): new balls appear in free spots during the first 60% of the fill time
      if (p.spawn === 'stream' && ph === 'grow' && S.made < S.nT && S.u < 0.6) {
        S.spT -= h;
        if (S.spT <= 0) {
          S.spT = (0.55 * T) / S.nT;
          const b = spawnBall(S, p, 40);
          if (b) {
            burst(S, b.x, b.y, 6, colOf(S, p, b), 260, 7, 0.35);
            S.sfx(3 + (S.made % 5), 0.05);
          }
        }
      }
      // velocities: lively when sparse, calm when packed, still during the jam
      const vs =
        ph === 'jam'
          ? 0
          : p.speed * Math.max(0.05, (1 - prog) ** 1.5) * clamp(1 - ((S.ovMax || 0) - 0.04) / 0.04, 0, 1);
      for (const b of B) {
        const s = Math.hypot(b.vx, b.vy),
          sMax = Math.min(1.6 * Math.max(vs, 40), (0.35 * b.r) / h);
        if (b.ov > 0.025) {
          b.vx *= 0.9;
          b.vy *= 0.9;
        } // squeezed: stop pushing
        else if (s < vs) kick(b, Math.min(vs, sMax));
        else if (s > vs) {
          const f = Math.min(sMax / s, Math.max(vs / s, 1 - h * (ph === 'jam' ? 6 : 3)));
          b.vx *= f;
          b.vy *= f;
        }
        b.x += b.vx * h;
        b.y += b.vy * h;
      }
      // growth (never shrinks); squeezed balls stop growing
      const c = curve(p, S.u),
        gG = clamp(1 - (S.ovMax - 0.02) / 0.02, 0, 1) * (ph === 'jam' ? 0.35 : 1);
      if (gG > 0)
        for (const b of B) {
          const tgt = b.g * S.rho * Math.sqrt(Math.max(0.04, c - (p.spawn === 'stream' ? curve(p, b.ub) * 0.85 : 0)));
          const free = clamp(1 - b.ov / OVG, 0, 1);
          if (tgt > b.r && free > 0) b.r += Math.min(tgt - b.r, cap * h) * free * gG;
        }
      relax(
        S,
        B,
        prog < 0.5 ? 4 : prog < 0.8 ? 6 : S.ovMax > 0.05 ? 12 : 8,
        1 - 0.7 * clamp((prog - 0.6) / 0.4, 0, 1),
        box,
        1,
      );
      clampIn(box, B);
      for (const b of B) {
        // speed cap after collisions: light balls must not tunnel or get rammed into neighbours
        const s = Math.hypot(b.vx, b.vy),
          m = Math.min(1.6 * Math.max(vs, 40), (0.25 * b.r) / h);
        if (s > m) {
          b.vx *= m / s;
          b.vy *= m / s;
        }
      }
      S.phi = fillOf(S);
      // sound: a rising note per 1/16 of the fill; beats in pulse mode
      const nt = Math.min(15, Math.floor(clamp(S.phi / S.phiT, 0, 1) * 16));
      if (nt > S.note) {
        S.note = nt;
        S.sfx(nt, 0.13);
      }
      if (p.curve === 'pulse' && S.u < 1) {
        const bt = Math.floor(S.u * beats(p));
        if (bt > S.beat) {
          S.beat = bt;
          S.sfx(2 + (bt % 3), 0.1);
          S.pulse = 1;
        }
      }
      if (ph === 'grow') {
        const win = Math.round((p.curve === 'pulse' ? 1.2 + (1.5 * p.time) / beats(p) : 1.2) / h);
        S.hist.push(S.phi);
        if (S.hist.length > win) S.hist.shift();
        const stall = S.hist.length >= win && S.phi - S.hist[0] < 0.0025 && S.u > 0.6;
        if (S.phi >= S.phiT || stall || S.u > 2.6) {
          S.phase = 'jam';
          S.pt = 0;
          S.tick = 0;
        }
      } else {
        // heartbeat ticks accelerating toward the collapse
        const q = S.pt / p.jamT;
        S.tick -= h;
        if (S.tick <= 0) {
          S.tick = 0.42 - 0.32 * q;
          S.sfx(12 + Math.floor(q * 3.99), 0.16);
          S.pulse = 1;
        }
        if (S.pt >= p.jamT) startCollapse(S);
      }
      return;
    }
    if (ph === 'col') {
      const st = p.collapse;
      if (st === 'implode') {
        const D = 0.55,
          u0 = clamp((S.pt - h) / D, 0, 1),
          u1 = clamp(S.pt / D, 0, 1),
          k0 = 1 - 0.86 * u0 ** 2.4,
          k1 = 1 - 0.86 * u1 ** 2.4,
          f = k1 / k0;
        S.k = k1;
        for (const b of B) {
          b.x = CX + (b.x - CX) * f;
          b.y = CY + (b.y - CY) * f;
          b.r *= f;
        }
        if (S.pt >= D) release(S, p);
      } else if (S.pt >= (st === 'shatter' ? 0.18 : st === 'pop' ? 0.12 : 0.22)) release(S, p);
      return;
    }
    if (ph === 'out') {
      const st = p.collapse,
        g = st === 'shatter' ? 2100 : st === 'fall' ? 2600 : 0;
      for (const b of B) {
        b.vy += g * h;
        b.x += b.vx * h;
        b.y += b.vy * h;
        if (b.rT) b.r += (b.rT - b.r) * Math.min(1, h * 10);
      }
      if (st === 'fall') {
        S.split += h * (300 + 2400 * S.pt);
        relax(S, B, 2, 0.2, null, 0);
      }
      for (const s of S.shards) {
        s.vy += 1700 * h;
        s.x += s.vx * h;
        s.y += s.vy * h;
        s.a += s.va * h;
        s.l -= h * 0.7;
      }
      if (S.shards.length) S.shards = S.shards.filter((s) => s.l > 0 && s.y < H + 200);
      S.balls = B.filter(
        (b) => b.x > -b.r - 60 && b.x < W + b.r + 60 && b.y < H + b.r + 60 && (g > 0 || b.y > -b.r - 60),
      );
      if (!S.balls.length || S.pt > 6) {
        S.balls = [];
        S.phase = 'reform';
        S.pt = 0;
        S.k = 0;
      }
      return;
    }
    if (ph === 'reform') {
      const u = clamp(S.pt / 1.1, 0, 1);
      S.k = 1 + Math.sin(u * Math.PI * 2.5) * Math.exp(-u * 4) * 0.35 - Math.exp(-u * 9);
      if (u >= 1) {
        S.phase = 'end';
        S.k = 1;
        S.sfx(5, 0.08);
      }
    }
  },
  done(S) {
    return S.phase === 'end';
  },
  count(S) {
    if (S.phase === 'grow' || S.phase === 'jam') return Math.round(clamp(S.phi / S.phiT, 0, 1) * 100) + '%';
    return S.phase === 'end' || S.phase === 'reform' ? '' : '100%';
  },
};
