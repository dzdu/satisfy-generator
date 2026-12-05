/* multipliers: rendering. */
import { CX, CY, TAU, clamp, drawParts, trail } from '../../core/index.js';
import { NEON, RIM, RA } from './helpers.js';

export default {
  draw(c, S, p) {
    const g = p.glow;
    c.lineCap = 'round';
    // arena
    if (g) {
      c.globalAlpha = 0.18;
      c.strokeStyle = NEON;
      c.lineWidth = 18;
      c.beginPath();
      c.arc(CX, CY, RA, 0, TAU);
      c.stroke();
      c.globalAlpha = 1;
    }
    c.strokeStyle = NEON;
    c.lineWidth = 6;
    c.beginPath();
    c.arc(CX, CY, RA, 0, TAU);
    c.stroke();
    // side launcher: a short barrel on the rim aimed along the shot, with a chevron and a muzzle flash
    const L = S.lch;
    c.save();
    c.translate(L.x, L.y);
    c.rotate(L.a);
    const kb = -L.f * 10; // recoil
    if (g) {
      c.globalAlpha = 0.2;
      c.fillStyle = NEON;
      c.beginPath();
      c.roundRect ? c.roundRect(kb - 46, -34, 128, 68, 26) : c.rect(kb - 46, -34, 128, 68);
      c.fill();
      c.globalAlpha = 1;
    }
    c.fillStyle = '#0b1418';
    c.strokeStyle = NEON;
    c.lineWidth = 6;
    c.beginPath();
    c.roundRect ? c.roundRect(kb - 36, -25, 108, 50, 18) : c.rect(kb - 36, -25, 108, 50);
    c.fill();
    c.stroke();
    c.fillStyle = '#fff';
    for (const o of [0, 24]) {
      c.beginPath();
      c.moveTo(kb + o - 6, -14);
      c.lineTo(kb + o + 12, 0);
      c.lineTo(kb + o - 6, 14);
      c.lineTo(kb + o, 0);
      c.closePath();
      c.fill();
    }
    if (L.f > 0) {
      c.globalAlpha = L.f * 0.7;
      c.beginPath();
      c.arc(84, 0, 12 + L.f * 26, 0, TAU);
      c.fill();
      c.globalAlpha = 1;
    }
    c.restore();
    // rings: lower half minus the hole
    for (const a of S.arcs) {
      const segs = a.hw
        ? [
            [0, a.hc - a.hw],
            [a.hc + a.hw, Math.PI],
          ]
        : [[0, Math.PI]];
      for (const [f, t] of segs) {
        if (t - f < 0.005) continue;
        if (g) {
          c.globalAlpha = 0.2;
          c.strokeStyle = NEON;
          c.lineWidth = 16;
          c.beginPath();
          c.arc(CX, CY, a.R, f + a.rot, t + a.rot);
          c.stroke();
          c.globalAlpha = 1;
        }
        c.strokeStyle = NEON;
        c.lineWidth = S.th;
        c.beginPath();
        c.arc(CX, CY, a.R, f + a.rot, t + a.rot);
        c.stroke();
      }
    }
    for (const b of S.balls) {
      trail(c, b);
      c.fillStyle = b.c;
      c.beginPath();
      c.arc(b.x, b.y, b.r, 0, TAU);
      c.fill();
    }
    drawParts(c, S);
    for (const f of S.fx) {
      c.globalAlpha = clamp(1 - f.t / 0.6, 0, 1) * 0.7;
      c.strokeStyle = RIM;
      c.lineWidth = 4 * f.k;
      c.beginPath();
      c.arc(f.x, f.y, S.cr + f.t * 140 * f.k, 0, TAU);
      c.stroke();
    }
    c.globalAlpha = 1;
    for (const cn of S.coins) this.coin(c, cn.x, cn.y, S.cr * (1 + cn.f * 0.18), cn.v, cn.f, S.capped);
    if (S.flash > 0) {
      c.globalAlpha = S.flash;
      c.strokeStyle = '#fff';
      c.lineWidth = 10;
      c.beginPath();
      c.arc(CX, CY, RA * (1 - S.flash) + 20, 0, TAU);
      c.stroke();
      c.globalAlpha = 1;
    }
  },
};
