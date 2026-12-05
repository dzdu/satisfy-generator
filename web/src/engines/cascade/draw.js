/* cascade: rendering. */
import { CX, CY, H, TAU, W, drawParts } from '../../core/index.js';
import { RW, GATE } from './helpers.js';

export default {
  draw(c, S, p) {
    const t = S.t,
      n = S.n,
      ht = S.ht;
    c.lineCap = 'round';
    c.lineJoin = 'round';
    c.strokeStyle = 'rgba(255,255,255,.16)';
    c.lineWidth = 4;
    c.beginPath();
    c.arc(CX, CY, RW + 2, 0, TAU);
    c.stroke();
    // rings: one arc per solid segment between consecutive gaps
    for (const r of S.rings) {
      if (!r.alive) continue;
      const k = r.gaps.length,
        gs = r.gs || (r.gs = r.gaps.slice().sort((a, b) => a.c - b.c));
      for (let j = 0; j < k; j++) {
        const g = gs[j],
          nx = gs[(j + 1) % k],
          to = j + 1 < k ? nx.c - nx.h : nx.c - nx.h + TAU;
        const a0 = g.c + g.h + r.rot,
          a1 = to + r.rot;
        if (p.glow) {
          c.globalAlpha = 0.2;
          c.strokeStyle = r.c;
          c.lineWidth = S.th * 3;
          c.beginPath();
          c.arc(CX, CY, r.R, a0, a1);
          c.stroke();
          c.globalAlpha = 1;
        }
        c.strokeStyle = r.c;
        c.lineWidth = S.th;
        c.beginPath();
        c.arc(CX, CY, r.R, a0, a1);
        c.stroke();
        if (r.fl > 0) {
          c.globalAlpha = r.fl * 0.7;
          c.strokeStyle = '#fff';
          c.beginPath();
          c.arc(CX, CY, r.R, a0, a1);
          c.stroke();
          c.globalAlpha = 1;
        }
      }
    }
    // soft core glow that pulses with every multiplication
    const bump = Math.exp(-(t - S.bump) * 8),
      ir = S.rings[0].R - ht;
    if (!S.end && bump > 0.03) {
      const gr = c.createRadialGradient(CX, CY, 0, CX, CY, ir * 0.9);
      gr.addColorStop(0, S.bumpC);
      gr.addColorStop(1, 'rgba(0,0,0,0)');
      c.globalAlpha = 0.22 * bump;
      c.fillStyle = gr;
      c.beginPath();
      c.arc(CX, CY, ir * 0.9, 0, TAU);
      c.fill();
      c.globalAlpha = 1;
    }
    // gates: coloured end caps sized by strength, a faint membrane across the gap and one pip per ball that comes out
    if (!S.end) {
      for (let i = 0; i < n; i++) {
        const r = S.rings[i];
        if (!r.alive) continue;
        for (const g of r.gaps) {
          const a = g.c + r.rot,
            G = g.g && GATE[g.g],
            fl = g.fl ? Math.max(0, 1 - (t - g.fl) * 4) : 0;
          c.fillStyle = G ? S.gcol[g.g] : 'rgba(255,255,255,.28)';
          const cr = G ? ht + G.cap + 3 * fl : ht * 0.6 + 1;
          c.beginPath();
          for (const s of [-1, 1]) {
            const e = a + s * g.h,
              x = CX + Math.cos(e) * r.R,
              y = CY + Math.sin(e) * r.R;
            c.moveTo(x + cr, y);
            c.arc(x, y, cr, 0, TAU);
          }
          c.fill();
          if (!G || !p.labels) continue;
          const pips = G.add + 1,
            span = g.h * 2 - (2 * (ht + G.cap) + 6) / r.R;
          c.strokeStyle = S.gcol[g.g];
          c.globalAlpha = 0.22 + 0.5 * fl;
          c.lineWidth = Math.max(2, S.th * 0.35);
          c.beginPath();
          c.arc(CX, CY, r.R, a - g.h, a + g.h);
          c.stroke();
          c.globalAlpha = 1;
          if (span <= 0) continue;
          const pr = Math.min(Math.max(4, ht * 0.9 + 2), ((span * r.R) / pips) * 0.4) * (1 + 0.5 * fl);
          c.beginPath();
          for (let q = 0; q < pips; q++) {
            const e = a - span / 2 + span * (pips > 1 ? q / (pips - 1) : 0.5),
              x = CX + Math.cos(e) * r.R,
              y = CY + Math.sin(e) * r.R;
            c.moveTo(x + pr, y);
            c.arc(x, y, pr, 0, TAU);
          }
          c.fill();
        }
      }
    }
    const N = S.balls.length;
    drawParts(c, S);
    for (const q of S.pops) {
      const k = (t - q.t) / 0.45;
      c.globalAlpha = Math.max(0, 1 - k);
      c.strokeStyle = q.c;
      c.lineWidth = 4 * (1 - k) + 1;
      c.beginPath();
      c.arc(q.x, q.y, q.r * (1 + 2 * k), 0, TAU);
      c.stroke();
    }
    c.globalAlpha = 1;
    // balls, batched by generation colour
    const groups = new Map();
    for (const b of S.balls) {
      let a = groups.get(b.c);
      if (!a) groups.set(b.c, (a = []));
      a.push(b);
    }
    const tl = +p.trail || 0,
      many = N > 350;
    if (tl) {
      c.lineWidth = S.br * 1.2;
      c.globalAlpha = many ? 0.22 : 0.35;
      for (const [col, a] of groups) {
        c.strokeStyle = col;
        c.beginPath();
        for (const b of a) {
          const tr = b.tr;
          if (tr.length < 2) continue;
          c.moveTo(tr[0][0], tr[0][1]);
          for (let i = 1; i < tr.length; i += many ? 2 : 1) c.lineTo(tr[i][0], tr[i][1]);
          c.lineTo(b.x, b.y);
        }
        c.stroke();
      }
      c.globalAlpha = 1;
    }
    for (const [col, a] of groups) {
      c.fillStyle = col;
      if (p.glow) {
        c.globalAlpha = 0.22;
        c.beginPath();
        for (const b of a) {
          c.moveTo(b.x + b.r * 1.8, b.y);
          c.arc(b.x, b.y, b.r * 1.8, 0, TAU);
        }
        c.fill();
        c.globalAlpha = 1;
      }
      c.beginPath();
      for (const b of a) {
        c.moveTo(b.x + b.r, b.y);
        c.arc(b.x, b.y, b.r, 0, TAU);
      }
      c.fill();
    }
    if (S.br >= 6) {
      c.fillStyle = 'rgba(255,255,255,.5)';
      c.beginPath();
      for (const b of S.balls) {
        const x = b.x - b.r * 0.32,
          y = b.y - b.r * 0.32;
        c.moveTo(x + b.r * 0.34, y);
        c.arc(x, y, b.r * 0.34, 0, TAU);
      }
      c.fill();
    }
    // ending: white flash, shockwave rings from the centre, balls glint
    if (S.end) {
      const e = t - S.end;
      if (S.flash > 0) {
        c.globalAlpha = S.flash * 0.4;
        c.fillStyle = '#fff';
        c.fillRect(0, 0, W, H);
        c.globalAlpha = 1;
      }
      for (let q = 0; q < 3; q++) {
        const k = (e - q * 0.12) / 0.9;
        if (k <= 0 || k >= 1) continue;
        c.globalAlpha = 1 - k;
        c.strokeStyle = q === 1 ? this.ballCol(S, p, n) : '#fff';
        c.lineWidth = 18 * (1 - k) + 2;
        c.beginPath();
        c.arc(CX, CY, 40 + k * (RW - 30), 0, TAU);
        c.stroke();
      }
      const gl = Math.max(0, 1 - e * 1.5);
      if (gl > 0) {
        c.globalAlpha = gl * 0.8;
        c.fillStyle = '#fff';
        c.beginPath();
        for (const b of S.balls) {
          c.moveTo(b.x + b.r, b.y);
          c.arc(b.x, b.y, b.r, 0, TAU);
        }
        c.fill();
      }
      c.globalAlpha = 1;
    }
  },
};
