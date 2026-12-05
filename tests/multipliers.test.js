// Invariants for the "multipliers" mode: one ball shot from the side; a xN coin replaces the ball that hits it by N balls.
// Run: node tests/multipliers.test.js            (add --quick for 8 seeds instead of 30)
import Z from './harness.js';
const QUICK = process.argv.includes('--quick');
const NSEED = QUICK ? 8 : 30,
  NRAND = QUICK ? 8 : 30;
const E = Z.ENG.multipliers;
const CARDS = Z.CARDS.filter((c) => c.eng === 'multipliers').map((c) => c.id);
let fail = 0,
  runs = 0,
  hardStop = 0;
const check = (ok, msg) => {
  if (!ok) {
    fail++;
    if (fail < 60) console.log('FAIL', msg);
  }
  return ok;
};
const EPS = 1.5,
  AR = 505 - 4;

function invariants(S) {
  if (S.balls.length > S.cap) return `count ${S.balls.length} > cap ${S.cap}`;
  const A = S.arcs,
    na = A.length;
  for (const b of S.balls) {
    if (!Number.isFinite(b.x + b.y + b.vx + b.vy)) return 'NaN ball';
    if (b.wait > S.t) continue;
    const dx = b.x - Z.CX,
      dy = b.y - Z.CY,
      d = Math.hypot(dx, dy);
    if (d > AR - b.r + EPS) return `ball outside the arena (d=${d.toFixed(1)})`;
    if (b.lv < 0) continue;
    if (b.lv > na) return 'bad corridor index';
    // a ball over a solid part of a ring must be on its own side of it: no tunneling through rings
    for (const k of [b.lv, b.lv - 1]) {
      if (k < 0 || k >= na) continue;
      const a = A[k];
      if (!E.isSolid(a, Z.wrap(Math.atan2(dy, dx) - a.rot), E.stuckX(b))) continue;
      if (k === b.lv && d > a.R + EPS)
        return `ball tunneled out through ring ${k} (d=${d.toFixed(1)}, R=${a.R.toFixed(1)})`;
      if (k === b.lv - 1 && d < a.R - EPS)
        return `ball tunneled in through ring ${k} (d=${d.toFixed(1)}, R=${a.R.toFixed(1)})`;
    }
  }
  return null;
}

function runOne(id, p, seed, tag) {
  runs++;
  const S = Z.makeSim(id, p, seed, true),
    start = S.balls.length;
  check(start === 1, `${tag}: run must start with exactly one ball (got ${start})`);
  let bad = null,
    f = 0;
  let seen = 0;
  while (S.doneT <= 0 && S.t < 125) {
    const nb = S.balls.length;
    Z.advance(S, 1 / 60);
    f++;
    // balls are only ever created by coin hits: growth this frame == sum of new balls logged this frame
    let add = 0;
    for (let i = seen; i < S.log.length; i++) add += S.log[i].n;
    seen = S.log.length;
    if (!bad && S.balls.length - nb !== add) bad = `ball count grew by ${S.balls.length - nb}, coins logged ${add}`;
    if (f % 2 === 0) bad = invariants(S);
    if (bad) break;
  }
  if (!check(!bad, `${tag}: ${bad} (t=${S.t.toFixed(2)})`)) return;
  // a xN coin turns the ball into exactly N balls (N-1 new), limited only by the cap
  let sum = 0,
    ok = true;
  for (const e of S.log) {
    sum += e.n;
    const exp = Math.max(0, Math.min(e.v - 1, e.cap - e.before));
    if (e.want !== e.v - 1 || e.n !== exp) {
      ok = false;
      check(false, `${tag}: coin x${e.v} spawned ${e.n}, expected ${exp} (before ${e.before}, cap ${e.cap})`);
      break;
    }
  }
  if (ok) check(S.balls.length === start + sum, `${tag}: balls ${S.balls.length} != start ${start} + spawned ${sum}`);
  check(S.log.length > 0, `${tag}: no coin was ever hit`);
  check(S.coins.length >= 1, `${tag}: no coins placed`);
  // each ball is multiplied by each coin at most once
  check(S.log.length <= S.balls.length * S.coins.length, `${tag}: more coin hits than balls x coins`);
  check(S.doneT > 0 && S.t <= 40.1, `${tag}: did not finish (t=${S.t.toFixed(1)}, balls ${S.balls.length})`);
  if (!(S.endT > 2.5)) hardStop++; // finished only by the 40 s safety limit (allowed rarely)
  check(typeof E.count(S, S.p) === 'string', `${tag}: count() not a string`);
  return S;
}

