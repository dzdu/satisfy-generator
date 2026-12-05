/* multipliers: simulation step. */
import { CX, CY, TAU, burst, clamp, kick, pointHit, rr, wrap } from '../../core/index.js';
import { t as tr } from '../../i18n/i18n.js';
import { RIM, INK, COIN_FILL, bounceV, capSpeed, arenaIn, collideGrid } from './helpers.js';

export default {
  step(S, p, h) {
    this.swing(S, p, S.t + h);
    for (const c of S.coins) this.coinPos(S, p, c);
    const A = S.arcs,
      na = A.length,
      e = p.bounce,
      vf = Math.min(1600, 200 * S.br),
      act = S.act || (S.act = []),
      born = [];
    act.length = 0;
    for (const b of S.balls) {
      act.push(b);
      b.vy += p.grav * h;
      if (b.shot > 0) b.shot -= h;
      capSpeed(b, b.shot > 0 ? Math.max(vf, 2000) : vf);
      b.x += b.vx * h;
      b.y += b.vy * h;
      const dx = b.x - CX,
        dy = b.y - CY,
        d = Math.hypot(dx, dy) || 1e-6;
      let hv = 0;
      if (b.lv < 0) b.lv = this.region(S, d);
      if (b.lv !== b.plv) {
        b.plv = b.lv;
        b.lt = 0;
      } else b.lt += h;
      const hx = this.stuckX(b);
      for (const k of [b.lv, b.lv - 1]) {
        if (k < 0 || k >= na) continue;
        const a = A[k],
          side = k === b.lv ? -1 : 1,
          ht = S.th / 2,
          la = wrap(Math.atan2(dy, dx) - a.rot),
          ux = dx / d,
          uy = dy / d;
        if (this.isSolid(a, la, hx)) {
          const td = side < 0 ? a.R - ht - b.r : a.R + ht + b.r;
          if (side < 0 ? d > td : d < td) {
            b.x = CX + ux * td;
            b.y = CY + uy * td;
            hv = Math.max(hv, bounceV(b, side * ux, side * uy, e, -a.w * td * uy, a.w * td * ux));
          }
        } else {
          const ends = a.hw || hx ? [0, Math.PI, a.hc - a.hw - hx, a.hc + a.hw + hx] : [0, Math.PI];
          for (const ea of ends) {
            const wa = ea + a.rot;
            if (pointHit(b, CX + Math.cos(wa) * a.R, CY + Math.sin(wa) * a.R, ht, e)) hv = Math.max(hv, 150);
          }
          const d2 = Math.hypot(b.x - CX, b.y - CY);
          if (side < 0 && d2 > a.R) {
            b.lv++;
            break;
          }
          if (side > 0 && d2 < a.R) {
            b.lv--;
            break;
          }
        }
      }
      hv = Math.max(hv, arenaIn(b, e));
      // coins: bumpers that multiply on the first touch
      for (const c of S.coins) {
        const cx = b.x - c.x,
          cy = b.y - c.y,
          m = c.a ? S.cr + b.r : 0,
          dd = cx * cx + cy * cy;
        if (dd >= m * m || dd < 1e-9) continue;
        const dc = Math.sqrt(dd),
          nx = cx / dc,
          ny = cy / dc;
        b.x = c.x + nx * m;
        b.y = c.y + ny * m;
        bounceV(b, nx, ny, Math.max(e, 0.55), c.vx, c.vy);
        hv = Math.max(hv, 300);
        const bit = 2 ** c.id;
        if (!(Math.floor(b.mask / bit) % 2)) {
          b.mask += bit;
          b.gen++;
          this.recolor(S, p, b);
          born.push([b, c, this.fire(S, p, c, b), nx, ny]);
        }
      }
      if (hv > 150 && p.kick > 0) kick(b, p.kick);
      if (hv > 260) S.sfx(2 + (b.lv % 8), clamp(hv / 15000, 0.02, 0.08));
    }
    // the coin fires the ball back out as N balls (itself + N-1 new ones) in a fan centred on the hit side
    for (const [b, c, k, nx, ny] of born) {
      const N = k + 1,
        span = Math.min((TAU * (N - 1)) / N, 0.5 * (N - 1) + 0.3),
        a0 = Math.atan2(ny, nx),
        dist = S.cr + b.r + 3;
      for (let j = 0; j < N; j++) {
        const q = j ? this.mk(S, p, b.r, b.gen, b.mask) : b,
          an = a0 + (N > 1 ? (j / (N - 1) - 0.5) * span : 0) + rr(-0.04, 0.04),
          sp = p.fan * rr(0.92, 1.08);
        q.x = c.x + Math.cos(an) * dist;
        q.y = c.y + Math.sin(an) * dist;
        q.vx = c.vx + Math.cos(an) * sp;
        q.vy = c.vy + Math.sin(an) * sp;
        q.lv = this.region(S, Math.hypot(q.x - CX, q.y - CY));
        q.plv = q.lv;
        q.lt = 0;
        q.tr.length = 0;
        q.shot = 0.25;
        if (j) act.push(q);
      }
    }
    S.pend = 0;
    if (p.collide) collideGrid(act, e * 0.6);
    // re-assert rings and arena after collision pushes (the side is known from lv, so nothing can tunnel)
    for (const b of act) {
      const hx = this.stuckX(b);
      for (const k of [b.lv, b.lv - 1]) {
        if (k < 0 || k >= na) continue;
        const a = A[k],
          ht = S.th / 2,
          dx = b.x - CX,
          dy = b.y - CY,
          d = Math.hypot(dx, dy) || 1e-6;
        if (!this.isSolid(a, wrap(Math.atan2(dy, dx) - a.rot), hx)) continue;
        const td = k === b.lv ? Math.min(d, a.R - ht - b.r) : Math.max(d, a.R + ht + b.r);
        b.x = CX + (dx / d) * td;
        b.y = CY + (dy / d) * td;
      }
      arenaIn(b, e);
    }
    for (const c of S.coins) c.f = Math.max(0, c.f - h * 3);
    for (const f of S.fx) f.t += h;
    if (S.fx.length && S.fx[0].t > 0.6) S.fx = S.fx.filter((f) => f.t < 0.6);
    S.flash = Math.max(0, S.flash - h * 1.2);
    if (S.capped) S.capT += h;
    if (S.log.length !== S.nlog) {
      S.nlog = S.log.length;
      S.lastHit = S.t;
    }
    // nothing hit for a while: the ball idling longest in the outer area is shot again from the launcher (a few times per run)
    if (!S.capped && S.t < 22 && (S.redrop || 0) < 14 && S.t - Math.max(S.lastHit || 0, S.lastDrop || 0) > 1.8) {
      let best = null;
      for (const b of S.balls) if (b.lv >= na && (!best || b.lt > best.lt)) best = b;
      if (best) {
        if (S.parts.length < 1500) burst(S, best.x, best.y, 8, '#ffffff', 300, 7, 0.5);
        S.redrop = (S.redrop || 0) + 1;
        S.lastDrop = S.t;
        this.shoot(S, p, best);
      }
    }
    const idle =
      S.t - Math.max(S.lastHit || 0, S.lastDrop || 0) > clamp(4 - (S.t - 12) / 4, 1.2, 4) &&
      ((S.redrop || 0) >= 14 || S.t > 26) &&
      (S.t > 26 || !S.balls.some((b) => b.lv < na));
    S.lch.f = Math.max(0, S.lch.f - h * 2);
    if (S.capT > 3 || idle || S.t > 32) S.endT += h;
    else S.endT = 0;
  },
  done: (S) => S.endT > 2.5 || S.t > 40,
  count: (S) => tr('Balls: {n}', { n: S.balls.length }),
  /* multiplier coin: soft gold glow, gold rim, pastel face by value, dark "xN" */
  coin(c, x, y, R, v, f, dim) {
    c.globalAlpha = 0.22 + f * 0.4;
    c.fillStyle = RIM;
    c.beginPath();
    c.arc(x, y, R + 9 + f * 8, 0, TAU);
    c.fill();
    c.globalAlpha = 1;
    c.fillStyle = COIN_FILL[v] || '#eee';
    c.beginPath();
    c.arc(x, y, R, 0, TAU);
    c.fill();
    c.strokeStyle = RIM;
    c.lineWidth = Math.max(3, R * 0.11);
    c.stroke();
    c.strokeStyle = 'rgba(255,255,255,.55)';
    c.lineWidth = 2;
    c.beginPath();
    c.arc(x, y, R * 0.8, 0, TAU);
    c.stroke();
    c.fillStyle = INK;
    c.font = `800 ${Math.round(R * (v >= 10 ? 0.7 : 0.8))}px Manrope, Unbounded, system-ui, sans-serif`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText('x' + v, x, y + R * 0.04);
    if (dim) {
      c.globalAlpha = 0.35;
      c.fillStyle = '#000';
      c.beginPath();
      c.arc(x, y, R + 1, 0, TAU);
      c.fill();
      c.globalAlpha = 1;
    }
  },
};
