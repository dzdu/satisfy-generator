// Smash mode tests: the field always clears in reasonable time, wreckers stay in the arena, counter = remaining cells,
// colour-race rule respected, no NaN, smooth motion (pure ballistic flight between contacts, one reflection per
// sub-step, bounded speed change per bounce, no teleports), step() cost at the smallest cell size.
// Run: node tests/smash.test.js [seeds=30]
import Z from './harness.js';
const SEEDS = +process.argv[2] || 30,
  LIMIT = 80;
let fail = 0;
const check = (ok, msg) => {
  if (!ok) {
    fail++;
    if (fail < 40) console.log('FAIL', msg);
  }
};
const cards = Z.CARDS.filter((c) => c.eng === 'smash'),
  E = Z.ENG.smash;
check(cards.length >= 4, 'expected >= 4 smash cards');
const keys = E.params.map((q) => q.k);

const sm = { free: 0, contact: 0, jerk: 0, dsMax: 0 };
function runOne(tag, p, seed) {
  let bad = null,
    tClear = null,
    maxBalls = 0;
  const S = Z.makeSim(cards[0].id, p, seed, true);
  const total = S.total;
  check(total > 50, `${tag}: field too small (${total})`);
  const g = +p.grav || 0,
    prev = new Map();
  for (let f = 0; f < (LIMIT + 3) * 60; f++) {
    const t0 = S.t;
    for (const b of S.balls) prev.set(b, { x: b.x, y: b.y, vx: b.vx, vy: b.vy, r: b.r, refl: b.refl, on: b.on });
    Z.advance(S, 1 / 60);
    const dt = S.t - t0,
      steps = Math.round(dt * 240);
    for (const b of S.balls) {
      const o = prev.get(b);
      if (!o || !o.on || !b.on) continue; // just released / just split
      const s0 = Math.hypot(o.vx, o.vy),
        s1 = Math.hypot(b.vx, b.vy),
        mv = Math.hypot(b.x - o.x, b.y - o.y);
      if (mv > Math.max(s0, s1) * dt + 12) bad = bad || `teleport ${mv.toFixed(1)}px`;
      if (b.refl - o.refl > steps) bad = bad || 'more than one reflection per sub-step';
      if (b.hitT < t0 - 1e-9 && b.r === o.r) {
        // free flight: velocity may change by gravity only
        sm.free++;
        const j = Math.hypot(b.vx - o.vx, b.vy - (o.vy + g * dt));
        sm.jerk = Math.max(sm.jerk, j);
        if (j > 1e-6) bad = bad || `mid-air velocity jerk ${j.toFixed(3)}`;
      } else if (b.wcT < t0 - 1e-9 && b.refl - o.refl <= 1) {
        // single bounce: speed changes only a little
        sm.contact++;
        const ds = Math.abs(s1 - s0) - g * dt;
        sm.dsMax = Math.max(sm.dsMax, ds / Math.max(s0, 1));
        if (ds > 0.085 * s0 + 2) bad = bad || `speed jump at contact ${s0.toFixed(0)}->${s1.toFixed(0)}`;
      }
    }
    for (const b of S.balls) {
      if (!Number.isFinite(b.x + b.y + b.vx + b.vy + b.r)) bad = bad || 'NaN wrecker';
      const d = Math.hypot(b.x - Z.CX, b.y - Z.CY);
      if (d + b.r > Z.ARENA + 1.5) bad = bad || `wrecker outside arena d=${d.toFixed(1)} r=${b.r}`;
    }
    maxBalls = Math.max(maxBalls, S.balls.length);
    const alive = S.cells.reduce((n, q) => n + (q.alive ? 1 : 0), 0);
    if (alive !== S.left) bad = bad || `left ${S.left} != alive ${alive}`;
    const cnt = E.count(S, p);
    if (S.left > 0 && !cnt.includes(String(S.left))) bad = bad || `counter "${cnt}" != ${S.left}`;
    if (S.race && S.tl.reduce((a, b) => a + b, 0) !== S.left) bad = bad || 'team counts mismatch';
    for (const q of S.parts)
      if (!Number.isFinite(q.x + q.y)) {
        bad = bad || 'NaN particle';
        break;
      }
    if (S.left === 0 && tClear === null) tClear = S.t;
    if (bad || (tClear !== null && S.t > tClear + 1)) break;
  }
  check(!bad, `${tag} seed ${seed}: ${bad}`);
  check(tClear !== null && tClear < LIMIT, `${tag} seed ${seed}: not cleared in ${LIMIT}s (left ${S.left}/${total})`);
  check(S.viol === 0, `${tag} seed ${seed}: race rule violated ${S.viol} times`);
  check(maxBalls <= 16, `${tag} seed ${seed}: too many wreckers ${maxBalls}`);
  if (S.race) check(S.rank.length === S.tl.length, `${tag} seed ${seed}: race ranking incomplete`);
  return { t: tClear ?? 999, forced: S.forced > 0, total };
}
function stats(tag, rs) {
  const ts = rs.map((r) => r.t).sort((a, b) => a - b),
    forced = rs.filter((r) => r.forced).length;
  console.log(
    `${tag.padEnd(22)} cells~${Math.round(rs.reduce((a, r) => a + r.total, 0) / rs.length)}  clear: min ${ts[0].toFixed(1)} med ${ts[ts.length >> 1].toFixed(1)} max ${ts[ts.length - 1].toFixed(1)}s  safety-net ${forced}/${rs.length}`,
  );
  check(forced <= Math.ceil(rs.length * 0.05), `${tag}: safety net used too often (${forced})`);
}

