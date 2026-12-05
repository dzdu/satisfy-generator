/* lasers: shared constants and geometry helpers. */
import { ARENA, CX, CY, D, TAU, rr } from '../../core/index.js';

/* ---------- colour helpers ---------- */
export function hslParse(s) {
  const m = /hsl\(\s*([\d.]+)\s*,\s*([\d.]+)%\s*,\s*([\d.]+)%/.exec(s);
  return m ? [+m[1], +m[2], +m[3]] : [0, 0, 100];
}
export function hslRgb(s) {
  const [h, sa, l] = hslParse(s),
    S2 = sa / 100,
    L = l / 100,
    k = (n) => (n + h / 30) % 12,
    a = S2 * Math.min(L, 1 - L);
  const f = (n) => L - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1));
  return [Math.round(f(0) * 255), Math.round(f(8) * 255), Math.round(f(4) * 255)];
}
// hue upper bound and colour word; name = [singular key, plural key] — the |m / |pl context picks the Russian form
export const NAMES = [
  [15, 'red'],
  [40, 'orange'],
  [66, 'yellow'],
  [92, 'lime'],
  [152, 'green'],
  [186, 'teal'],
  [206, 'sky blue'],
  [252, 'blue'],
  [285, 'purple'],
  [338, 'pink'],
  [361, 'red'],
];
export function colName(s) {
  const [h, sa] = hslParse(s);
  let w = 'red';
  if (sa < 40) w = 'white';
  else
    for (const n of NAMES)
      if (h < n[0]) {
        w = n[1];
        break;
      }
  return [w + '|m', w + '|pl'];
}
export const cap1 = (s) => s.charAt(0).toUpperCase() + s.slice(1);
/* ---------- constants ---------- */
export const PG = 128,
  PCELL = (ARENA * 2) / PG; // territory grid
export const PK_R = 24,
  PK_MAX = 4; // pickups

export function beamAngle(f, k, p) {
  if (p.layout === 'even') return f.a + (k * TAU) / Math.max(1, f.nbF);
  if (p.layout === 'random') return f.a + f.offs[k];
  return f.a + (k - (f.nbF - 1) / 2) * p.fan * D;
}
export function escal(S, p) {
  // damage multiplier: grows after 12 s; sudden death after 55 s
  const t = S.t;
  let m = 1 + (p.esc * Math.max(0, t - 12)) / 15;
  if (t > 55) m *= 1 + (t - 55) * 0.35;
  return m;
}
export function addBeams(S, p, f, n) {
  const before = f.nb;
  f.nb = Math.min(p.cap, f.nb + n);
  for (let k = before; k < f.nb; k++) {
    f.offs[k] = rr(-Math.PI, Math.PI);
    f.lens[k] = 0;
  }
  if (f.nb > before) {
    f.grow = 1;
    S.pops.push({ f, t: 0, c: f.c });
    S.sfx(Math.min(15, 4 + (f.nb % 12)), 0.14);
  }
}
export const alive = (S) => S.f.filter((f) => f.alive);
export function sides(S) {
  const s = new Set();
  for (const f of S.f) if (f.alive) s.add(S.teams ? f.team : f.id);
  return s.size;
}
/* ---------- territory painting ---------- */
export function paint(S, p) {
  const g = S.grid;
  for (const f of S.f) {
    if (!f.alive) continue;
    for (let k = 0; k < f.nb; k++) {
      const a = beamAngle(f, k, p),
        ux = Math.cos(a),
        uy = Math.sin(a),
        len = f.lens[k],
        n = Math.ceil(len / (PCELL * 0.7));
      for (let i = 0; i <= n; i++) {
        const d = (len * i) / Math.max(1, n),
          cx = Math.floor((f.x + ux * d - CX + ARENA) / PCELL),
          cy = Math.floor((f.y + uy * d - CY + ARENA) / PCELL);
        if (cx < 0 || cy < 0 || cx >= PG || cy >= PG) continue;
        const j = cy * PG + cx,
          o = g[j];
        if (o === -2 || o === f.id) continue;
        if (o >= 0) S.score[o]--;
        g[j] = f.id;
        S.score[f.id]++;
        S.pDirty = true;
      }
    }
  }
}
export function drawPaint(c, S) {
  if (!S.pc) {
    let cv = null;
    if (typeof document !== 'undefined' && document.createElement) {
      cv = document.createElement('canvas');
      cv.width = PG;
      cv.height = PG;
    } else if (typeof OffscreenCanvas !== 'undefined') cv = new OffscreenCanvas(PG, PG);
    if (!cv) return;
    S.pc = cv;
    S.pcx = cv.getContext('2d');
    if (!S.pcx) return;
    S.pimg = S.pcx.createImageData(PG, PG);
    S.pDirty = true;
  }
  if (!S.pcx) return;
  if (S.pDirty) {
    const d = S.pimg.data,
      g = S.grid;
    for (let i = 0; i < g.length; i++) {
      const o = g[i],
        j = i * 4;
      if (o < 0) {
        d[j + 3] = 0;
        continue;
      }
      const rgb = S.f[o].rgb;
      d[j] = rgb[0];
      d[j + 1] = rgb[1];
      d[j + 2] = rgb[2];
      d[j + 3] = 255;
    }
    S.pcx.putImageData(S.pimg, 0, 0);
    S.pDirty = false;
  }
  c.globalAlpha = 0.45;
  c.imageSmoothingEnabled = true;
  c.drawImage(S.pc, CX - ARENA, CY - ARENA, ARENA * 2, ARENA * 2);
  c.globalAlpha = 1;
}
export function drawBar(c, S) {
  // stacked share bar under the arena
  const x0 = CX - 400,
    w = 800,
    y = CY + ARENA + 60;
  let x = x0;
  c.fillStyle = 'rgba(255,255,255,.12)';
  c.fillRect(x0, y, w, 30);
  const order = S.f.map((f, i) => i).sort((a, b) => S.score[b] - S.score[a]);
  for (const i of order) {
    const ww = (w * S.score[i]) / S.inCells;
    c.fillStyle = S.f[i].c;
    c.fillRect(x, y, ww, 30);
    x += ww;
  }
  c.strokeStyle = 'rgba(255,255,255,.5)';
  c.lineWidth = 3;
  c.strokeRect(x0, y, w, 30);
}
