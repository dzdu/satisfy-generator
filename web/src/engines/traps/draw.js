/* traps: rendering. */
import { ARENA, CX, CY, TAU, drawBall, drawParts, trail } from '../../core/index.js';
import { T_RING, T_POP, gapsOf } from './helpers.js';

export default {
  draw(c, S, p) {
    const now = S.t;
    c.strokeStyle = 'rgba(255,255,255,.75)';
    c.lineWidth = 4;
    c.beginPath();
    c.arc(CX, CY, ARENA, 0, TAU);
    c.stroke();
    c.lineCap = 'round';
    // traps
    for (const t of S.traps) {
      if (t.open >= 0.999) continue;
      const w = t.ht * 2 + t.fl * 5,
        ga = Math.max(0, 1 - t.open);
      c.globalAlpha = ga;
      const segs = [];
      if (t.bars) {
        const L = t.R * (1 - t.open);
        for (const f of t.bars) segs.push(['l', Math.cos(t.rot + f) * L, Math.sin(t.rot + f) * L]);
      } else {
        const G = gapsOf(t)
          .slice()
          .sort((a, b) => a.c - b.c);
        G.forEach((g, i) => {
          const nx = G[(i + 1) % G.length],
            a0 = g.c + g.h,
            a1 = nx.c - nx.h + (i === G.length - 1 ? TAU : 0);
          if (a1 > a0 + 1e-3) segs.push(['a', t.rot + a0, t.rot + a1]);
        });
      }
      const path = () => {
        c.beginPath();
        for (const s of segs) {
          if (s[0] === 'l') {
            c.moveTo(t.x - s[1], t.y - s[2]);
            c.lineTo(t.x + s[1], t.y + s[2]);
          } else {
            c.moveTo(t.x + Math.cos(s[1]) * t.R, t.y + Math.sin(s[1]) * t.R);
            c.arc(t.x, t.y, t.R, s[1], s[2]);
          }
        }
      };
      c.strokeStyle = t.c;
      if (p.glow) {
        c.globalAlpha = ga * 0.22;
        c.lineWidth = w * 3;
        path();
        c.stroke();
        c.globalAlpha = ga;
      }
      c.lineWidth = w;
      path();
      c.stroke();
      if (t.fl > 0) {
        c.globalAlpha = ga * t.fl * 0.8;
        c.strokeStyle = '#fff';
        c.lineWidth = w * 0.6;
        path();
        c.stroke();
      }
      if (t.bars) {
        c.globalAlpha = ga;
        c.fillStyle = t.c;
        c.beginPath();
        c.arc(t.x, t.y, t.ht * 1.8, 0, TAU);
        c.fill();
        c.fillStyle = 'rgba(0,0,0,.45)';
        c.beginPath();
        c.arc(t.x, t.y, t.ht * 0.8, 0, TAU);
        c.fill();
      }
      c.globalAlpha = 1;
    }
    // flash rings (additive, so they read as light)
    c.globalCompositeOperation = 'lighter';
    for (const f of S.fx) {
      const k = (now - f.t) / (f.big ? 1 : T_RING);
      if (k < 0 || k > 1) continue;
      if (f.big) {
        c.globalAlpha = (1 - k) * 0.7;
        c.strokeStyle = f.c;
        c.lineWidth = 14 * (1 - k) + 1;
        c.beginPath();
        c.arc(f.x, f.y, 60 + k * 500, 0, TAU);
        c.stroke();
        continue;
      }
      // split flash: soft glow disc + expanding ring
      c.globalAlpha = (1 - k) * 0.45;
      c.fillStyle = f.c;
      c.beginPath();
      c.arc(f.x, f.y, f.r * (1.5 + 2.5 * Math.sqrt(k)), 0, TAU);
      c.fill();
      c.globalAlpha = 1 - k;
      c.strokeStyle = '#fff';
      c.lineWidth = 7 * (1 - k) + 1.5;
      c.beginPath();
      c.arc(f.x, f.y, f.r * (1.4 + k * 5), 0, TAU);
      c.stroke();
    }
    c.globalCompositeOperation = 'source-over';
    c.globalAlpha = 1;
    drawParts(c, S);
    for (const b of S.balls) trail(c, b);
    for (const b of S.balls) {
      const k = (now - b.born) / T_POP;
      if (k >= 0 && k < 1) {
        const r0 = b.r;
        b.r = r0 * (1 + 0.55 * (1 - k));
        drawBall(c, b, p.glow);
        b.r = r0;
        c.globalAlpha = (1 - k) * 0.85;
        c.fillStyle = '#fff';
        c.beginPath();
        c.arc(b.x, b.y, r0 * (1 + 0.55 * (1 - k)), 0, TAU);
        c.fill();
        c.globalAlpha = 1;
      } else drawBall(c, b, p.glow);
    }
    c.globalAlpha = 1;
  },
};
