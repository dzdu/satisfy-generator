/* Marble race drawing: the themed backdrop (screen space), then the world through the camera that follows the
   leader: side walls, the start ring, the sections' obstacles in the theme's ink, the chequered finish, the balls
   (number or the user's image inside, a white trail, the name above), and on top the "VS" line-up with the 3-2-1
   countdown at the start and the winner banner at the end. */
import { TAU, W, drawParts, media } from '../../core/index.js';
import { t as tr } from '../../i18n/i18n.js';
import { INK, backdrop } from './bg.js';
import { COUNTDOWN, SLOPE, nameOf } from './engine.js';
import { RING, SCREEN, X0, X1 } from './sections.js';
import { drawTrap } from './sprites.js';

const FONT = 'Manrope, system-ui, sans-serif';

function line(c, x1, y1, x2, y2, w) {
  c.lineWidth = w;
  c.beginPath();
  c.moveTo(x1, y1);
  c.lineTo(x2, y2);
  c.stroke();
}

function walls(c, S, ink) {
  c.fillStyle = ink;
  c.fillRect(0, S.cam - 10, X0, SCREEN + 20);
  c.fillRect(X1, S.cam - 10, W - X1, SCREEN + 20);
}

function ring(c, S, ink) {
  const open = S.t >= COUNTDOWN;
  c.strokeStyle = ink;
  c.lineWidth = RING.th;
  c.beginPath();
  if (open) c.arc(RING.x, RING.y, RING.R, Math.PI / 2 + 0.5, Math.PI / 2 - 0.5 + TAU);
  else c.arc(RING.x, RING.y, RING.R, 0, TAU);
  c.stroke();
}

function finishLine(c, S) {
  const sq = 34;
  for (let i = 0; X0 + i * sq < X1; i++)
    for (let j = 0; j < 2; j++) {
      c.fillStyle = (i + j) % 2 ? '#fff' : '#111';
      c.fillRect(X0 + i * sq, S.finish + j * sq, Math.min(sq, X1 - X0 - i * sq), sq);
    }
}

function obstacles(c, S, ink) {
  const top = S.cam - 300;
  const bot = S.cam + SCREEN + 300;
  c.lineCap = 'round';
  c.fillStyle = ink;
  c.strokeStyle = ink;
  for (let i = S.win[0]; i < S.win[1]; i++) {
    const o = S.obs[i];
    if (o.y < top - 300 || o.y > bot + 300) continue;
    if (o.kind === 'c') {
      c.beginPath();
      c.arc(o.x, o.y, o.r, 0, TAU);
      c.fill();
    } else if (o.kind === 'b') {
      if (o.red) c.strokeStyle = '#e8242a';
      line(c, o.x1, o.y1, o.x2, o.y2, o.bw);
      if (o.red) c.strokeStyle = ink;
    } else if (o.kind === 'g') {
      const l = o.x - o.open / 2;
      const r = o.x + o.open / 2;
      line(c, X0, o.y - (l - X0) * SLOPE, l, o.y, o.bw);
      line(c, r, o.y, X1, o.y - (X1 - r) * SLOPE, o.bw);
    } else if (o.kind === 't') {
      drawTrap(c, o, ink);
      c.fillStyle = ink;
    } else if (o.kind === 'p') {
      c.beginPath();
      o.P.forEach(([x, y], k) => (k ? c.lineTo(x, y) : c.moveTo(x, y)));
      c.closePath();
      c.fill();
    }
  }
}

/** Draws image `img` cover-fitted into a circle of radius r at the origin. */
function fill(c, img, r) {
  const w = img.width || 1;
  const h = img.height || 1;
  const k = (2 * r) / Math.min(w, h);
  c.save();
  c.beginPath();
  c.arc(0, 0, r, 0, TAU);
  c.clip();
  c.drawImage(img, (-w * k) / 2, (-h * k) / 2, w * k, h * k);
  c.restore();
}

function trail(c, b) {
  const t = b.tr;
  if (t.length < 6) return;
  c.lineCap = 'round';
  for (let i = 2; i < t.length; i += 2) {
    c.strokeStyle = `rgba(255,255,255,${(0.5 * i) / t.length})`;
    line(c, t[i - 2], t[i - 1], t[i], t[i + 1], b.r * 1.2 * (i / t.length));
  }
}

