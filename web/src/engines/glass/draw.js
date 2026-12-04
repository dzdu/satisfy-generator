/* glass: rendering. */
import { CX, CY, H, TAU, W, clamp, drawParts, trail } from '../../core/index.js';
import { AR, ATH } from './helpers.js';
import { drawCoin, drawGlass } from './render.js';

export default {
  draw(c, S, p) {
    c.fillStyle = '#000';
    c.fillRect(0, 0, W, H);
    const neon = S.neon;
    c.lineCap = 'round';
    c.strokeStyle = neon; // half-rings
    c.beginPath();
    for (let k = 0; k < S.arcR.length; k++) {
      c.moveTo(CX + Math.cos(S.arcRot[k]) * S.arcR[k], CY + Math.sin(S.arcRot[k]) * S.arcR[k]);
      c.arc(CX, CY, S.arcR[k], S.arcRot[k], S.arcRot[k] + Math.PI);
    }
    c.globalAlpha = 0.18;
    c.lineWidth = ATH * 3;
    c.stroke();
    c.globalAlpha = 1;
    c.lineWidth = ATH;
    c.stroke();
    for (const cn of S.coins) drawCoin(c, cn);
    drawGlass(c, S);
    c.strokeStyle = neon;
    c.globalAlpha = 0.22;
    c.lineWidth = 16;
    c.beginPath();
    c.arc(CX, CY, AR + 4, 0, TAU);
    c.stroke();
    c.globalAlpha = 1;
    c.lineWidth = 6;
    c.stroke();
    {
      // launcher on the rim: a white barrel pointing along the last shot + an arrow
      const L = S.launch,
        a = L.ang,
        k = 1 - L.f * 0.25,
        bx = CX + Math.cos(L.rimA) * (AR + 2),
        by = CY + Math.sin(L.rimA) * (AR + 2);
      c.save();
      c.translate(bx, by);
      c.rotate(a);
      c.fillStyle = '#fff';
      c.beginPath();
      c.arc(0, 0, 20, 0, TAU);
      c.fill();
      c.fillRect(0, -9, 42 * k, 18);
      c.beginPath();
      c.moveTo(48 * k + 4, -16);
      c.lineTo(48 * k + 30, 0);
      c.lineTo(48 * k + 4, 16);
      c.closePath();
      c.fill();
      c.restore();
    }
    if (+p.trail) for (const b of S.balls) trail(c, b);
    c.fillStyle = S.ballC;
    c.beginPath(); // balls: flat, solid
    for (const b of S.balls) {
      c.moveTo(b.x + b.r, b.y);
      c.arc(b.x, b.y, b.r, 0, TAU);
    }
    c.fill();
    for (const s of S.sh) {
      c.globalAlpha = clamp(s.l * 1.5, 0, 1) * 0.9;
      c.fillStyle = `rgb(${(150 + s.k * 100) | 0},${(200 + s.k * 50) | 0},255)`;
      const co = Math.cos(s.a) * s.s,
        si = Math.sin(s.a) * s.s;
      c.beginPath();
      c.moveTo(s.x + co, s.y + si);
      c.lineTo(s.x - si * 0.5 - co * 0.7, s.y + co * 0.5 - si * 0.7);
      c.lineTo(s.x + si * 0.3 - co * 0.2, s.y - co * 0.3 - si * 0.2);
      c.closePath();
      c.fill();
    }
    c.globalAlpha = 1;
    drawParts(c, S);
  },
};
