/* Drawing helpers for balls, trails, arcs and simple shapes. */
import { TAU } from './math.js';

/** Tapering trail behind ball b (b.tr holds recent positions). */
export function trail(c, b) {
  const t = b.tr;
  if (t.length < 2) return;
  c.lineCap = 'round';
  c.strokeStyle = b.tc || b.c;
  for (let i = 1; i < t.length; i++) {
    const k = i / t.length;
    c.globalAlpha = k * 0.55;
    c.lineWidth = b.r * 2 * k;
    c.beginPath();
    c.moveTo(t[i - 1][0], t[i - 1][1]);
    c.lineTo(t[i][0], t[i][1]);
    c.stroke();
  }
  c.globalAlpha = 1;
}

export function drawBall(c, b, glow) {
  if (glow) {
    c.globalAlpha = 0.25;
    c.fillStyle = b.c;
    c.beginPath();
    c.arc(b.x, b.y, b.r * 2, 0, TAU);
    c.fill();
    c.globalAlpha = 1;
  }
  c.fillStyle = b.c;
  c.beginPath();
  c.arc(b.x, b.y, b.r, 0, TAU);
  c.fill();
  c.fillStyle = 'rgba(255,255,255,.5)';
  c.beginPath();
  c.arc(b.x - b.r * 0.32, b.y - b.r * 0.32, b.r * 0.34, 0, TAU);
  c.fill();
}

export function strokeArc(c, cx, cy, R, from, to, w, col, glow) {
  c.strokeStyle = col;
  if (glow) {
    c.globalAlpha = 0.22;
    c.lineWidth = w * 3.2;
    c.beginPath();
    c.arc(cx, cy, R, from, to);
    c.stroke();
    c.globalAlpha = 1;
  }
  c.lineWidth = w;
  c.beginPath();
  c.arc(cx, cy, R, from, to);
  c.stroke();
}

function shapePath(c, kind, r) {
  if (kind === 'tri') {
    for (let i = 0; i < 3; i++) {
      const a = (i * TAU) / 3 - Math.PI / 2;
      c.lineTo(Math.cos(a) * r * 1.2, Math.sin(a) * r * 1.2);
    }
  } else if (kind === 'square') {
    c.rect(-r * 0.85, -r * 0.85, r * 1.7, r * 1.7);
  } else if (kind === 'star') {
    for (let i = 0; i < 10; i++) {
      const a = (i * TAU) / 10 - Math.PI / 2;
      const q = i % 2 ? r * 0.5 : r * 1.25;
      c.lineTo(Math.cos(a) * q, Math.sin(a) * q);
    }
  } else {
    c.arc(0, 0, r, 0, TAU);
  }
}

/** Fills b as its b.shape (tri, square, star or circle), rotated by b.ang. */
export function shape(c, b) {
  c.save();
  c.translate(b.x, b.y);
  c.rotate(b.ang || 0);
  c.fillStyle = b.c;
  c.beginPath();
  shapePath(c, b.shape, b.r);
  c.closePath();
  c.fill();
  c.restore();
}