/** One ball at the origin: colour, image or number, outline. */
function face(c, b, r) {
  c.fillStyle = b.c;
  c.beginPath();
  c.arc(0, 0, r, 0, TAU);
  c.fill();
  const img = media.img[b.k];
  if (img) {
    c.save();
    c.rotate(b.ang || 0);
    fill(c, img, r);
    c.restore();
  } else {
    c.fillStyle = 'rgba(255,255,255,.45)';
    c.beginPath();
    c.arc(-r * 0.32, -r * 0.32, r * 0.3, 0, TAU);
    c.fill();
    c.fillStyle = '#111';
    c.font = `800 ${Math.round(r * 0.95)}px ${FONT}`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(String(b.k + 1), 0, r * 0.06);
  }
  c.strokeStyle = 'rgba(0,0,0,.45)';
  c.lineWidth = 4;
  c.beginPath();
  c.arc(0, 0, r, 0, TAU);
  c.stroke();
}

function label(c, text, x, y, size) {
  c.font = `800 ${size}px ${FONT}`;
  c.textAlign = 'center';
  c.textBaseline = 'alphabetic';
  c.lineJoin = 'round';
  c.strokeStyle = 'rgba(0,0,0,.75)';
  c.lineWidth = size / 4;
  c.strokeText(text, x, y);
  c.fillStyle = '#fff';
  c.fillText(text, x, y);
}

function ball(c, S, b) {
  const r = b.done ? b.pr : b.r;
  if (!b.done) trail(c, b);
  c.save();
  c.translate(b.x, b.y);
  if (!b.done && b.k === S.leader && S.t >= COUNTDOWN) {
    c.fillStyle = 'rgba(255,215,90,.4)';
    c.beginPath();
    c.arc(0, 0, r * 1.45, 0, TAU);
    c.fill();
  }
  if (b.out) c.globalAlpha = 0.55; // caught by a death trap
  face(c, b, r);
  c.restore();
  const name = media.name[b.k];
  if (b.out) label(c, '💀', b.x, b.y - r - 8, Math.round(r * 0.9));
  else if (b.done) label(c, b.place === 0 ? '👑' : String(b.place + 1), b.x, b.y - r - 12, Math.round(r * 0.8));
  else if (name) label(c, name, b.x, b.y - r - 12, 34);
}

/** The line-up above the ring and the 3-2-1-GO in it (screen space, the camera is at 0 then). */
function intro(c, S) {
  const n = S.balls.length;
  const r = Math.min(90, (W - 160) / (n * 1.5));
  const step = Math.min(r * 1.5, (W - 2 * r - 80) / Math.max(1, n - 1));
  const x0 = W / 2 - (step * (n - 1)) / 2;
  const fade = S.t < COUNTDOWN ? 1 : Math.max(0, 1 - (S.t - COUNTDOWN) * 2);
  c.save();
  c.globalAlpha = fade;
  for (const b of S.balls) {
    c.save();
    c.translate(x0 + b.k * step, 260);
    face(c, { ...b, ang: 0 }, r);
    c.restore();
  }
  label(c, 'VS', W / 2, 420, 110);
  const left = COUNTDOWN - S.t;
  const txt = left > 0 ? String(Math.ceil(left)) : 'GO!';
  label(c, txt, RING.x, RING.y + 50 - S.cam, 160);
  c.restore();
}

function banner(c, S) {
  const k = S.places[0];
  c.save();
  c.globalAlpha = Math.min(1, (S.t - S.winT) * 3);
  c.fillStyle = 'rgba(0,0,0,.55)';
  c.fillRect(0, 330, W, 330);
  c.save();
  c.translate(W / 2, 470);
  face(c, S.balls[k], 100);
  c.restore();
  label(c, `${tr('1st')}: ${nameOf(k)}`, W / 2, 640, 76);
  c.restore();
}

export function draw(c, S, p) {
  const ink = INK[p.theme] || INK.sky;
  c.save();
  backdrop(c, S, p.theme);
  c.translate(0, -S.cam);
  walls(c, S, ink);
  if (S.cam < RING.y + RING.R + 100) ring(c, S, ink);
  obstacles(c, S, ink);
  finishLine(c, S);
  for (const b of S.balls) ball(c, S, b);
  drawParts(c, S);
  c.restore();
  if (S.t < COUNTDOWN + 0.5) intro(c, S);
  if (S.winT >= 0) banner(c, S);
}
