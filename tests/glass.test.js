// Glass mode tests: jagged chunks of ~chip% of the sheet knocked out at the impact point, no tunnelling through
// intact glass, coins sealed behind glass fire only once a ball-sized path from the spawn exists, exact
// 1 -> N multiplication (one ball shot from the side launcher at start; a xN coin replaces the ball by exactly N
// balls, capped), ball count conservation, count <= cap, finale reached, no NaN, frame cost near the cap.
// Run: node tests/glass.test.js [seedsPerCard=30] [randomSets=30]
import Z from './harness.js';
const E = Z.ENG.glass,
  C = E.CELL,
  GW = E.GW,
  GH = E.GH;
const SEEDS = +(process.argv[2] || 30),
  RSETS = +(process.argv[3] || 30),
  MAX_T = 90;
const cards = Z.CARDS.filter((c) => c.eng === 'glass');
let fail = 0;
const fails = {};
const check = (ok, msg) => {
  if (!ok) {
    fail++;
    const k = msg.replace(/seed \d+|set#\d+|[\d.]+/g, '#');
    fails[k] = (fails[k] || 0) + 1;
    if (fails[k] <= 3) console.log('FAIL', msg);
  }
};

check(cards.length >= 3, 'at least 3 glass cards');
for (const c of cards) {
  check(/^[a-z]{2,20}$/.test(c.id), `bad id ${c.id}`);
  for (const q of E.params) check(q.k in c.def, `${c.id}: def misses ${q.k}`);
}
const area = (P) => {
  let s = 0;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) s += (P[j][0] + P[i][0]) * (P[j][1] - P[i][1]);
  return Math.abs(s) / 2;
};

/* Is a cell within reach of the coin reachable from the spawn with clearance cl from intact glass (rings ignored)? */
function pathTo(S, x, y, cl) {
  const own = S.own,
    n = Math.ceil(cl / C),
    off = [];
  for (let b = -n; b <= n; b++) for (let a = -n; a <= n; a++) if (Math.hypot(a, b) * C <= cl) off.push(b * GW + a);
  const ok = (k) => {
    const i = k % GW,
      j = (k - i) / GW,
      px = (i + 0.5) * C,
      py = (j + 0.5) * C;
    if (Math.hypot(px - Z.CX, py - Z.CY) > E.AR - cl) return false;
    for (const o of off) if (own[k + o]) return false;
    return true;
  };
  const seen = new Uint8Array(GW * GH),
    s = Math.floor(S.spawn.y / C) * GW + Math.floor(S.spawn.x / C),
    q = [s];
  if (!ok(s)) return false;
  seen[s] = 1;
  while (q.length) {
    const k = q.pop(),
      i = k % GW,
      j = (k - i) / GW;
    if (Math.hypot((i + 0.5) * C - x, (j + 0.5) * C - y) < E.COIN) return true;
    for (const d of [1, -1, GW, -GW]) {
      const m = k + d;
      if (!seen[m] && ok(m)) {
        seen[m] = 1;
        q.push(m);
      }
    }
  }
  return false;
}

