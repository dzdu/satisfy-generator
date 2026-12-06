/* Marble race drawing: the themed backdrop (screen space), then the track seen through the camera that follows
   the leader: walls, start and finish lines, moving obstacles, the podium, and the balls with their numbers or the
   user's images inside; a winner banner at the end. */
import { TAU, W, drawParts, media } from '../../core/index.js';
import { t as tr } from '../../i18n/i18n.js';
import { backdrop } from './bg.js';
import { FINISH, X0, X1 } from './layout.js';

const INK = 'rgba(255,255,255,.9)';

function track(c, S) {
  c.fillStyle = 'rgba(0,0,0,.25)';
  c.fillRect(X0, FINISH, X1 - X0, S.start + 260 - FINISH);
  c.strokeStyle = 'rgba(255,255,255,.55)';
  c.lineWidth = 8;
  c.beginPath();
  c.moveTo(X0, S.start + 260);
  c.lineTo(X0, FINISH - 600);
  c.moveTo(X1, S.start + 260);
  c.lineTo(X1, FINISH - 600);
  c.stroke();
  // chequered finish line, start line
  const sq = 30;
  for (let i = 0; X0 + i * sq < X1; i++)
    for (let j = 0; j < 2; j++) {
      c.fillStyle = (i + j) % 2 ? '#fff' : '#111';
      c.fillRect(X0 + i * sq, FINISH - sq + j * sq, Math.min(sq, X1 - X0 - i * sq), sq);
    }
  c.fillStyle = 'rgba(255,255,255,.5)';
  c.fillRect(X0, S.start - 80, X1 - X0, 6);
  // distance marks along the walls
  c.fillStyle = 'rgba(255,255,255,.3)';
  for (let y = S.start - 500; y > FINISH + 200; y -= 500) c.fillRect(X0, y, 24, 4);
}

function line(c, x1, y1, x2, y2, w, col) {
  c.strokeStyle = col;
  c.lineWidth = w;
  c.beginPath();
  c.moveTo(x1, y1);
  c.lineTo(x2, y2);
  c.stroke();
}

function obstacles(c, S, top, bot) {
  c.lineCap = 'round';
  for (const o of S.obs) {
    const y = o.y ?? (o.y1 + o.y2) / 2;
    if (y < top - 300 || y > bot + 300) continue;
    if (o.kind === 'peg') {
      c.fillStyle = INK;
      c.beginPath();
      c.arc(o.x, o.y, o.r, 0, TAU);
      c.fill();
    } else if (o.kind === 'bump') {
      c.fillStyle = `rgba(255,${Math.round(90 + 140 * o.flash)},${Math.round(140 + 100 * o.flash)},${0.4 + 0.5 * o.flash})`;
      c.beginPath();
      c.arc(o.x, o.y, o.r + 8 * o.flash, 0, TAU);
      c.fill();
      c.strokeStyle = '#ff7aa8';
      c.lineWidth = 10;
      c.stroke();
    } else if (o.kind === 'ramp') line(c, o.x1, o.y1, o.x2, o.y2, 16, INK);
    else if (o.kind === 'spin') {
      line(c, o.x1, o.y1, o.x2, o.y2, 18, '#ffd166');
      c.fillStyle = '#fff';
      c.beginPath();
      c.arc(o.x, o.y, 11, 0, TAU);
      c.fill();
    } else if (o.kind === 'gate') {
      line(c, X0, o.y, o.gx - o.gap / 2, o.y, 16, '#7ab8ff');
      line(c, o.gx + o.gap / 2, o.y, X1, o.y, 16, '#7ab8ff');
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

function ball(c, b, r, lead) {
  c.save();
  c.translate(b.x, b.y);
  if (lead) {
    c.fillStyle = 'rgba(255,215,90,.35)';
    c.beginPath();
    c.arc(0, 0, r * 1.5, 0, TAU);
    c.fill();
  }
  c.fillStyle = b.c;
  c.beginPath();
  c.arc(0, 0, r, 0, TAU);
  c.fill();
  c.strokeStyle = 'rgba(0,0,0,.35)';
  c.lineWidth = 4;
  c.stroke();
  const img = media.img[b.k];
  if (img) {
    c.save();
    c.rotate(b.ang);
    fill(c, img, r * 0.86);
    c.restore();
  } else {
    c.fillStyle = 'rgba(255,255,255,.45)';
    c.beginPath();
    c.arc(-r * 0.32, -r * 0.32, r * 0.3, 0, TAU);
    c.fill();
    c.fillStyle = '#111';
    c.font = `800 ${Math.round(r * 0.95)}px Manrope, system-ui, sans-serif`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(String(b.k + 1), 0, r * 0.06);
  }
  if (b.done) {
    c.fillStyle = b.place === 0 ? '#ffd23c' : '#fff';
    c.font = `800 ${Math.round(r * 0.7)}px Manrope, system-ui, sans-serif`;
    c.textAlign = 'center';
    c.fillText(b.place === 0 ? '👑' : String(b.place + 1), 0, -r * 1.5);
  }
  c.restore();
}

function banner(c, S) {
  const a = Math.min(1, (S.t - S.winT) * 3);
  const k = S.places[0];
  const b = S.balls[k];
  c.save();
  c.globalAlpha = a;
  c.fillStyle = 'rgba(0,0,0,.55)';
  c.fillRect(0, 1180, W, 300);
  c.fillStyle = '#ffd23c';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.font = '900 92px Unbounded, system-ui, sans-serif';
  c.fillText(tr('WINNER!'), W / 2 + 70, 1330);
  ball(c, { ...b, x: 170, y: 1330, done: false }, 90, true);
  c.restore();
}

export function draw(c, S, p) {
  c.save();
  backdrop(c, S, p.theme);
  c.translate(0, -S.cam);
  track(c, S);
  obstacles(c, S, S.cam, S.cam + 1920);
  for (const b of S.balls) ball(c, b, b.done ? b.pr : b.r, !b.done && b.k === S.leader);
  drawParts(c, S);
  c.restore();
  if (S.winT >= 0) banner(c, S);
}
