/* escape: rendering. */
import { CX, CY, TAU, clamp, drawBall, drawParts, pal, trail } from '../../core/index.js';
import { ANIM } from './helpers.js';

export default {
  /* ---------- drawing ---------- */
  pathArcs(c, R, arcs) {
    c.beginPath();
    for (const [a0, a1] of arcs) {
      c.moveTo(CX + Math.cos(a0) * R, CY + Math.sin(a0) * R);
      c.arc(CX, CY, R, a0, a1);
    }
  },
  drawRing(c, S, p, r, alpha, wMul, col) {
    const arcs = this.arcs(r),
      th = S.th * wMul,
      R = r.R,
      look = p.look;
    col = col || r.c;
    c.globalAlpha = alpha;
    if (p.glow) {
      c.strokeStyle = col;
      c.lineCap = 'round';
      c.globalAlpha = alpha * 0.2;
      c.lineWidth = Math.max(th * 3, th + 10);
      this.pathArcs(c, R, arcs);
      c.stroke();
      c.globalAlpha = alpha;
    }
    if (look === 'lines') {
      const m = clamp(Math.round(th / 2.6), 2, 6),
        lw = Math.max(1, th / (2 * m) + 0.3);
      c.strokeStyle = col;
      c.lineCap = 'butt';
      c.lineWidth = lw;
      c.beginPath();
      for (let j = 0; j < m; j++) {
        const rr2 = R - th / 2 + ((j + 0.5) * th) / m;
        for (const [a0, a1] of arcs) {
          c.moveTo(CX + Math.cos(a0) * rr2, CY + Math.sin(a0) * rr2);
          c.arc(CX, CY, rr2, a0, a1);
        }
      }
      c.stroke();
    } else if (look === 'double') {
      const lw = Math.max(1.5, th * 0.3);
      c.strokeStyle = col;
      c.lineCap = 'round';
      c.lineWidth = lw;
      c.beginPath();
      for (const s of [-1, 1]) {
        const rr2 = R + s * Math.max(0, th / 2 - lw / 2);
        for (const [a0, a1] of arcs) {
          c.moveTo(CX + Math.cos(a0) * rr2, CY + Math.sin(a0) * rr2);
          c.arc(CX, CY, rr2, a0, a1);
        }
      }
      c.stroke();
    } else if (look === 'dashed') {
      const seg = (TAU * R) / Math.max(8, Math.round((TAU * R) / (22 + th * 2.4)));
      c.setLineDash([seg * 0.74, seg * 0.26]);
      c.lineDashOffset = 0;
      c.strokeStyle = col;
      c.lineCap = 'butt';
      c.lineWidth = th;
      for (const [a0, a1] of arcs) {
        c.beginPath();
        c.arc(CX, CY, R, a0, a1);
        c.stroke();
      }
      c.setLineDash([]);
    } else {
      let st = col;
      if (look === 'gradient' && c.createConicGradient && alpha >= 1) {
        const g = c.createConicGradient(r.rot + (r.gaps.length ? r.gaps[0].c : 0), CX, CY),
          t = S.rings.length > 1 ? r.i / (S.rings.length - 1) : 0.5;
        g.addColorStop(0, col);
        g.addColorStop(0.5, pal(p.palette, 1 - t));
        g.addColorStop(1, col);
        st = g;
      }
      c.strokeStyle = st;
      c.lineCap = 'round';
      c.lineWidth = th;
      this.pathArcs(c, R, arcs);
      c.stroke();
    }
    if (r.pulse > 0 && alpha >= 1) {
      c.globalAlpha = r.pulse * 0.55;
      c.strokeStyle = '#fff';
      c.lineCap = 'round';
      c.lineWidth = Math.max(1.2, th * 0.45);
      this.pathArcs(c, R, arcs);
      c.stroke();
    }
    c.globalAlpha = 1;
  },
  draw(c, S, p) {
    const now = S.t;
    for (const r of S.rings) {
      if (r.alive) {
        this.drawRing(c, S, p, r, 1, 1);
        continue;
      }
      const age = now - r.bt;
      if (p.brk === 'fade' && age < ANIM.fade) {
        const k = age / ANIM.fade,
          rr0 = r.R;
        r.R = rr0 + 26 * k;
        this.drawRing(c, S, p, r, (1 - k) * (1 - k), 1 - 0.6 * k);
        r.R = rr0;
      } else if (p.brk === 'flash' && age < ANIM.flash) {
        const k = age / ANIM.flash;
        this.drawRing(c, S, p, r, 1 - k, 1 + 2.5 * (1 - k), '#ffffff');
      }
    }
    // durability: no text — remaining hits are pips on the ring, and a worn ring gets darker
    if (S.rings.some((r) => r.hp0 > 0)) {
      const thick = S.th >= 12,
        pr = thick ? clamp(S.th * 0.34, 3, 10) : clamp(S.th * 0.75, 3, 6);
      for (const r of S.rings) {
        if (!r.alive || r.hp0 <= 0) continue;
        const arcs = this.arcs(r),
          wear = 1 - r.hp / r.hp0;
        if (wear > 0) {
          c.globalAlpha = wear * 0.5;
          c.strokeStyle = '#000';
          c.lineCap = 'round';
          c.lineWidth = S.th + 0.5;
          this.pathArcs(c, r.R, arcs);
          c.stroke();
          c.globalAlpha = 1;
        }
        c.fillStyle = thick ? '#120e16' : '#fff';
        const [a0, a1] = arcs[0],
          am = (a0 + a1) / 2,
          st = (pr * 3.2) / r.R;
        for (let j = 0; j < r.hp; j++) {
          const a = am + (j - (r.hp - 1) / 2) * st;
          c.beginPath();
          c.arc(CX + Math.cos(a) * r.R, CY + Math.sin(a) * r.R, pr, 0, TAU);
          c.fill();
        }
      }
    }
    if (S.shards.length) {
      c.lineCap = 'round';
      c.lineWidth = Math.max(2, S.th);
      for (const q of S.shards) {
        const mx = CX + Math.cos(q.am) * q.R + q.x,
          my = CY + Math.sin(q.am) * q.R + q.y;
        c.save();
        c.translate(mx, my);
        c.rotate(q.ang);
        c.globalAlpha = clamp(q.l / 0.5, 0, 1);
        c.strokeStyle = q.c;
        c.beginPath();
        c.arc(-Math.cos(q.am) * q.R, -Math.sin(q.am) * q.R, q.R, q.a0, q.a1);
        c.stroke();
        c.restore();
      }
      c.globalAlpha = 1;
    }
    drawParts(c, S);
    for (const b of S.balls) {
      if (b.out) continue;
      const ts = p.trailStyle,
        t = b.tr;
      if (ts === 'dots' && t.length > 1) {
        c.fillStyle = b.tc || b.c;
        for (let i = 0; i < t.length; i += 2) {
          const k = (i + 1) / t.length;
          c.globalAlpha = k * 0.7;
          c.beginPath();
          c.arc(t[i][0], t[i][1], b.r * (0.25 + 0.55 * k), 0, TAU);
          c.fill();
        }
        c.globalAlpha = 1;
      } else if (ts === 'comet' && t.length > 1) {
        c.fillStyle = b.tc || b.c;
        for (let i = 0; i < t.length; i++) {
          const k = (i + 1) / t.length;
          c.globalAlpha = k * k * 0.45;
          c.beginPath();
          c.arc(t[i][0], t[i][1], b.r * (0.3 + 0.9 * k), 0, TAU);
          c.fill();
        }
        c.globalAlpha = 1;
      } else trail(c, b);
      drawBall(c, b, p.glow);
    }
  },
};