const stats = {
  runs: 0,
  chunks: 0,
  cracks: 0,
  fill: 0,
  doneT: [],
  glassT: [],
  ms: 0,
  msN: 0,
  worst: 0,
  maxBalls: 0,
  exact: 0,
  shots: [],
};
function runOne(id, p, seed, tag) {
  const S = Z.makeSim(id, p, seed, true),
    cap = p.maxBalls;
  let bad = null,
    hi = 0,
    li = 0,
    doneAt = null,
    gT = null,
    spawned = 0;
  const open = new Set();
  check(
    S.coins.some((c) => c.glass),
    `${tag}: no coin behind glass`,
  );
  check(
    S.coins.some((c) => !c.glass),
    `${tag}: no open coin`,
  );
  if (S.balls.length !== 1 || S.shots !== 1)
    bad = `start: ${S.balls.length} balls, ${S.shots} shots (want exactly one shot ball)`;
  else {
    const b = S.balls[0],
      L = S.launch,
      d = Math.hypot(L.x - Z.CX, L.y - Z.CY);
    if (Math.abs(L.x - Z.CX) < E.AR * 0.6 || d < E.AR * 0.8) bad = 'launcher is not on the side of the rim';
    if (Math.hypot(b.vx, b.vy) < 300 || Math.sign(b.vx) !== -Math.sign(L.x - Z.CX))
      bad = 'first ball is not shot inward from the side';
  }
  for (const c of S.coins)
    if (c.glass && pathTo(S, c.x, c.y, p.ballR * 0.6)) bad = 'a coin marked as behind glass is reachable at start';
  for (let f = 0; f < MAX_T * 60 && !bad; f++) {
    const n = S.balls.length,
      t0 = process.hrtime.bigint();
    Z.advance(S, 1 / 60);
    const ms = Number(process.hrtime.bigint() - t0) / 1e6,
      t = f / 60;
    if (!S.fin && n > cap * 0.8) {
      stats.ms += ms;
      stats.msN++;
      stats.worst = Math.max(stats.worst, ms);
    }
    if (S.balls.length > cap) {
      bad = `count ${S.balls.length} > cap ${cap}`;
      break;
    }
    stats.maxBalls = Math.max(stats.maxBalls, S.balls.length);
    for (; hi < S.hits.length; hi++) {
      const h = S.hits[hi];
      if (!h.poly) {
        stats.cracks++;
        continue;
      }
      stats.chunks++;
      stats.fill += h.rem / h.tgt;
      const A = area(h.poly) / (C * C);
      if (Math.abs(A / ((S.g0 * p.chip) / 100) - 1) > 0.01) {
        bad = `chunk area ${A.toFixed(0)} cells, want ${p.chip}% of ${S.g0}`;
        break;
      }
      if (h.rem > h.tgt * 1.12 + 8) {
        bad = `chunk removed ${h.rem} cells > target ${h.tgt.toFixed(0)}`;
        break;
      }
      if (Math.hypot(h.cx - h.x, h.cy - h.y) > h.r0 * 0.6 + 1) {
        bad = 'chunk not centred at the impact';
        break;
      }
      const rs = h.poly.map((q) => Math.hypot(q[0] - h.cx, q[1] - h.cy));
      if (Math.max(...rs) > h.r0 * 2.3) {
        bad = `chunk too spread: ${(Math.max(...rs) / h.r0).toFixed(2)} r0`;
        break;
      }
      if (h.poly.length < 9 || Math.min(...rs) / Math.max(...rs) > 0.7) {
        bad = 'chunk outline not jagged';
        break;
      }
      if (h.rem && Math.hypot(h.mx - h.x, h.my - h.y) > h.r0 * 2) {
        bad = 'removed glass far from the impact';
        break;
      }
    }
    for (; li < S.log.length; li++) {
      const l = S.log[li];
      if (l.out !== Math.min(l.m, l.room + 1) || l.kids.length !== l.out) {
        bad = `x${l.m} fired ${l.kids.length} balls, room ${l.room}`;
        break;
      }
      if (l.kids.some((k) => !k.dead && !(k.mask & l.cn.bit))) {
        bad = 'a fired ball may re-trigger its own coin or ignores other coins';
        break;
      }
      if (l.m <= l.room + 1) stats.exact++;
      spawned += l.out - 1;
      if (l.glass && !open.has(l.cn)) {
        if (!pathTo(S, l.cn.x, l.cn.y, p.ballR * 0.6)) {
          bad = `x${l.m} behind glass fired at t=${t.toFixed(2)} with no path through the glass`;
          break;
        }
        open.add(l.cn);
        if (gT == null) gT = t;
      }
    }
    if (bad) break;
    if (!S.fin && S.balls.length !== S.shots + spawned) {
      bad = `balls ${S.balls.length} != shots ${S.shots} + spawned ${spawned}`;
      break;
    }
    for (const b of S.balls) {
      if (!Number.isFinite(b.x + b.y + b.vx + b.vy)) {
        bad = 'NaN';
        break;
      }
      const i = Math.floor(b.x / C),
        j = Math.floor(b.y / C);
      if (S.own[j * GW + i]) {
        bad = `ball centre inside intact glass at t=${t.toFixed(2)}`;
        break;
      }
      if (Math.hypot(b.x - Z.CX, b.y - Z.CY) > E.AR + 2) {
        bad = `ball left the arena at t=${t.toFixed(2)}`;
        break;
      }
    }
    if (S.doneT > 0) {
      doneAt = t;
      break;
    }
  }
  stats.runs++;
  check(!bad, `${tag}: ${bad}`);
  if (!bad) check(doneAt != null, `${tag}: not done in ${MAX_T}s`);
  stats.shots.push(S.shots);
  if (doneAt != null) stats.doneT.push(doneAt);
  if (gT != null) stats.glassT.push(gT);
  check(typeof E.count(S, p) === 'string', `${tag}: count() must be a string`);
}

