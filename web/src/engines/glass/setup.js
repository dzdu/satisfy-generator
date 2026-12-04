/* glass: scene construction. */
import { CX, CY, TAU, clamp, rnd, rr } from '../../core/index.js';
import { CELL, GW, GH, AR, COIN, VALS, NEON, BALLS } from './helpers.js';
import { reach, covered, buildGlass } from './shatter.js';
import { coinPos, launch } from './coins.js';

export default {
  interp: true,
  CELL,
  GW,
  GH,
  AR,
  COIN,
  init(S, p) {
    S.lay = ['right', 'bottom', 'ring', 'core'].includes(p.layout) ? p.layout : 'right';
    S.ballC = BALLS.some((o) => o[0] === p.ball) ? p.ball : BALLS[0][0];
    S.neon = NEON.some((o) => o[0] === p.neon) ? p.neon : NEON[0][0];
    const n = clamp(Math.round(p.arcs), S.lay === 'ring' ? 5 : 4, 7),
      r0 = AR * 0.165,
      r1 = AR * 0.88;
    S.arcStep = (r1 - r0) / (n - 1);
    S.arcR = [];
    S.arcRot = [];
    S.arcW = [];
    S.ride = p.spin > 0;
    S.arcPh = [];
    for (let k = 0; k < n; k++) {
      S.arcR.push(r0 + k * S.arcStep);
      S.arcRot.push(0);
      S.arcW.push(p.spin * (k % 2 ? -1 : 1) * (1 - k * 0.08));
      S.arcPh.push(rnd() * TAU);
    }
    S.gaps = [{ c: -Math.PI / 2, h: Math.PI / 2 }]; // ring-local: the top half is open
    const side = S.lay === 'right' ? 1 : p.side === 'right' ? -1 : p.side === 'left' ? 1 : rnd() < 0.5 ? 1 : -1,
      la = side > 0 ? Math.PI + 0.32 : -0.32;
    S.launch = {
      side,
      x: CX + Math.cos(la) * (AR - p.ballR - 16),
      y: CY + Math.sin(la) * (AR - p.ballR - 16),
      rimA: la,
      ang: 0,
      f: 0,
    };
    S.spawn = S.launch;
    buildGlass(S);
    S.reach = reach(S, p.ballR);
    // coins on the rings; the ones that start under glass get the big values
    const vals = VALS[p.vals] || VALS.low,
      cand = [];
    for (let k = 0; k < n; k++) {
      const m = Math.max(1, Math.floor((Math.PI * S.arcR[k]) / (COIN * 2.3)));
      for (let q = 0; q < m; q++) cand.push({ k, th: ((q + 0.5) * Math.PI) / m + rr(-0.08, 0.08) });
    }
    for (let i = cand.length - 1; i > 0; i--) {
      const j = (rnd() * (i + 1)) | 0;
      [cand[i], cand[j]] = [cand[j], cand[i]];
    }
    S.coins = [];
    const want = clamp(Math.round(p.coins), 2, 24);
    const pick = (need) => {
      for (const cn of cand) {
        if (S.coins.length >= want || cn.used) continue;
        coinPos(S, cn);
        const g = covered(S, cn);
        if (need !== null && g !== need) continue;
        if (S.coins.some((o) => Math.hypot(o.x - cn.x, o.y - cn.y) < COIN * 2 + 4)) continue;
        cn.used = true;
        S.coins.push(cn);
        if (need !== null && S.coins.filter((o) => covered(S, o) === need).length >= Math.ceil(want / 2)) return;
      }
    };
    pick(true);
    pick(false);
    pick(null);
    S.coins.forEach((cn, i) => {
      cn.glass = covered(S, cn);
      const set = vals[cn.glass ? 1 : 0];
      cn.m = set[(rnd() * set.length) | 0];
      cn.bit = 2 ** i;
      cn.cool = 0;
      cn.f = 0;
      cn.n = 0;
      delete cn.used;
    });
    if (S.lay === 'core' || S.lay === 'ring') {
      // the innermost glass coin holds the biggest value
      let best = null;
      for (const cn of S.coins) if (cn.glass && (!best || cn.k < best.k)) best = cn;
      if (best) best.m = vals[1][vals[1].length - 1];
    }
    S.main = S.coins.reduce((a, c) => (!a || c.m > a.m ? c : a), null);
    S.log = [];
    S.muls = 0;
    S.fin = 0;
    S.shots = 0;
    S.idle = 0;
    launch(S, p);
    S.reach = null;
    S.gcv = undefined;
  },
};
