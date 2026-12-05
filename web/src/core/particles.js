/* Short-lived square particles (sparks, shards) with gravity and drag. */
import { H, TAU, clamp } from './math.js';
import { rnd, rr } from './rng.js';

const MAX_PARTS = 5000;
const GRAVITY = 1500;

/** Emits up to n particles at (x, y); the total is capped at MAX_PARTS. */
export function burst(S, x, y, n, col, sp, size, life) {
  const k = Math.min(n, MAX_PARTS - S.parts.length);
  for (let i = 0; i < k; i++) {
    const a = rnd() * TAU;
    const s = rr(0.15, 1) * sp;
    S.parts.push({
      x,
      y,
      vx: Math.cos(a) * s,
      vy: Math.sin(a) * s,
      c: col,
      s: size * rr(0.5, 1),
      l: life * rr(0.6, 1),
      m: life,
    });
  }
}

/** Moves particles and drops the dead ones in place (no new array). */
export function stepParts(S, dt) {
  for (const p of S.parts) {
    p.vy += GRAVITY * dt;
    p.vx *= 1 - dt * 0.6;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.l -= dt;
  }
  let w = 0;
  for (const p of S.parts) if (p.l > 0 && p.y < H + 50) S.parts[w++] = p;
  S.parts.length = w;
}

export function drawParts(c, S) {
  for (const p of S.parts) {
    c.globalAlpha = clamp(p.l / p.m, 0, 1);
    c.fillStyle = p.c;
    c.fillRect(p.x - p.s / 2, p.y - p.s / 2, p.s, p.s);
  }
  c.globalAlpha = 1;
}