for (const card of cards) {
  for (const k of keys) check(k in card.def, `${card.id}: def missing ${k}`);
  check(/^[a-z]{2,20}$/.test(card.id), `${card.id}: bad id`);
  const rs = [];
  for (let s = 1; s <= SEEDS; s++) rs.push(runOne(card.id, { ...card.def }, s * 7919));
  stats(card.id, rs);
}
// randomize(): complete, varied, watchable
for (const card of cards) {
  const rs = [],
    seen = new Set();
  for (let i = 0; i < SEEDS; i++) {
    const p = E.randomize(card, Z.mulberry(500 + i * 31));
    for (const k of keys) check(k in p, `${card.id} randomize: missing ${k}`);
    for (const q of E.params)
      if (q.t === 'r') check(p[q.k] >= q.min && p[q.k] <= q.max, `${card.id} randomize: ${q.k}=${p[q.k]} out of range`);
    for (const q of E.params)
      if (q.t === 's')
        check(
          q.o.some((o) => o[0] === p[q.k]),
          `${card.id} randomize: ${q.k}=${p[q.k]} invalid`,
        );
    if (card.lock && card.lock.race) check(p.race, `${card.id} randomize: race lost`);
    seen.add(p.shape + p.pattern + p.popfx);
    rs.push(runOne(card.id + ' rnd' + i, p, 1000 + i));
  }
  check(seen.size >= SEEDS / 3, `${card.id} randomize: not varied (${seen.size})`);
  stats(card.id + ' randomize', rs);
}
console.log(
  `smoothness: ${sm.free} free-flight frames, max jerk ${sm.jerk.toExponential(1)}; ${sm.contact} single-bounce frames, max |ds|/s ${sm.dsMax.toFixed(3)}`,
);
check(sm.free > 1000 && sm.contact > 1000, 'smoothness sample too small');
// Performance: cell=7 (~3500 cells), measured step() cost.
for (const extra of [
  {},
  { mode: 'through', wreckers: 6, wR: 60 },
  { race: true, wreckers: 6 },
  { chain: 0.55, pattern: 'random', bands: 3 },
  { evolve: 'split', popfx: 'pile' },
]) {
  const p = { ...cards[0].def, cell: 7, ...extra };
  Z.run('smash', p, 41, 5); // JIT warm-up
  const S = Z.makeSim('smash', p, 42, true);
  let steps = 0,
    worst = 0;
  const fr = [];
  const t0 = process.hrtime.bigint();
  for (let f = 0; f < 60 * 30 && S.left > 0; f++) {
    const a = process.hrtime.bigint();
    Z.advance(S, 1 / 60);
    const dt = Number(process.hrtime.bigint() - a) / 1e6;
    if (f > 2) {
      worst = Math.max(worst, dt);
      fr.push(dt);
    }
    steps++;
  }
  const ms = Number(process.hrtime.bigint() - t0) / 1e6 / steps;
  console.log(
    `perf cell=7 ${JSON.stringify(extra)}: cells ${S.total}, avg ${ms.toFixed(3)} ms/frame, p95 ${(fr.slice().sort((a, b) => a - b)[Math.floor(fr.length * 0.95)] || 0).toFixed(2)} ms, worst ${worst.toFixed(2)} ms`,
  );
  check(ms < 2, `perf: avg ${ms.toFixed(2)} ms per frame (4 steps) too slow`);
  fr.sort((a, b) => a - b);
  const p95 = fr[Math.floor(fr.length * 0.95)] || 0; // max alone is GC / machine-load noise
  check(p95 < 4, `perf: p95 frame ${p95.toFixed(2)} ms`);
}
console.log(fail ? `${fail} failures` : 'smash OK');
process.exit(fail ? 1 : 0);
