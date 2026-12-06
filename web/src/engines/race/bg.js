/* Marble race backdrops, one per theme, drawn behind the track with parallax (they scroll slower than the track as
   the camera climbs). Decorations come from their own generator seeded by the run's seed, so they never change the
   physics' random sequence. */
import { H, TAU, W, mulberry } from '../../core/index.js';

export const THEMES = [
  ['sky', 'Blue sky'],
  ['space', 'Space'],
  ['city', 'Night city'],
  ['ocean', 'Under the sea'],
  ['sunset', 'Sunset sky'],
  ['lava', 'Lava cave'],
];

const SKY = {
  sky: ['#7fd3f7', '#bfeaff'],
  space: ['#0b0a24', '#02010a'],
  city: ['#2a1145', '#0b0716'],
  ocean: ['#0c4a6e', '#04172a'],
  sunset: ['#ff9a62', '#5b2a6e'],
  lava: ['#3a0d08', '#0b0303'],
};

/** Obstacle colour per theme: solid black on the light sky, light shapes on the dark themes. */
export const INK = {
  sky: '#101014',
  space: '#e9e6ff',
  city: '#ffd9f4',
  ocean: '#dff6ff',
  sunset: '#2a1238',
  lava: '#ffb27a',
};

/** Decorations for a track of the given height: [{x, y, s, k}] in "backdrop" coordinates. */
export function decor(theme, seed, height) {
  const r = mulberry(seed ^ 0x2545f491);
  const out = [];
  const n = Math.ceil(height / 120);
  for (let i = 0; i < n; i++) out.push({ x: r() * W, y: r() * height, s: r(), k: Math.floor(r() * 4) });
  return out;
}

function stars(c, D, off) {
  for (const d of D) {
    const y = d.y - off;
    if (y < -20 || y > H + 20) continue;
    c.fillStyle = `rgba(255,255,255,${0.3 + d.s * 0.7})`;
    c.fillRect(d.x, y, 2 + d.s * 3, 2 + d.s * 3);
    if (d.k === 0 && d.s > 0.85) {
      c.fillStyle = `hsla(${d.x % 360},60%,60%,.55)`;
      c.beginPath();
      c.arc(d.x, y, 60 + d.s * 60, 0, TAU);
      c.fill();
    }
  }
}

function city(c, D, off) {
  for (const d of D) {
    const y = d.y - off * 0.8;
    if (y < -400 || y > H + 50) continue;
    const w = 90 + d.s * 120;
    const x = d.k % 2 ? d.x * 0.25 : W - d.x * 0.25 - w;
    c.fillStyle = 'rgba(20,10,40,.85)';
    c.fillRect(x, y, w, 360);
    c.fillStyle = d.k === 3 ? 'rgba(255,90,200,.7)' : 'rgba(255,220,120,.55)';
    for (let i = 0; i < 6; i++)
      for (let j = 0; j < 3; j++) if ((i + j + d.k) % 3) c.fillRect(x + 14 + j * (w / 3), y + 20 + i * 54, 14, 22);
  }
}

function ocean(c, D, off, t) {
  for (const d of D) {
    const y = ((((d.y - off * 0.6 - t * (30 + d.s * 50)) % (H + 200)) + H + 200) % (H + 200)) - 100;
    c.strokeStyle = 'rgba(180,230,255,.45)';
    c.lineWidth = 3;
    c.beginPath();
    c.arc(d.x + Math.sin(t + d.x) * 10, y, 6 + d.s * 16, 0, TAU);
    c.stroke();
  }
  c.fillStyle = 'rgba(255,255,255,.05)';
  for (let i = 0; i < 4; i++) {
    c.beginPath();
    c.moveTo(150 + i * 260, 0);
    c.lineTo(250 + i * 260, 0);
    c.lineTo(450 + i * 260, H);
    c.lineTo(250 + i * 260, H);
    c.fill();
  }
}

function sunset(c, D, off) {
  c.fillStyle = 'rgba(255,230,150,.6)';
  c.beginPath();
  c.arc(W * 0.7, 420 - off * 0.02, 160, 0, TAU);
  c.fill();
  for (const d of D) {
    const y = d.y - off * 0.5;
    if (y < -150 || y > H + 150) continue;
    c.fillStyle = 'rgba(255,240,245,.5)';
    for (let i = 0; i < 4; i++) {
      c.beginPath();
      c.arc(d.x + i * 55, y + (i % 2) * -20, 50 + d.s * 30, 0, TAU);
      c.fill();
    }
  }
}

function lava(c, D, off, t) {
  for (const d of D) {
    const y = d.y - off * 0.7;
    if (y < -200 || y > H + 200) continue;
    c.fillStyle = 'rgba(40,12,8,.9)';
    const x = d.k % 2 ? -40 : W - 120 + 40;
    c.beginPath();
    c.ellipse(x + 60, y, 140 + d.s * 60, 120, 0, 0, TAU);
    c.fill();
    const glow = 0.3 + 0.3 * Math.sin(t * 3 + d.x);
    c.fillStyle = `rgba(255,${100 + d.k * 30},30,${glow})`;
    c.fillRect(d.x, ((y + t * 60) % H) + 0, 4 + d.s * 4, 4 + d.s * 4);
  }
}

function clouds(c, D, off) {
  c.fillStyle = 'rgba(255,255,255,.85)';
  for (const d of D) {
    const y = d.y - off * 0.6;
    if (y < -150 || y > H + 150) continue;
    const s = 0.6 + d.s;
    for (const [dx, dy, rr] of [
      [0, 0, 46],
      [50, -22, 56],
      [105, 0, 44],
      [52, 14, 40],
    ]) {
      c.beginPath();
      c.arc(d.x + dx * s, y + dy * s, rr * s, 0, TAU);
      c.fill();
    }
  }
}

const DRAW = { sky: clouds, space: stars, city, ocean, sunset, lava };

/** Paints the whole screen for `theme` with the camera at world y `cam`. */
export function backdrop(c, S, theme) {
  const [a, b] = SKY[theme] || SKY.space;
  const g = c.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, a);
  g.addColorStop(1, b);
  c.fillStyle = g;
  c.fillRect(0, 0, W, H);
  (DRAW[theme] || stars)(c, S.decor, S.cam * 0.35, S.t);
}
