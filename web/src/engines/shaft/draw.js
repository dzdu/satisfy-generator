/* shaft: rendering. */
import { TAU, clamp, drawParts, trail } from '../../core/index.js';
import { MULTC } from './helpers.js';

export default {
  draw(c, S, p) {
    const g = S.g,
      fin = S.fin ? clamp(1 - (S.t - S.fin) / 2, 0, 1) : 0;
    c.lineJoin = 'round';
    c.lineCap = 'round';
    if (S.water) {
      c.beginPath();
      for (let i = 0; i < g.nv; i++) i ? c.lineTo(g.x[i], Math.min(g.y[i], g.ey + 8)) : c.moveTo(g.x[i], g.y[i]);
      c.closePath();
      const gr = c.createLinearGradient(0, g.top, 0, g.ey);
      gr.addColorStop(0, 'rgba(40,150,230,.10)');
      gr.addColorStop(1, 'rgba(20,90,200,.28)');
      c.fillStyle = gr;
      c.fill();
      c.strokeStyle = 'rgba(170,225,255,.45)';
      c.lineWidth = 2.5;
      for (const u of S.bub) {
        c.beginPath();
        c.arc(u.x + Math.sin(u.ph) * 5, u.y, u.r, 0, TAU);
        c.stroke();
      }
    }
    for (const X of S.ex)
      if (X.fl > 0) {
        const hh = 60 + 120 * X.fl,
          gr = c.createLinearGradient(0, g.ey - hh, 0, g.ey + 6);
        gr.addColorStop(0, 'rgba(0,0,0,0)');
        gr.addColorStop(1, MULTC[X.m] || '#4dff7a');
        c.globalAlpha = X.fl * 0.55;
        c.fillStyle = gr;
        c.fillRect(X.x - X.hw, g.ey - hh, X.hw * 2, hh + 6);
        c.globalAlpha = 1;
      }
    // walls
    const wc = fin > 0 ? '#9dffb0' : S.water ? '#bfe6ff' : '#f4e9b8';
    c.beginPath();
    let open = false;
    for (let i = 0; i < g.nv; i++) {
      if (!g.drawn[i]) {
        open = false;
        continue;
      }
      const j = (i + 1) % g.nv;
      if (!open) {
        c.moveTo(g.x[i], g.y[i]);
        open = true;
      }
      c.lineTo(g.x[j], g.y[j]);
    }
    c.strokeStyle = wc;
    c.globalAlpha = 0.12 + fin * 0.25;
    c.lineWidth = 22;
    c.stroke();
    c.globalAlpha = 1;
    c.lineWidth = 6;
    c.stroke();
    // exit pads; the multiplier is shown as pips (one dot per new shape), no text
    for (const X of S.ex) {
      const col = MULTC[X.m] || '#4dff7a',
        pr = 10 + X.fl * 5,
        gap = 32;
      c.fillStyle = col;
      c.fillRect(X.x - X.hw + 6, g.ey + 2, X.hw * 2 - 12, 10 + X.fl * 8);
      for (let i = 0; i < X.m; i++) {
        c.beginPath();
        c.arc(X.x + (i - (X.m - 1) / 2) * gap, g.ey + 46, pr, 0, TAU);
        c.fill();
      }
    }
    for (const o of S.bars) {
      const cx = Math.cos(o.a) * o.L,
        sy = Math.sin(o.a) * o.L;
      c.strokeStyle = o.fl > 0 ? '#ffe0b0' : '#ff9d3d';
      c.lineWidth = g.bt * 2;
      c.beginPath();
      c.moveTo(o.x - cx, o.y - sy);
      c.lineTo(o.x + cx, o.y + sy);
      c.stroke();
      c.fillStyle = '#2a2230';
      c.beginPath();
      c.arc(o.x, o.y, 6, 0, TAU);
      c.fill();
    }
    for (const o of S.bump) {
      c.globalAlpha = 0.16 + o.fl * 0.4;
      c.fillStyle = '#ff4fa3';
      c.beginPath();
      c.arc(o.x, o.y, o.r + 8 + o.fl * 12, 0, TAU);
      c.fill();
      c.globalAlpha = 1;
      c.strokeStyle = o.fl > 0.2 ? '#fff' : '#ff4fa3';
      c.lineWidth = 6;
      c.beginPath();
      c.arc(o.x, o.y, o.r - 3, 0, TAU);
      c.stroke();
      c.fillStyle = 'rgba(255,79,163,.35)';
      c.beginPath();
      c.arc(o.x, o.y, Math.max(4, o.r - 12), 0, TAU);
      c.fill();
    }
    drawParts(c, S);
    if (+p.trail) for (const b of S.balls) trail(c, b);
    for (const r of S.rings) {
      const k = r.t / 0.45;
      c.globalAlpha = 1 - k;
      c.strokeStyle = r.c;
      c.lineWidth = 4;
      c.beginPath();
      c.arc(r.x, r.y, r.r * (1 + k * 1.6), 0, TAU);
      c.stroke();
    }
    c.globalAlpha = 1;
    for (const b of S.balls) {
      const sc = clamp((S.t - b.bt) / 0.18, 0.2, 1);
      c.save();
      c.translate(b.x, b.y);
      c.rotate(b.ang);
      c.scale(sc, sc);
      c.fillStyle = b.c;
      c.beginPath();
      if (b.v) {
        b.v.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
        c.closePath();
      } else c.arc(0, 0, b.r, 0, TAU);
      c.fill();
      c.strokeStyle = 'rgba(255,255,255,.55)';
      c.lineWidth = 3;
      c.stroke();
      c.fillStyle = 'rgba(255,255,255,.45)';
      c.beginPath();
      c.arc(b.r * 0.38, 0, b.r * 0.2, 0, TAU);
      c.fill();
      c.restore();
    }
    // "+N" without text: N bright dots rising from the exit
    for (const l of S.labs) {
      c.globalAlpha = clamp(1.4 - l.t * 1.3, 0, 1);
      c.fillStyle = l.c;
      const pr = 7 + 5 * Math.min(1, l.t * 6);
      for (let i = 0; i < l.n; i++) {
        c.beginPath();
        c.arc(l.x + (i - (l.n - 1) / 2) * pr * 2.6, l.y, pr, 0, TAU);
        c.fill();
      }
    }
    c.globalAlpha = 1;
    if (S.fin) {
      // finale: the shaft fills with a green pulse and rings spread from every exit
      const k = S.t - S.fin;
      c.beginPath();
      for (let i = 0; i < g.nv; i++) i ? c.lineTo(g.x[i], Math.min(g.y[i], g.ey)) : c.moveTo(g.x[i], g.y[i]);
      c.closePath();
      c.globalAlpha = clamp(0.3 - k * 0.12, 0, 0.3);
      c.fillStyle = '#4dff7a';
      c.fill();
      c.lineWidth = 6;
      for (const X of S.ex)
        for (let j = 0; j < 3; j++) {
          const q = k - j * 0.25;
          if (q < 0 || q > 1.4) continue;
          c.globalAlpha = clamp(1 - q / 1.4, 0, 1);
          c.strokeStyle = MULTC[X.m] || '#4dff7a';
          c.beginPath();
          c.arc(X.x, g.ey, 30 + q * 420, Math.PI, TAU);
          c.stroke();
        }
      c.globalAlpha = 1;
    }
  },
};
