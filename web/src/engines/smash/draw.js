/* smash: rendering. */
import { ARENA, CX, CY, TAU, W, drawBall, drawParts, trail } from '../../core/index.js';
import { LY, LH, mkCanvas, sprite } from './helpers.js';
import { crown, teamBar } from './play.js';

export default {
  draw(c, S, p) {
    const cr = p.cell * 0.94;
    const fl = S.fin >= 0 ? Math.max(0, 1 - (S.t - S.fin) / 1.2) : 0;
    c.strokeStyle = fl ? '#fff' : 'rgba(255,240,200,.85)';
    c.globalAlpha = 0.16 + fl * 0.3;
    c.lineWidth = 22 + fl * 30;
    c.beginPath();
    c.arc(CX, CY, ARENA, 0, TAU);
    c.stroke();
    c.globalAlpha = 1;
    c.lineWidth = 6;
    c.beginPath();
    c.arc(CX, CY, ARENA, 0, TAU);
    c.stroke();
    // cached field + pile layer: full render once, then erase popped cells / add settled pile cells incrementally
    if (!S.L) {
      const cv = mkCanvas(W, LH);
      S.L = cv ? { cv, x: cv.getContext('2d'), full: true } : { cv: null, full: true };
    }
    const L = S.L,
      put = (x, q) => {
        const s = sprite(S.cols[q.ci], cr);
        x.drawImage(s.cv, q.x - s.sz / 2, q.y - LY - s.sz / 2);
      };
    if (L.cv) {
      const x = L.x;
      if (L.full) {
        x.clearRect(0, 0, W, LH);
        for (const q of S.cells) if (q.alive) put(x, q);
        for (const q of S.pile) put(x, q);
        L.full = false;
      } else {
        if (S.er.length) {
          x.globalCompositeOperation = 'destination-out';
          x.fillStyle = '#000';
          x.beginPath();
          for (const q of S.er) {
            x.moveTo(q.x + cr + 1, q.y - LY);
            x.arc(q.x, q.y - LY, cr + 1, 0, TAU);
          }
          x.fill();
          x.globalCompositeOperation = 'source-over';
        }
        for (const q of S.pileNew) put(x, q);
      }
      c.drawImage(L.cv, 0, LY);
    } else {
      S.cols.forEach((col, ci) => {
        c.fillStyle = col;
        c.beginPath();
        for (const q of S.cells)
          if (q.alive && q.ci === ci) {
            c.moveTo(q.x + cr, q.y);
            c.arc(q.x, q.y, cr, 0, TAU);
          }
        for (const q of S.pile)
          if (q.ci === ci) {
            c.moveTo(q.x + cr, q.y);
            c.arc(q.x, q.y, cr, 0, TAU);
          }
        c.fill();
      });
    }
    S.er.length = 0;
    S.pileNew.length = 0;
    if (L.cv) {
      for (const v of S.van) {
        const u = v.t / 0.3,
          k = u < 0.3 ? 1 + u : 1.3 * (1 - (u - 0.3) / 0.7),
          s = sprite(S.cols[v.ci], cr);
        if (k <= 0) continue;
        c.globalAlpha = 1 - u * 0.4;
        c.drawImage(s.cv, v.x - (s.sz * k) / 2, v.y - (s.sz * k) / 2, s.sz * k, s.sz * k);
      }
      c.globalAlpha = 1;
      for (const d of S.deb) {
        if (d.y > 1700) continue;
        const s = sprite(S.cols[d.ci], cr);
        c.globalAlpha = d.y > 1540 ? (1700 - d.y) / 160 : 1;
        c.drawImage(s.cv, d.x - s.sz / 2, d.y - s.sz / 2);
      }
      c.globalAlpha = 1;
    }
    drawParts(c, S);
    if (fl > 0) {
      c.globalAlpha = fl;
      c.strokeStyle = '#fff';
      c.lineWidth = 10 * fl;
      c.beginPath();
      c.arc(CX, CY, ARENA * (1 - fl), 0, TAU);
      c.stroke();
      c.globalAlpha = 1;
    }
    const shown = new Set();
    for (const b of S.balls) {
      if (!b.on) {
        if (shown.has(b.slot)) continue;
        shown.add(b.slot);
        c.globalAlpha = 0.6 + 0.3 * Math.sin(S.t * 12);
        drawBall(c, b, false);
        c.globalAlpha = 1;
        continue;
      }
      trail(c, b);
      drawBall(c, b, true);
      if (S.race) {
        c.strokeStyle = '#fff';
        c.lineWidth = 4;
        c.beginPath();
        c.arc(b.x, b.y, b.r, 0, TAU);
        c.stroke();
      }
      if (b.win) crown(c, b.x, b.y - b.r - 8, Math.max(14, b.r * 0.7), b.win);
    }
    if (S.race) teamBar(c, S);
  },
};