const t0 = Date.now();
for (const c of cards) {
  for (let s = 1; s <= SEEDS; s++) runOne(c.id, { ...c.def }, s, `${c.id} seed ${s}`);
  for (let k = 0; k < RSETS; k++) {
    const p = E.randomize(c, Z.mulberry(777 + k * 31));
    for (const q of E.params) check(q.k in p, `${c.id} randomize misses ${q.k}`);
    runOne(c.id, p, 100 + k, `${c.id} set#${k}`);
  }
  console.log(`${c.id}: done`);
}
/* an isolated hit on fresh glass knocks out (nearly) the full chunk right at the impact */
for (const c of cards) {
  const p = { ...c.def, hard: 1 },
    S = Z.makeSim(c.id, p, 3, true);
  let k = -1;
  for (let q = 0; q < S.own.length; q++)
    if (S.own[q] && S.own[q - GW * 40] === 0 && S.own.slice(q, q + 40).every((v) => v)) {
      k = q;
      break;
    }
  if (k < 0) {
    check(false, `${c.id}: no flat glass top found`);
    continue;
  }
  const x = ((k % GW) + 20) * C,
    y = Math.floor(k / GW) * C - p.ballR - 1;
  S.balls = [{ x, y, px: x, py: y, vx: 0, vy: 900, r: p.ballR, c: '#f00', mask: 0, cd: 0, tr: [] }];
  S.idle = -1e9;
  const before = S.gn;
  for (let i = 0; i < 40 && !S.hits.length; i++) S.eng.step(S, p, 1 / 240);
  const h = S.hits[0],
    frac = (before - S.gn) / S.g0;
  check(
    h && h.poly && Math.hypot(h.x - x, h.y - (y + p.ballR)) < p.ballR + 6,
    `${c.id}: isolated hit not at the impact`,
  );
  check(
    frac > (p.chip / 100) * 0.5 && frac <= (p.chip / 100) * 1.12 + 8 / S.g0,
    `${c.id}: isolated hit removed ${(frac * 100).toFixed(2)}% (chip ${p.chip}%)`,
  );
}
const avg = (a) => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : NaN);
console.log(
  `runs ${stats.runs}; chunks ${stats.chunks} (mean ${((100 * stats.fill) / Math.max(1, stats.chunks)).toFixed(0)}% of the chunk was still glass), crack-only hits ${stats.cracks}`,
);
console.log(
  `first coin behind glass fired at ${avg(stats.glassT).toFixed(1)} s avg; done at ${avg(stats.doneT).toFixed(1)} s avg, ${Math.max(...stats.doneT).toFixed(1)} s max; max balls ${stats.maxBalls}`,
);
console.log(
  `${stats.exact} multiplications replaced 1 ball by exactly N; shots per run: avg ${avg(stats.shots).toFixed(1)}, max ${Math.max(...stats.shots)}`,
);
console.log(
  `frame (4 steps + particles) near cap: ${(stats.ms / Math.max(1, stats.msN)).toFixed(2)} ms avg, ${stats.worst.toFixed(1)} ms worst; total ${((Date.now() - t0) / 1000).toFixed(0)} s`,
);
if (fail)
  console.log(
    Object.entries(fails)
      .map(([k, v]) => `${v}× ${k}`)
      .join('\n'),
  );
console.log(fail ? `${fail} failures` : 'glass OK');
process.exit(fail ? 1 : 0);