const stats = {};
for (const id of CARDS) {
  const card = Z.cardById(id),
    ts = [],
    ns = [];
  for (let s = 1; s <= NSEED; s++) {
    const S = runOne(id, { ...card.def }, s * 7919, `${id} def seed ${s}`);
    if (S) {
      ts.push(S.t);
      ns.push(S.balls.length);
    }
  }
  const keys = E.params.map((d) => d.k);
  for (let i = 0; i < NRAND; i++) {
    const p = E.randomize(card, Z.mulberry(500 + i));
    check(
      keys.every((k) => k in p),
      `${id} randomize #${i}: incomplete params`,
    );
    for (const d of E.params) {
      if (d.t === 'r')
        check(p[d.k] >= d.min && p[d.k] <= d.max, `${id} randomize #${i}: ${d.k}=${p[d.k]} out of range`);
      if (d.t === 's')
        check(
          d.o.some((o) => String(o[0]) === String(p[d.k])),
          `${id} randomize #${i}: ${d.k}=${p[d.k]} not an option`,
        );
    }
    const S = runOne(id, p, 1000 + i, `${id} rand #${i}`);
    if (S) {
      ts.push(S.t);
      ns.push(S.balls.length);
    }
  }
  const avg = (a) => (a.reduce((x, y) => x + y, 0) / a.length).toFixed(1);
  stats[id] =
    `finish ${avg(ts)}s (max ${Math.max(...ts).toFixed(1)}), balls avg ${avg(ns)} (min ${Math.min(...ns)}, max ${Math.max(...ns)})`;
}

// Extreme values of every range must still be safe (no NaN, no tunneling, cap respected).
for (const id of CARDS) {
  const card = Z.cardById(id);
  for (const [k, v] of [
    ['ballR', 20],
    ['ballR', 6],
    ['arcs', 2],
    ['arcs', 8],
    ['coins', 14],
    ['coinR', 56],
    ['coinR', 24],
    ['spin', 0],
    ['spin', 2],
    ['hole', 60],
    ['grav', 300],
    ['grav', 2500],
    ['shot', 2000],
    ['shot', 600],
    ['fan', 1400],
    ['side', 'right'],
    ['bounce', 0.9],
    ['collide', false],
    ['vMin', 10],
    ['spinMode', 'swing'],
    ['coinMove', 'slide'],
  ]) {
    const S = Z.makeSim(id, { ...card.def, [k]: v }, 42, true);
    let bad = null;
    for (let f = 0; f < 60 * 30 && !bad; f++) {
      Z.advance(S, 1 / 60);
      if (f % 2 === 0) bad = invariants(S);
    }
    check(!bad, `${id} ${k}=${v}: ${bad}`);
  }
}

// CPU cost per 1/60 s frame near the maximum number of balls.
for (const id of CARDS) {
  const card = Z.cardById(id),
    p = { ...card.def, maxBalls: 800, ballR: 6, coins: 10, vMin: 5, vMax: 10 };
  const S = Z.makeSim(id, p, 3, true);
  let t0 = 0,
    n = 0,
    peak = 0;
  for (let f = 0; f < 60 * 60 && n < 600; f++) {
    const a = process.cpuUsage();
    Z.advance(S, 1 / 60);
    const u = process.cpuUsage(a),
      ms = (u.user + u.system) / 1000;
    if (S.balls.length > Math.min(S.cap * 0.9, 400)) {
      t0 += ms;
      n++;
      peak = Math.max(peak, ms);
    }
  }
  console.log(
    `${id}: cap ${S.cap}, balls ${S.balls.length}, step cost ${(t0 / Math.max(1, n)).toFixed(2)} ms/frame (peak ${peak.toFixed(1)}) over ${n} frames`,
  );
  check(n > 0, `${id}: never reached 400 balls in the perf run`);
  check(n === 0 || t0 / n < 6, `${id}: too slow at max balls`);
}

for (const id in stats) console.log(id, stats[id]);
console.log(`runs stopped by the 40 s safety limit: ${hardStop}/${runs}`);
check(hardStop <= runs * 0.1, 'too many runs needed the 40 s safety limit');
console.log(fail ? `${fail} failures in ${runs} runs` : `multipliers OK (${runs} runs)`);
process.exit(fail ? 1 : 0);
