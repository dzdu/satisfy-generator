/* lasers: scene construction. */
import { ARENA, CX, CY, TAU, ball, burst, pal, rnd, rr } from '../../core/index.js';
import { hslRgb, colName, PG, PCELL, beamAngle, escal, addBeams, alive } from './helpers.js';

export default {
  init(S, p) {
    S.f = [];
    S.pops = [];
    S.rings = [];
    S.pk = [];
    S.pkT = 1;
    S.win = null;
    S.endT = -1;
    S.confT = 0;
    S.teams = p.mode === 'teams';
    S.paint = p.mode === 'paint';
    const n = S.teams ? Math.max(2, p.n - (p.n % 2)) : p.n;
    const tc = [pal(p.palette, 0), pal(p.palette, 0.67)];
    for (let i = 0; i < n; i++) {
      let x,
        y,
        tries = 0;
      do {
        const a = rnd() * TAU,
          d = rr(0, ARENA - p.fR - 30);
        x = CX + Math.cos(a) * d;
        y = CY + Math.sin(a) * d;
        tries++;
      } while (tries < 80 && S.f.some((o) => Math.hypot(o.x - x, o.y - y) < p.fR * 4));
      const team = S.teams ? i % 2 : i,
        col = S.teams ? tc[team] : pal(p.palette, n > 1 ? i / n : 0);
      const b = ball(x, y, p.fR, col, p.speed);
      Object.assign(b, {
        id: i,
        team,
        hp: 100,
        a: rnd() * TAU,
        s: rnd() < 0.5 ? -1 : 1,
        alive: true,
        hitT: 0,
        grow: 0,
        nb: 0,
        nbF: 1,
        offs: [],
        lens: [],
        touch: new Set(),
        trig: 0,
        absorbed: 0,
        kills: 0,
        lastBy: -1,
        name: colName(col),
        rgb: hslRgb(col),
        sparkT: 0,
      });
      b.nb = Math.min(p.cap, p.beams0);
      for (let k = 0; k < b.nb; k++) {
        b.offs[k] = k ? rr(-Math.PI, Math.PI) : 0;
        b.lens[k] = 0;
      }
      b.nbF = b.nb;
      S.f.push(b);
    }
    S.balls = S.f;
    if (S.paint) {
      S.grid = new Int8Array(PG * PG).fill(-1);
      S.score = new Array(n).fill(0);
      S.inCells = 0;
      S.pDirty = true;
      S.pStep = 0;
      for (let j = 0; j < PG; j++)
        for (let i = 0; i < PG; i++) {
          const dx = (i + 0.5) * PCELL - ARENA,
            dy = (j + 0.5) * PCELL - ARENA;
          if (dx * dx + dy * dy < ARENA * ARENA) S.inCells++;
          else S.grid[j * PG + i] = -2;
        }
    }
  },
  /* Beam pass: computes beam lengths and applies damage. Every beam touching an enemy deals dps*mult*h,
     so N beams on one target deal exactly N times the damage. Exposed for tests. */
  fire(S, p, h) {
    const al = alive(S),
      mult = escal(S, p),
      dmg = p.dps * mult * h;
    for (const f of al) {
      const seen = new Set();
      for (let k = 0; k < f.nb; k++) {
        const a = beamAngle(f, k, p),
          ux = Math.cos(a),
          uy = Math.sin(a),
          px = f.x - CX,
          py = f.y - CY,
          pu = px * ux + py * uy;
        let len = -pu + Math.sqrt(Math.max(0, pu * pu - (px * px + py * py - ARENA * ARENA))),
          first = null;
        const hits = [];
        for (const g of al) {
          if (g === f || (S.teams && g.team === f.team)) continue;
          const t = (g.x - f.x) * ux + (g.y - f.y) * uy;
          if (t <= 0 || t > len + g.r) continue;
          const qx = f.x + ux * t - g.x,
            qy = f.y + uy * t - g.y,
            q2 = qx * qx + qy * qy;
          if (q2 >= g.r * g.r) continue;
          const te = t - Math.sqrt(g.r * g.r - q2); // entry point
          if (p.pierce) hits.push(g);
          else if (!first || te < first.te) first = { g, te };
        }
        if (first) {
          len = Math.max(0, first.te);
          hits.push(first.g);
        }
        f.lens[k] = len;
        if (S.paint) continue;
        for (const g of hits) {
          g.hp -= dmg;
          g.hitT = 0.09;
          g.lastBy = f.id;
          seen.add(g.id);
          if (g.sparkT <= 0) {
            g.sparkT = 0.06;
            const ex = f.x + ux * len,
              ey = f.y + uy * len;
            burst(S, p.pierce ? g.x : ex, p.pierce ? g.y : ey, 2, f.c, 260, 7, 0.35);
          }
        }
      }
      // rising-edge hits (a new enemy got touched by this fighter's beams) for the "hit" trigger
      if (p.stack === 'hit')
        for (const id of seen)
          if (!f.touch.has(id)) {
            f.trig++;
            if (f.trig % p.every === 0) addBeams(S, p, f, 1);
          }
      f.touch = seen;
    }
    if (S.paint) return;
    for (const g of al) {
      if (g.hp > 0) continue;
      g.alive = false;
      g.hp = 0;
      burst(S, g.x, g.y, 80, g.c, 1000, 13, 1.6);
      burst(S, g.x, g.y, 30, '#ffffff', 700, 8, 1);
      S.rings.push({ x: g.x, y: g.y, t: 0, c: g.c });
      S.sfx(13, 0.4);
      const k = S.f[g.lastBy];
      if (k && k.alive) {
        k.kills++;
        if (p.stack === 'kill') {
          k.absorbed += g.nb;
          addBeams(S, p, k, g.nb);
        }
      }
    }
  },
};
