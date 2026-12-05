/* lasers: rendering. */
import { ARENA, CX, CY, TAU, clamp, drawBall, drawParts, trail } from '../../core/index.js';
import { PK_R, beamAngle, drawPaint, drawBar } from './helpers.js';

export default {
  draw(c, S, p) {
    const L = ARENA * 2.2;
    c.save();
    c.beginPath();
    c.arc(CX, CY, ARENA, 0, TAU);
    c.clip();
    if (S.paint) drawPaint(c, S);
    const al = S.f.filter((f) => f.alive);
    if (p.sweep && S.win === null)
      for (const f of al) {
        c.globalAlpha = Math.max(0.04, 0.15 / Math.sqrt(f.nb));
        c.fillStyle = f.c;
        c.beginPath();
        for (let k = 0; k < f.nb; k++) {
          const a = beamAngle(f, k, p),
            b = a - f.s * 0.3;
          c.moveTo(f.x, f.y);
          c.lineTo(f.x + Math.cos(a) * L, f.y + Math.sin(a) * L);
          c.lineTo(f.x + Math.cos(b) * L, f.y + Math.sin(b) * L);
          c.closePath();
        }
        c.fill();
      }
    c.lineCap = 'round';
    for (const f of al) {
      c.beginPath();
      for (let k = 0; k < f.nb; k++) {
        const a = beamAngle(f, k, p),
          l = f.lens[k];
        c.moveTo(f.x, f.y);
        c.lineTo(f.x + Math.cos(a) * l, f.y + Math.sin(a) * l);
      }
      const w = clamp(6.5 - f.nb * 0.18, 2.6, 6.5);
      c.strokeStyle = f.c;
      c.globalAlpha = 0.28;
      c.lineWidth = w * 3.2;
      c.stroke();
      c.globalAlpha = 1;
      c.lineWidth = w;
      c.stroke();
      c.strokeStyle = 'rgba(255,255,255,.85)';
      c.lineWidth = Math.max(1, w * 0.3);
      c.stroke();
    }
    c.restore();
    c.strokeStyle = 'rgba(255,240,200,.85)';
    c.lineWidth = 6;
    c.beginPath();
    c.arc(CX, CY, ARENA, 0, TAU);
    c.stroke();
    for (const q of S.pk) {
      const s = PK_R * (1 + 0.15 * Math.sin(q.t * 8)) * Math.min(1, q.t * 4);
      c.save();
      c.translate(q.x, q.y);
      c.rotate(q.t * 2);
      c.fillStyle = '#fff3a0';
      c.globalAlpha = 0.3;
      c.beginPath();
      c.arc(0, 0, s * 1.7, 0, TAU);
      c.fill();
      c.globalAlpha = 1;
      c.beginPath();
      c.moveTo(0, -s);
      c.lineTo(s, 0);
      c.lineTo(0, s);
      c.lineTo(-s, 0);
      c.closePath();
      c.fill();
      c.restore();
      c.strokeStyle = '#3a2a00';
      c.lineWidth = 4;
      c.lineCap = 'round';
      c.beginPath();
      c.moveTo(q.x - 7, q.y);
      c.lineTo(q.x + 7, q.y);
      c.moveTo(q.x, q.y - 7);
      c.lineTo(q.x, q.y + 7);
      c.stroke();
    }
    for (const r of S.rings) {
      const k = r.t / 0.7;
      c.globalAlpha = 1 - k;
      c.strokeStyle = r.c;
      c.lineWidth = 10 * (1 - k) + 2;
      c.beginPath();
      c.arc(r.x, r.y, 20 + k * 220, 0, TAU);
      c.stroke();
    }
    c.globalAlpha = 1;
    drawParts(c, S);
    for (const f of al) {
      if (+p.trail) trail(c, f);
      const pulse = S.win === f ? 1 + 0.14 * Math.sin((S.t - S.endT) * 10) : 1 + f.grow * 0.25,
        r = f.r * pulse;
      drawBall(c, { x: f.x, y: f.y, r, c: f.c }, true);
      if (f.hitT > 0) {
        c.globalAlpha = clamp(f.hitT / 0.09, 0, 1) * 0.5;
        c.fillStyle = '#fff';
        c.beginPath();
        c.arc(f.x, f.y, r, 0, TAU);
        c.fill();
        c.globalAlpha = 1;
      }
      if (!S.paint) {
        c.strokeStyle = 'rgba(255,255,255,.18)';
        c.lineWidth = 5;
        c.beginPath();
        c.arc(f.x, f.y, r + 9, 0, TAU);
        c.stroke();
        const hp = clamp(f.hp / 100, 0, 1);
        c.strokeStyle = hp > 0.5 ? '#ffffff' : hp > 0.25 ? '#ffd24a' : '#ff5a4a';
        c.beginPath();
        c.arc(f.x, f.y, r + 9, -Math.PI / 2, -Math.PI / 2 + TAU * hp);
        c.stroke();
      }
      // beam-count pips: a ring of dark dots inside the ball, one per beam
      const pr = r * 0.6,
        ds = Math.min(r * 0.13, ((Math.PI * pr) / Math.max(1, f.nb)) * 0.42);
      c.fillStyle = 'rgba(16,16,26,.85)';
      c.beginPath();
      if (f.nb === 1) c.arc(f.x, f.y, r * 0.2, 0, TAU);
      else
        for (let k = 0; k < f.nb; k++) {
          const a = -Math.PI / 2 + (k * TAU) / f.nb,
            x = f.x + Math.cos(a) * pr,
            y = f.y + Math.sin(a) * pr;
          c.moveTo(x + ds, y);
          c.arc(x, y, ds, 0, TAU);
        }
      c.fill();
    }
    // "+beam" pops: an expanding ring in the fighter's colour (no text)
    for (const q of S.pops) {
      const f = q.f;
      c.globalAlpha = 1 - q.t;
      c.strokeStyle = q.c;
      c.lineWidth = 6 * (1 - q.t) + 1;
      c.beginPath();
      c.arc(f.x, f.y, f.r + 8 + q.t * 60, 0, TAU);
      c.stroke();
    }
    c.globalAlpha = 1;
    if (S.win) {
      // winner halos
      const w = S.win,
        e = S.t - S.endT;
      for (let i = 0; i < 3; i++) {
        const k = (e * 1.2 + i / 3) % 1;
        c.globalAlpha = (1 - k) * 0.8;
        c.strokeStyle = w.c;
        c.lineWidth = 8 * (1 - k) + 2;
        c.beginPath();
        c.arc(w.x, w.y, w.r * 1.3 + k * 170, 0, TAU);
        c.stroke();
      }
      c.globalAlpha = 1;
    }
    if (S.paint) drawBar(c, S);
  },
};
