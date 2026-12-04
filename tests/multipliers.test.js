// Invariants for the "multipliers" mode (spiral tube, swinging bowls, plinko).
// Run: node tests/multipliers.test.js            (add --quick for 8 seeds instead of 30)
const Z = require('./harness');
const QUICK = process.argv.includes('--quick');
const NSEED = QUICK ? 8 : 30, NRAND = QUICK ? 8 : 30;
const CARDS = ['multipliers', 'multipliersbowls', 'multipliersplinko'];
const E = Z.ENG.multipliers;
let fail = 0, runs = 0;
const check = (ok, msg) => { if (!ok) { fail++; if (fail < 60) console.log('FAIL', msg); } return ok; };
const wrap = Z.wrap, EPS = 1.5;
const JAR = { L: 120, R: 960, T: 1150, B: 1690 };

function invariants(S) {
  const p = S.p;
  for (const b of S.balls) if (!Number.isFinite(b.x + b.y + b.vx + b.vy)) return 'NaN ball';
  if (S.balls.length > S.cap) return `count ${S.balls.length} > cap ${S.cap}`;
  if (S.lay === 'spiral') {
    const sp = S.sp;
    for (let i = 0; i < S.tube.length; i++) {
      const b = S.tube[i];
      if (!(b.s >= sp.smin - EPS && b.s <= sp.L + EPS)) return `tube ball s=${b.s} out of [${sp.smin},${sp.L}]`;
      if (i && b.s - S.tube[i - 1].s < b.r + S.tube[i - 1].r - EPS) return 'tube balls overlap / passed each other';
      // its drawn position must be on the tube centreline (radius within the spiral)
      const d = Math.hypot(b.x - Z.CX, b.y - 770);
      if (d < sp.R0 - 5 || d > sp.R1 + 5) return `tube ball off track d=${d}`;
    }
    for (const b of S.balls) if (!b.tube) {
      if (b.x < JAR.L - EPS || b.x > JAR.R + EPS) return `free ball fell beside the jar ${b.x},${b.y}`;
      if (b.y > S.jt && (b.x < JAR.L + b.r - EPS || b.x > JAR.R - b.r + EPS) || b.y > JAR.B - b.r + EPS) return `free ball outside jar ${b.x},${b.y}`;
      if (b.y < 300) return `free ball flew up ${b.y}`;
    }
  } else if (S.lay === 'bowls') {
    const B = S.bowls, nb = B.length;
    for (const b of S.balls) {
      if (b.lv < 0) continue;
      const dx = b.x - Z.CX, dy = b.y - 640, d = Math.hypot(dx, dy);
      for (const k of [b.lv, b.lv - 1]) {
        if (k < 0 || k >= nb) continue;
        const bw = B[k], a = wrap(Math.atan2(dy, dx) - bw.rot);
        if (!E.isSolid(bw, a, Math.min(.35, Math.max(0, (b.lt || 0) - 6) * .04))) continue; // same widened hole the engine uses for long-stuck balls
        // a ball touching a solid part of a bowl must be on its own side: no tunneling through walls
        if (k === b.lv && d > bw.R + EPS) return `ball tunneled out of bowl ${k} (d=${d.toFixed(1)}, R=${bw.R})`;
        if (k === b.lv - 1 && d < bw.R - EPS) return `ball tunneled into bowl ${k} (d=${d.toFixed(1)}, R=${bw.R})`;
      }
      if (b.lv >= nb && b.y > JAR.T && (b.x < JAR.L + b.r - EPS || b.x > JAR.R - b.r + EPS || b.y > JAR.B - b.r + EPS)) return 'ball outside jar';
      if (b.y > JAR.B + 5 || b.x < 0 || b.x > 1080) return `ball off screen ${b.x},${b.y}`;
    }
  } else {
    const pl = S.pl;
    for (const b of S.balls) {
      if (b.wait > S.t) continue;
      if (b.x < pl.L + b.r - EPS || b.x > pl.R - b.r + EPS || b.y > pl.FL - b.r + EPS) return `ball outside board ${b.x},${b.y}`;
      if (b.y < 250) return `ball flew over the top ${b.y}`;
      if (b.bin >= 0 && b.y > pl.binT + 1) {
        const lo = pl.L + b.bin * pl.bw, hi = lo + pl.bw;
        if (b.x < lo + b.r - EPS || b.x > hi - b.r + EPS) return `ball left its bin ${b.bin}`;
      }
    }
  }
  return null;
}

