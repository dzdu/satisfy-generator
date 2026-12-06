/* Trap sprites for drawing: loaded on first use from /assets/race/, recoloured to the theme's ink (deadly traps red)
   and cached per colour. Until a sprite has loaded (and outside a browser) the trap is drawn as its outline points. */
import { TAU } from '../../core/index.js';

export const DEATH_INK = '#e0262f';
const images = new Map(); // file → HTMLImageElement
const tinted = new Map(); // file|colour → canvas

function image(file) {
  if (typeof Image === 'undefined') return null;
  let img = images.get(file);
  if (!img) {
    img = new Image();
    img.src = `/assets/race/${file}`;
    images.set(file, img);
  }
  return img.complete && img.naturalWidth ? img : null;
}

function tint(file, col) {
  const key = `${file}|${col}`;
  if (tinted.has(key)) return tinted.get(key);
  const img = image(file);
  if (!img || typeof document === 'undefined') return null;
  const cv = document.createElement('canvas');
  cv.width = img.naturalWidth;
  cv.height = img.naturalHeight;
  const g = cv.getContext('2d');
  g.drawImage(img, 0, 0);
  g.globalCompositeOperation = 'source-in';
  g.fillStyle = col;
  g.fillRect(0, 0, cv.width, cv.height);
  tinted.set(key, cv);
  return cv;
}

/** Draws trap o (placed) in colour `ink`. */
export function drawTrap(c, o, ink) {
  const col = o.t.death ? DEATH_INK : ink;
  const spr = tint(o.t.file, col);
  if (!spr) {
    c.fillStyle = col;
    for (let i = 0; i < o.P.length; i += 2) {
      c.beginPath();
      c.arc(o.P[i], o.P[i + 1], o.pr, 0, TAU);
      c.fill();
    }
    return;
  }
  c.save();
  c.translate(o.x, o.y);
  c.rotate(o.a);
  c.scale(o.k, o.k);
  c.drawImage(spr, -o.t.pivot[0], -o.t.pivot[1]);
  c.restore();
}
