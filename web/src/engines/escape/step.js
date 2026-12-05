/* escape: simulation step. */
import { CX, CY, H, TAU, W, ball, burst, clamp, collideAll, kick, pal, rnd, rr, wrap } from '../../core/index.js';
import { t as tr } from '../../i18n/i18n.js';
import { MAX_PARTS, MAX_SHARDS } from './helpers.js';

export default {
  step(S, p, h) {
    const n = S.rings.length,
      ht = S.ht,
      add = [];
    this.spinRings(S, p, h);
    for (const r of S.rings) if (r.pulse > 0) r.pulse = Math.max(0, r.pulse - h * 5);
    const live = S.balls.filter((b) => !b.out);
    if (live.length > 1) collideAll(live, 1);
    for (const b of live) {
      const v = Math.hypot(b.vx, b.vy),
        ns = clamp(Math.ceil((v * h) / (0.4 * (ht + b.r))), 1, 16),
        hh = h / ns;
      for (let s = 0; s < ns; s++) {
        b.vy += p.grav * hh;
        b.x += b.vx * hh;
        b.y += b.vy * hh;
        if (S.lvl >= n) {
          if (b.y > H + 120 || b.y < -600 || b.x < -150 || b.x > W + 150) {
            b.out = true;
            break;
          }
          continue;
        }
        const r = S.rings[S.lvl],
          vk = Math.min(S.vmax * 0.9, S.kickMin * Math.pow(r.R / S.R0, S.kexp)),
          hit = this.hitRing(b, r, ht, vk * 0.6);
        if (hit) {
          const a = rr(-0.07, 0.07),
            cs = Math.cos(a),
            sn = Math.sin(a),
            vx = b.vx; // tiny jitter: no endless periodic orbits
          b.vx = vx * cs - b.vy * sn;
          b.vy = vx * sn + b.vy * cs;
          kick(b, vk);
          r.pulse = 1;
          S.hits++;
          S.sfx(p.pitch ? Math.min(15, Math.floor((S.broken * 12) / n)) : (n - S.lvl) % 16, 0.1);
          if (r.hp > 0 && S.t - r.lastHit > 0.07 && S.t - S.lastBreak > 0.12) {
            r.lastHit = S.t;
            r.hp--;
            if (r.hp <= 0) {
              this.breakRing(S, p, r, b, 'hp', add);
              continue;
            }
          }
        }
        if (Math.hypot(b.x - CX, b.y - CY) >= S.thr[S.lvl] && this.inGap(r, b.x, b.y))
          this.breakRing(S, p, r, b, 'pass', add);
      }
    }
    if (add.length) S.balls.push(...add);
    for (const b of S.balls) {
      const v2 = Math.hypot(b.vx, b.vy);
      if (v2 > S.vmax) {
        b.vx *= S.vmax / v2;
        b.vy *= S.vmax / v2;
      }
    }
    // shards
    if (S.shards.length) {
      for (const q of S.shards) {
        q.vy += 1500 * h;
        q.x += q.vx * h;
        q.y += q.vy * h;
        q.ang += q.w * h;
        q.l -= h;
      }
      S.shards = S.shards.filter((q) => q.l > 0 && q.y < H + 200);
    }
  },
  breakRing(S, p, r, b, cause, add) {
    const n = S.rings.length;
    r.alive = false;
    r.bt = S.t;
    S.broken++;
    S.lastBreak = S.t;
    while (S.lvl < n && !S.rings[S.lvl].alive) S.lvl++;
    S.log.push({ t: S.t, i: r.i, cause, x: b.x, y: b.y, rot: r.rot, inGap: this.inGap(r, b.x, b.y) });
    const st = p.brk;
    if (st === 'shards') this.shards(S, p, r);
    else if (st === 'flash') {
      if (S.parts.length < MAX_PARTS) burst(S, b.x, b.y, 16, '#fff', 520, Math.max(4, S.th), 0.6);
    } else if (st !== 'fade') this.crumble(S, p, r);
    if (p.ballColor === 'ring') {
      b.c = r.c;
      b.tc = r.c;
    }
    const nr = S.brL[Math.min(S.lvl, n)];
    for (const o of S.balls) o.r = nr;
    if (p.split && S.balls.length + add.length < Math.min(clamp(p.maxBalls, 1, 100), this.capacity(S))) {
      const c = ball(
        b.x,
        b.y,
        nr,
        p.ballColor === 'palette' ? pal(p.palette, rnd()) : b.c,
        Math.max(S.kickMin, Math.hypot(b.vx, b.vy)),
      );
      const dx = CX - b.x,
        dy = CY - b.y,
        dd = Math.hypot(dx, dy) || 1;
      c.x += (dx / dd) * nr;
      c.y += (dy / dd) * nr; // a bit inward
      c.tc = c.c;
      add.push(c);
    }
    const pi = p.pitch ? Math.min(15, 3 + Math.floor((S.broken * 12) / n)) : (n - r.i + 4) % 16;
    S.sfx(pi, 0.32);
  },
  /* solid arcs of a ring in world angles: [[from, to], ...] */
  arcs(r) {
    if (!r.gaps.length) return [[0, TAU]];
    const gs = r.gaps.map((g) => g.c).sort((a, b) => a - b),
      k = gs.length,
      h = r.gaps[0].h,
      out = [];
    for (let j = 0; j < k; j++) {
      const a0 = gs[j] + h,
        a1 = (j + 1 < k ? gs[j + 1] : gs[0] + TAU) - h;
      if (a1 > a0) out.push([a0 + r.rot, a1 + r.rot]);
    }
    return out;
  },
  crumble(S, p, r) {
    const room = MAX_PARTS - S.parts.length;
    if (room <= 0) return;
    const per = Math.min(Math.round((r.R * TAU) / 16), 120, room),
      sz = Math.max(3, Math.min(10, S.th * 0.9));
    for (let i = 0; i < per; i++) {
      const a = (i / per) * TAU,
        la = a - r.rot;
      if (r.gaps.some((g) => Math.abs(wrap(la - g.c)) < g.h)) continue;
      const x = CX + Math.cos(a) * r.R,
        y = CY + Math.sin(a) * r.R,
        s = rr(60, 300);
      S.parts.push({
        x: x + rr(-3, 3),
        y: y + rr(-3, 3),
        vx: Math.cos(a) * s + rr(-80, 80),
        vy: Math.sin(a) * s + rr(-260, 20),
        c: r.c,
        s: sz * rr(0.6, 1.1),
        l: rr(0.8, 1.6),
        m: 1.6,
      });
    }
  },
  shards(S, p, r) {
    const room = MAX_SHARDS - S.shards.length;
    if (room <= 0) return;
    const len = clamp(r.R * 0.35, 40, 110);
    let cnt = 0;
    for (const [a0, a1] of this.arcs(r)) {
      const m = Math.max(1, Math.round(((a1 - a0) * r.R) / len));
      for (let j = 0; j < m && cnt < room; j++, cnt++) {
        const s0 = a0 + ((a1 - a0) * j) / m,
          s1 = a0 + ((a1 - a0) * (j + 1)) / m,
          am = (s0 + s1) / 2,
          sp = rr(180, 520);
        S.shards.push({
          x: 0,
          y: 0,
          vx: Math.cos(am) * sp + rr(-90, 90),
          vy: Math.sin(am) * sp - rr(100, 380),
          ang: 0,
          w: rr(-5, 5),
          R: r.R,
          a0: s0 + 0.02,
          a1: s1 - 0.02,
          am,
          c: r.c,
          l: rr(0.9, 1.4),
        });
      }
    }
  },
  done(S) {
    if (S.lvl < S.rings.length) return false;
    return S.balls.every((b) => b.out) || S.t - S.lastBreak > 4;
  },
  count(S, p) {
    const left = S.rings.length - S.broken;
    if (p.split) return tr('Balls: {n} · rings: {r}', { n: S.balls.length, r: left });
    return tr('Rings: {r} / {n}', { r: left, n: S.rings.length });
  },
};
