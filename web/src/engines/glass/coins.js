/* glass: balls, coins, multiplication and the launcher. */
import { CX, CY, TAU, arcHit, clamp, rnd, rr, wallIn } from '../../core/index.js';
import { AR, ATH, COIN, COOL, COINC } from './helpers.js';
import { isGlass } from './shatter.js';

/* ---------- balls & coins ---------- */
export function mk(S, p, x, y, vx, vy, mask) {
  return { x, y, px: x, py: y, vx, vy, r: p.ballR, c: S.ballC, mask, cd: 0, tr: [] };
}
export const room = (S, p) => Math.max(0, p.maxBalls - S.balls.length);
export function coinPos(S, cn) {
  const a = (S.ride ? S.arcRot[cn.k] : 0) + cn.th,
    R = S.arcR[cn.k];
  cn.x = CX + Math.cos(a) * R;
  cn.y = CY + Math.sin(a) * R;
}
/* The ball that hits a xN coin is replaced by exactly N balls fired out of the coin in an upward fan
   (fewer only when the cap leaves no room: N is capped at room + 1). */
export function multiply(S, p, b, cn) {
  const rm = room(S, p),
    out = Math.min(cn.m, rm + 1);
  const L = { m: cn.m, out, room: rm, glass: cn.glass, cn, t: S.t, kids: [] };
  S.log.push(L);
  cn.f = 1;
  cn.n++;
  S.muls++;
  S.idle = 0;
  b.dead = true;
  cn.cool = COOL * Math.min(4, Math.max(0.2, S.lag || 1));
  let ox = (b.x + cn.x) / 2,
    oy = (b.y + cn.y) / 2;
  if (isGlass(S, ox, oy)) {
    ox = b.x;
    oy = b.y;
  }
  const up = Math.atan2(CY - cn.y, CX - cn.x) * 0.25 - (Math.PI / 2) * 0.75,
    fan = Math.min(2.4, 0.5 + out * 0.22);
  for (let i = 0; i < out; i++) {
    const a = up + (out > 1 ? (i / (out - 1) - 0.5) * fan : 0) + rr(-0.06, 0.06),
      s = p.burst * rr(0.9, 1.1);
    let sx = ox + Math.cos(a) * 3,
      sy = oy + Math.sin(a) * 3;
    if (isGlass(S, sx, sy)) {
      sx = b.x;
      sy = b.y;
    }
    const o = mk(S, p, sx, sy, Math.cos(a) * s, Math.sin(a) * s, cn.bit);
    S.balls.push(o);
    L.kids.push(o); // fresh balls: every coin but the one that fired them
  }
  for (let i = 0; i < 12 && S.parts.length < 3000; i++) {
    const a = rnd() * TAU,
      s = rr(150, 480);
    S.parts.push({
      x: cn.x + Math.cos(a) * COIN,
      y: cn.y + Math.sin(a) * COIN,
      vx: Math.cos(a) * s,
      vy: Math.sin(a) * s,
      c: COINC[cn.m] || '#fff',
      s: rr(5, 9),
      l: 0.5,
      m: 0.5,
    });
  }
  S.sfx(clamp(4 + cn.m, 0, 15), cn.m >= 5 ? 0.3 : 0.16);
}
/* Fly a test ball from the launcher (rings at their future angles, no other balls) and report the first coin it
   would pass through, or null. Used to aim the launcher so a shot visibly reaches a multiplier. */
export function simShot(S, p, ang, sp) {
  const L = S.launch,
    b = { x: L.x, y: L.y, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp, r: p.ballR },
    h = 1 / 120,
    n = S.arcR.length,
    rot = [];
  for (let t = 0; t < 1.8; t += h) {
    for (let k = 0; k < n; k++)
      rot[k] = S.ride ? S.arcRot[k] + S.arcW[k] * t : p.sway * Math.sin((S.t + t) * (1.1 + k * 0.13) + S.arcPh[k]);
    b.vy += p.grav * h;
    b.x += b.vx * h;
    b.y += b.vy * h;
    for (let k = 0; k < n; k++) arcHit(b, CX, CY, S.arcR[k], ATH, rot[k], S.gaps, p.bounce);
    wallIn(b, CX, CY, AR, p.bounce);
    if (isGlass(S, b.x, b.y)) return null;
    for (const cn of S.coins) {
      if (cn.glass) continue;
      const a = (S.ride ? rot[cn.k] : 0) + cn.th,
        x = CX + Math.cos(a) * S.arcR[cn.k],
        y = CY + Math.sin(a) * S.arcR[cn.k];
      if (Math.hypot(b.x - x, b.y - y) < COIN * 0.8) return cn;
    }
  }
  return null;
}
/* The launcher on the rim shoots one ball, aimed at an open coin when a test flight finds one. */
export function launch(S, p) {
  const L = S.launch,
    ok = [];
  for (let a = -1.45; a <= 0.25; a += 0.035)
    for (const k of [0.9, 1, 1.1]) {
      const ang = L.side > 0 ? a : Math.PI - a,
        cn = simShot(S, p, ang, p.shot * k);
      if (cn) ok.push([ang, p.shot * k, cn.m]);
    }
  if (S.lag < 0.3 && ok.length) {
    const top = Math.max(...ok.map((o) => o[2]));
    ok.splice(0, ok.length, ...ok.filter((o) => o[2] === top));
  } // far behind: aim at the biggest open coin
  const [ang, sp] = ok.length
    ? ok[(rnd() * ok.length) | 0]
    : [L.side > 0 ? rr(-1.2, -0.3) : Math.PI - rr(-1.2, -0.3), p.shot];
  L.ang = ang;
  L.f = 1;
  S.shots++;
  S.idle = 0;
  S.balls.push(mk(S, p, L.x, L.y, Math.cos(ang) * sp, Math.sin(ang) * sp, 0));
  S.sfx(2, 0.3);
}
