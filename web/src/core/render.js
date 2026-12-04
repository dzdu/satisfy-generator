/* Draws one frame: background, the engine's scene and the optional title / counter overlay. */
import { CX, CY, H, W } from './math.js';
import { stepAlpha } from './sim.js';

const MAX_JUMP = 60; // a ball that moved more than this in one step teleported: don't interpolate it

function linear(c, stops) {
  const g = c.createLinearGradient(0, 0, 0, H);
  for (const [at, col] of stops) g.addColorStop(at, col);
  return g;
}

/** Background styles: id → (ctx) → fill style. */
export const BG = {
  dark: (c) => {
    const g = c.createRadialGradient(CX, CY, 100, CX, CY, 1300);
    g.addColorStop(0, '#1c1824');
    g.addColorStop(1, '#09080c');
    return g;
  },
  black: () => '#000',
  violet: (c) =>
    linear(c, [
      [0, '#24123d'],
      [0.55, '#120a20'],
      [1, '#07050c'],
    ]),
  teal: (c) =>
    linear(c, [
      [0, '#0b2c33'],
      [0.55, '#071a1f'],
      [1, '#03090b'],
    ]),
};

/** Splits text into at most 3 lines no wider than maxW. */
function wrapText(c, text, maxW) {
  const lines = [];
  let line = '';
  for (const w of text.split(/\s+/)) {
    const t = line ? `${line} ${w}` : w;
    if (c.measureText(t).width > maxW && line) {
      lines.push(line);
      line = w;
    } else line = t;
  }
  if (line) lines.push(line);
  return lines.slice(0, 3);
}

/** Engines with interp:true are drawn between the last two physics steps, so motion is smooth at any frame rate. */
function drawInterpolated(c, S) {
  const k = stepAlpha(S) - 1;
  const saved = [];
  for (const b of S.balls) {
    if (b.px === undefined || Math.abs(b.x - b.px) >= MAX_JUMP || Math.abs(b.y - b.py) >= MAX_JUMP) continue;
    saved.push(b, b.x, b.y);
    b.x += (b.x - b.px) * k;
    b.y += (b.y - b.py) * k;
  }
  S.eng.draw(c, S, S.p);
  for (let i = 0; i < saved.length; i += 3) {
    saved[i].x = saved[i + 1];
    saved[i].y = saved[i + 2];
  }
}

function drawOverlay(c, S, G) {
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillStyle = '#fff';
  if (G.title) {
    c.font = '800 66px Unbounded, system-ui, sans-serif';
    wrapText(c, G.title, 940).forEach((l, i) => c.fillText(l, CX, 230 + i * 84));
  }
  const t = G.counter && S.eng.count(S, S.p);
  if (t) {
    c.font = '700 58px Manrope, system-ui, sans-serif';
    c.fillStyle = 'rgba(255,255,255,.92)';
    c.fillText(t, CX, 1765);
  }
}

/** Renders S into context c with global settings G; overlay adds the title and counter. */
export function render(c, S, G, overlay) {
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.fillStyle = (BG[G.bg] || BG.dark)(c);
  c.fillRect(0, 0, W, H);
  if (S.eng.interp) drawInterpolated(c, S);
  else S.eng.draw(c, S, S.p);
  if (overlay) drawOverlay(c, S, G);
}