function runOne(id, p, seed, tag) {
  runs++;
  const S = Z.makeSim(id, p, seed, true), start = S.balls.length;
  let bad = null, f = 0;
  while (S.doneT <= 0 && S.t < 125) {
    Z.advance(S, 1 / 60); f++;
    if (!bad && (f % 3 === 0)) bad = invariants(S);
    if (bad) break;
  }
  if (!check(!bad, `${tag}: ${bad} (t=${S.t.toFixed(2)})`)) return;
  // gates multiply by exactly their value, limited only by the cap
  let sum = 0, ok = true;
  for (const e of S.log) {
    sum += e.n;
    const exp = Math.max(0, Math.min(e.want, e.cap - e.before));
    if (e.n !== exp) { ok = false; check(false, `${tag}: gate ${e.v} spawned ${e.n}, expected ${exp} (before ${e.before}, cap ${e.cap})`); break; }
    const want = e.v[0] === '+' ? +e.v.slice(1) : +e.v.slice(1) - 1;
    if (e.want !== want) { ok = false; check(false, `${tag}: gate ${e.v} wants ${e.want}`); break; }
  }
  if (ok) check(S.balls.length === start + sum, `${tag}: balls ${S.balls.length} != start ${start} + spawned ${sum}`);
  check(S.log.length > 0, `${tag}: no gate ever fired`);
  // progress: finished by the engine's own criterion, well before the 120 s safety limit
  check(S.endT > 2 && S.t < 110, `${tag}: did not finish (t=${S.t.toFixed(1)}, balls ${S.balls.length}, endT ${S.endT.toFixed(2)})`);
  check(typeof E.count(S, S.p) === 'string', `${tag}: count() not a string`);
  return S;
}

const stats = {};
for (const id of CARDS) {
  const card = Z.cardById(id), ts = [], ns = [];
  for (let s = 1; s <= NSEED; s++) { const S = runOne(id, { ...card.def }, s * 7919, `${id} def seed ${s}`); if (S) { ts.push(S.t); ns.push(S.balls.length); } }
  const keys = E.params.map(d => d.k);
  for (let i = 0; i < NRAND; i++) {
    const p = E.randomize(card, Z.mulberry(500 + i));
    check(keys.every(k => k in p), `${id} randomize #${i}: incomplete params`);
    for (const d of E.params) {
      if (d.t === 'r') check(p[d.k] >= d.min && p[d.k] <= d.max, `${id} randomize #${i}: ${d.k}=${p[d.k]} out of range`);
      if (d.t === 's') check(d.o.some(o => String(o[0]) === String(p[d.k])), `${id} randomize #${i}: ${d.k}=${p[d.k]} not an option`);
    }
    check(p.layout === card.def.layout, `${id} randomize changed layout`);
    const S = runOne(id, p, 1000 + i, `${id} rand #${i}`); if (S) { ts.push(S.t); ns.push(S.balls.length); }
  }
  const avg = a => (a.reduce((x, y) => x + y, 0) / a.length).toFixed(1);
  stats[id] = `finish ${avg(ts)}s (max ${Math.max(...ts).toFixed(1)}), balls avg ${avg(ns)} (min ${Math.min(...ns)}, max ${Math.max(...ns)})`;
}

// Edge params: extremes of every range must still be safe.
for (const id of CARDS) {
  const card = Z.cardById(id);
  for (const [k, v] of [['ballR', 20], ['ballR', 5], ['tubeW', 24], ['tubeW', 90], ['turns', 2], ['turns', 12], ['gates', 2], ['gates', 9], ['spin', 0], ['spin', 3], ['grav', 400], ['grav', 3000], ['start', 12], ['bounce', .9], ['collide', false]]) {
    const S = Z.makeSim(id, { ...card.def, [k]: v }, 42, true); let bad = null;
    for (let f = 0; f < 60 * 40 && !bad; f++) { Z.advance(S, 1 / 60); if (f % 3 === 0) bad = invariants(S); }
    check(!bad, `${id} ${k}=${v}: ${bad}`);
  }
}

// Cost per frame at maximum balls.
for (const id of CARDS) {
  const card = Z.cardById(id), p = { ...card.def, maxBalls: 800, ballR: 6, start: 12, values: 'big' };
  const S = Z.makeSim(id, p, 3, true);
  let t0 = 0, n = 0, peak = 0;
  for (let f = 0; f < 60 * 60; f++) {
    const a = process.cpuUsage(); Z.advance(S, 1 / 60); const u = process.cpuUsage(a), ms = (u.user + u.system) / 1000; // CPU time: robust to a busy machine
    if (S.balls.length > S.cap * .9) { t0 += ms; n++; peak = Math.max(peak, ms); }
    if (n >= 600) break;
  }
  console.log(`${id}: cap ${S.cap}, balls ${S.balls.length}, step cost ${(t0 / Math.max(1, n)).toFixed(2)} ms/frame (peak ${peak.toFixed(1)}) over ${n} frames`);
  check(n > 0, `${id}: never reached 90% of the cap in the perf run`);
  check(n === 0 || t0 / n < 6, `${id}: too slow at max balls`);
}

for (const id in stats) console.log(id, stats[id]);
console.log(fail ? `${fail} failures in ${runs} runs` : `multipliers OK (${runs} runs)`);
process.exit(fail ? 1 : 0);
