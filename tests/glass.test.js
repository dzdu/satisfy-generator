// Glass mode tests: chips are ball-shaped and ~chip% of a pane at the impact point, no tunnelling through intact glass,
// glass-protected multipliers fire only once a ball-sized path through the glass exists, exact multiplication with cap,
// count <= cap, finale reached, no NaN, step cost at cap.
// Run: node tests/glass.test.js [seedsPerCard=30] [randomSets=30]
const Z = require('./harness');
const E = Z.ENG.glass, C = E.CELL, GW = E.GW, GH = E.GH;
const SEEDS = +(process.argv[2] || 30), RSETS = +(process.argv[3] || 30), MAX_T = 90;
const cards = Z.CARDS.filter(c => c.eng === 'glass');
let fail = 0; const fails = {};
const check = (ok, msg) => { if (!ok) { fail++; const k = msg.replace(/seed \d+|set#\d+|[\d.]+/g, '#'); fails[k] = (fails[k] || 0) + 1; if (fails[k] <= 3) console.log('FAIL', msg); } };

check(cards.length >= 3, 'at least 3 glass cards');
for (const c of cards) {
  check(/^[a-z]{2,20}$/.test(c.id), `bad id ${c.id}`);
  for (const q of E.params) check(q.k in c.def, `${c.id}: def misses ${q.k}`);
}

/* ---- geometry helpers working on the engine's occupancy grid ---- */
const offs = cl => { const o = [], n = Math.ceil(cl / C); for (let j = -n; j <= n; j++) for (let i = -n; i <= n; i++) if (Math.hypot(i, j) * C <= cl) o.push([i, j]); return o; };
function passable(S, i, j, off) {
  for (const [a, b] of off) { const x = i + a, y = j + b; if (x < 0 || y < 0 || x >= GW || y >= GH) continue; if (S.own[y * GW + x]) return false; }
  return true;
}
/* Is there a corridor (clearance `cl` from intact glass) from outside the enclosure to its inside? */
function pathOpen(S, enc, cl) {
  const off = offs(cl), R = enc.ro + 30, i0 = Math.max(0, Math.floor((enc.cx - R) / C)), i1 = Math.min(GW - 1, Math.floor((enc.cx + R) / C));
  const j0 = Math.max(0, Math.floor((enc.cy - R) / C)), j1 = Math.min(GH - 1, Math.floor((enc.cy + R) / C)), w = i1 - i0 + 1, h = j1 - j0 + 1;
  const st = new Uint8Array(w * h), q = [];
  const dist = (i, j) => Math.hypot((i + .5) * C - enc.cx, (j + .5) * C - enc.cy);
  // a dome sits on bin walls that start at enc.top: the inside is reached by crossing y = enc.top between the walls
  const inReg = (i, j) => dist(i, j) <= R && (!enc.half || (j + .5) * C < enc.top);
  const goal = (i, j) => enc.half ? (j + 1.5) * C >= enc.top && (i + .5) * C > enc.x0 + cl && (i + .5) * C < enc.x1 - cl : dist(i, j) < enc.ri - 1;
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    if (!inReg(i, j) || dist(i, j) <= enc.ro + 1 || goal(i, j)) continue;
    if (!passable(S, i, j, off)) continue; st[(j - j0) * w + i - i0] = 1; q.push(i, j);
  }
  while (q.length) {
    const j = q.pop(), i = q.pop();
    if (goal(i, j)) return true;
    for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const x = i + a, y = j + b; if (x < i0 || x > i1 || y < j0 || y > j1) continue;
      const k = (y - j0) * w + x - i0; if (st[k] || !inReg(x, y)) continue; st[k] = 1;
      if (passable(S, x, y, off)) q.push(x, y);
    }
  }
  return false;
}
// is point (x,y) at least d away (along the arc) from the pane's straight edges?
function angFar(P, h, d) {
  if (P.full) return true; const r = Math.hypot(h.cx - P.cx, h.cy - P.cy); let a = Math.atan2(h.cy - P.cy, h.cx - P.cx);
  while (a < P.a0) a += 2 * Math.PI; return Math.min(a - P.a0, P.a1 - a) * r > d;
}
const isIn = (enc, b) => enc.half ? b.y > enc.cy + b.r && b.x > enc.x0 && b.x < enc.x1 : Math.hypot(b.x - enc.cx, b.y - enc.cy) < enc.ri;
const isOut = (enc, b) => Math.hypot(b.x - enc.cx, b.y - enc.cy) > enc.ro && (!enc.half || b.y < enc.cy);

const stats = { runs: 0, hits: 0, full: 0, fresh: 0, freshFull: 0, fracSum: 0, rhoK: [], doneT: [], jpT: [], stepMs: 0, stepN: 0, maxBalls: 0, worstFrame: 0 };
function runOne(id, p, seed, tag) {
  const S = Z.makeSim(id, p, seed, true), cap = p.maxBalls, side = new Map(), open = new Map();
  let bad = null, hi = 0, li = 0, doneAt = null, jp = null;
  for (const P of S.pcs) { // chip size bookkeeping
    const tgt = Math.max(1, Math.round(P.n0 * p.chip / 100));
    if (Math.abs(tgt / P.n0 - p.chip / 100) > .5 / P.n0 + 1e-9) bad = `pane target ${tgt}/${P.n0} not ${p.chip}%`;
  }
  const opened = (enc, b) => { if (open.get(enc)) return true; const ok = pathOpen(S, enc, (b ? b.r : p.ballR) * .6); if (ok) open.set(enc, true); return ok; };
  for (let f = 0; f < MAX_T * 60 && !bad; f++) {
    const n = S.balls.length, t0 = process.hrtime.bigint();
    Z.advance(S, 1 / 60);
    const ms = Number(process.hrtime.bigint() - t0) / 1e6;
    if (!S.fin && n > cap * .8) { stats.stepMs += ms; stats.stepN++; stats.worstFrame = Math.max(stats.worstFrame, ms); }
    const t = f / 60;
    if (S.balls.length + S.q > cap) { bad = `count ${S.balls.length + S.q} > cap ${cap}`; break; }
    stats.maxBalls = Math.max(stats.maxBalls, S.balls.length);
    for (; hi < S.hits.length; hi++) {
      const hh = S.hits[hi], P = S.pcs[hh.pc - 1];
      if (!hh.rem) continue;
      stats.hits++;
      if (hh.rem > hh.tgt) { bad = `chip removed ${hh.rem} > target ${hh.tgt}`; break; }
      if (hh.rem === hh.tgt) stats.full++;
      // a hit on fresh glass (no earlier hole nearby, pane edge not within reach) must take the full configured fraction
      const fresh = !S.hits.slice(0, hi).some(o => o.rem && o.pc === hh.pc && Math.hypot(o.cx - hh.cx, o.cy - hh.cy) < o.rho + hh.rc0 * 1.6)
        && hh.cx !== undefined && P.ro - P.ri >= hh.rc0 * 1.2 && angFar(P, hh, hh.rc0 * 1.6);
      if (fresh) { stats.fresh++; if (hh.rem === hh.tgt) stats.freshFull++; }
      stats.fracSum += hh.rem / P.n0;
      if (Math.hypot(hh.mx - hh.x, hh.my - hh.y) > hh.rc0 * 2.1 + C) { bad = `chip centroid ${Math.hypot(hh.mx - hh.x, hh.my - hh.y).toFixed(1)} far from impact (rc ${hh.rc0.toFixed(1)})`; break; }
      if (hh.rho > hh.rc0 * 1.5 + 2 * C) { bad = `chip not compact: rho ${hh.rho.toFixed(1)} rc ${hh.rc0.toFixed(1)}`; break; }
      if (hh.rem === hh.tgt) stats.rhoK.push(hh.rc0 / p.ballR);
    }
    for (; li < S.log.length; li++) {
      const l = S.log[li];
      if (l.add !== Math.min(l.m - 1, l.room)) { bad = `×${l.m} added ${l.add}, room ${l.room}`; break; }
      if (l.glass) {
        const enc = S.encs.find(e => e.g === l.g);
        if (!enc) { bad = 'glass gate without enclosure'; break; }
        if (!opened(enc)) { bad = `×${l.m} behind glass fired at t=${t.toFixed(2)} with no path through the glass`; break; }
        if (enc.g === S.main && jp == null) jp = t;
      }
    }
    if (bad) break;
    for (const b of S.balls) {
      if (!Number.isFinite(b.x + b.y + b.vx + b.vy)) { bad = 'NaN'; break; }
      const i = Math.floor(b.x / C), j = Math.floor(b.y / C);
      if (i >= 0 && j >= 0 && i < GW && j < GH && S.own[j * GW + i]) { bad = `ball centre inside intact glass at t=${t.toFixed(2)} (${b.x.toFixed(0)},${b.y.toFixed(0)})`; break; }
      let s = side.get(b); if (!s) side.set(b, s = new Array(S.encs.length).fill(0));
      S.encs.forEach((enc, k) => {
        const st = isIn(enc, b) ? 2 : isOut(enc, b) ? 1 : 0;
        if (st === 2 && s[k] === 1 && !opened(enc, b)) bad = `ball got inside glass enclosure ${k} without a path at t=${t.toFixed(2)}`;
        if (st) s[k] = st;
      });
      if (bad) break;
    }
    if (S.doneT > 0 && doneAt == null) { doneAt = t; break; }
  }
  stats.runs++;
  check(!bad, `${tag}: ${bad}`);
  if (!bad) check(doneAt != null && doneAt < MAX_T, `${tag}: not done in ${MAX_T}s (balls ${S.balls.length}, fin ${S.fin})`);
  if (doneAt != null) stats.doneT.push(doneAt); if (jp != null) stats.jpT.push(jp);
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
/* a single isolated hit: fresh pane, configured fraction, disc at the impact point */
for (const c of cards) {
  const p = { ...c.def }, S = Z.makeSim(c.id, p, 5, true), P = S.pcs[0];
  const before = P.n, x = P.cx + Math.cos((P.a0 + P.a1) / 2) * (P.ro + p.ballR), y = P.cy + Math.sin((P.a0 + P.a1) / 2) * (P.ro + p.ballR);
  const b = { x, y, r: p.ballR, vx: -(x - P.cx) / (P.ro + p.ballR) * 900, vy: -(y - P.cy) / (P.ro + p.ballR) * 900, cd: 0, tr: [], mask: 0, gen: 0 };
  S.balls = [b]; for (let i = 0; i < 40; i++) { S.eng.step(S, p, 1 / 240); if (S.hits.length) break; }
  const removed = before - P.n, frac = removed / P.n0, want = p.chip / 100 * Math.max(1, Math.round(p.hard) === 1 ? 1 : 0);
  if (Math.round(p.hard) === 1) check(Math.abs(frac - want) < 1 / P.n0 + 1e-9, `${c.id}: isolated hit removed ${(frac * 100).toFixed(2)}% not ${p.chip}%`);
  else check(removed === 0 && S.cracks.length === 1, `${c.id}: first hit on hard glass should only crack`);
}
const avg = a => a.length ? (a.reduce((s, v) => s + v, 0) / a.length) : NaN, mx = a => a.length ? Math.max(...a) : NaN;
console.log(`runs ${stats.runs}, chips ${stats.hits} (${(100 * stats.full / Math.max(1, stats.hits)).toFixed(1)}% full size), mean chip ${(100 * stats.fracSum / Math.max(1, stats.hits)).toFixed(2)}% of a pane, chip radius / ball radius ≈ ${avg(stats.rhoK).toFixed(2)}`);
console.log(`main multiplier first fired at ${avg(stats.jpT).toFixed(1)} s avg; done at ${avg(stats.doneT).toFixed(1)} s avg, ${mx(stats.doneT).toFixed(1)} s max; max balls ${stats.maxBalls}`);
console.log(`frame (4 steps + particles) near cap: ${(stats.stepMs / Math.max(1, stats.stepN)).toFixed(2)} ms avg, ${stats.worstFrame.toFixed(1)} ms worst; total ${((Date.now() - t0) / 1000).toFixed(0)} s`);
console.log(`chips on fresh glass: ${stats.fresh}, full size ${(100 * stats.freshFull / Math.max(1, stats.fresh)).toFixed(1)}%`);
check(stats.fresh > 50 && stats.freshFull / stats.fresh > .95, 'chips on fresh glass must remove the configured fraction');
const mean = stats.fracSum / Math.max(1, stats.hits);
check(mean > .025 && mean < .07, `mean chip ${(mean * 100).toFixed(2)}% should be near the configured ~5%`);
if (fail) console.log(Object.entries(fails).map(([k, v]) => `${v}× ${k}`).join('\n'));
console.log(fail ? `${fail} failures` : 'glass OK');
process.exit(fail ? 1 : 0);
