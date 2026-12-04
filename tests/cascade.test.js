// Invariants for the cascade mode and all its cards.
// Run: node tests/cascade.test.js
import Z from './harness.js';
const E = Z.ENG.cascade;
const CARDS = Z.CARDS.filter((c) => c.eng === 'cascade');
const RW = 480;
let fail = 0,
  checks = 0;
const check = (ok, msg) => {
  checks++;
  if (!ok) {
    fail++;
    if (fail < 40) console.log('FAIL', msg);
  }
};
const WANT = { x2: [1], x3: [2], gates: [0, 1, 2, 5] };

function runOne(id, p, seed, tag, stats) {
  let bad = null,
    prevN = 0,
    prevEv = 0;
  const lastL = new Map(),
    seen = new Set(),
    pending = [];
  let sepOk = 0,
    sepAll = 0;
  const S = Z.makeSim(id, p, seed, true);
  const n0 = S.balls.length;
  let f = 0;
  for (; f < 60 * 75 && S.doneT < 1; f++) {
    Z.advance(S, 1 / 60);
    if (bad) continue;
    const N = S.balls.length;
    if (N < prevN) bad = `count decreased ${prevN}->${N}`;
    if (N > p.maxBalls) bad = `count ${N} > cap ${p.maxBalls}`;
    prevN = N;
    for (const b of S.balls) {
      if (!Number.isFinite(b.x + b.y + b.vx + b.vy)) {
        bad = 'NaN';
        break;
      }
      const d = Math.hypot(b.x - Z.CX, b.y - Z.CY);
      if (d > RW - b.r + 1) {
        bad = `ball outside arena d=${d.toFixed(1)}`;
        break;
      }
      const pl = lastL.get(b.id);
      if (pl !== undefined && b.L < pl) {
        bad = `ball ${b.id} level went back ${pl}->${b.L}`;
        break;
      }
      lastL.set(b.id, b.L);
      // a ball never sits inside a ring it has already passed (one-way walls)
      if (!S.end && b.L > 0 && !(p.pop && b.L - 1 < S.minL)) {
        const r = S.rings[b.L - 1],
          lim = r.R + S.ht + b.r;
        if (d < lim - 1.5) {
          bad = `ball ${b.id} (L${b.L}) back inside ring ${b.L - 1}: d=${d.toFixed(1)} < ${lim.toFixed(1)}`;
          break;
        }
      }
    }
    // pass events: each ball multiplies at most once per ring, by the configured factor
    for (; prevEv < S.ev.length; prevEv++) {
      const e = S.ev[prevEv],
        k = e.id + ':' + e.ring;
      if (seen.has(k)) {
        bad = `double count ball ${e.id} ring ${e.ring}`;
        break;
      }
      seen.add(k);
      if (!WANT[p.mode].includes(e.want)) {
        bad = `bad factor want=${e.want} for mode ${p.mode}`;
        break;
      }
      if (e.add > e.want || (e.add < e.want && !S.capHit)) {
        bad = `added ${e.add} of ${e.want} without hitting cap`;
        break;
      }
      if (e.ids.length > 1) pending.push({ ids: e.ids, at: f + 6 });
    }
    const sum = S.ev.reduce((a, e) => a + e.add, 0);
    if (!bad && n0 + sum !== S.balls.length) bad = `count ${S.balls.length} != start ${n0} + added ${sum}`;
    // clones separated 6 frames (0.1 s) after the split
    while (pending.length && pending[0].at <= f) {
      const g = pending.shift(),
        bs = g.ids.map((id) => S.balls.find((b) => b.id === id));
      let ok = true;
      for (let i = 0; i < bs.length; i++)
        for (let j = i + 1; j < bs.length; j++)
          if (Math.hypot(bs[i].x - bs[j].x, bs[i].y - bs[j].y) < bs[i].r * 1.5) ok = false;
      sepAll++;
      if (ok) sepOk++;
    }
  }
  check(!bad, `${tag}: ${bad}`);
  check(S.end > 0 && S.end < 70, `${tag}: did not finish properly (end=${S.end.toFixed(1)}, balls=${S.balls.length})`);
  check(sepAll === 0 || sepOk / sepAll >= 0.97, `${tag}: clones separated only ${sepOk}/${sepAll}`);
  check(S.capHit || S.minL >= S.n, `${tag}: ended without cap or all rings passed`);
  check(S.parts.length <= 5000, `${tag}: too many particles ${S.parts.length}`);
  check(typeof E.count(S, S.p) === 'string' && E.count(S, S.p).length > 0, `${tag}: count()`);
  stats.t.push(S.end);
  stats.n.push(S.balls.length);
  stats.sep[0] += sepOk;
  stats.sep[1] += sepAll;
  return S;
}

const pct = (a, q) => {
  const s = [...a].sort((x, y) => x - y);
  return s[Math.min(s.length - 1, Math.floor(q * s.length))];
};
const T0 = Date.now();
for (const card of CARDS) {
  const st = { t: [], n: [], sep: [0, 0] };
  for (let seed = 1; seed <= 30; seed++) runOne(card.id, { ...card.def }, seed * 7919, `${card.id} seed ${seed}`, st);
  console.log(
    `${card.id.padEnd(14)} end t: med ${pct(st.t, 0.5).toFixed(1)}s p90 ${pct(st.t, 0.9).toFixed(1)}s max ${Math.max(...st.t).toFixed(1)}s | balls ${Math.min(...st.n)}..${Math.max(...st.n)} | clones separated ${st.sep[0]}/${st.sep[1]}`,
  );
}
// randomize(): 30 outputs per card, all keys valid, all runs sane
for (const card of CARDS) {
  const st = { t: [], n: [], sep: [0, 0] };
  for (let i = 0; i < 30; i++) {
    const p = E.randomize(
      card,
      Z.mulberry(5000 + i * 31 + ([...card.id].reduce((a, ch) => a * 31 + ch.charCodeAt(0), 7) % 100000)),
    );
    for (const d of E.params) {
      const v = p[d.k];
      if (d.t === 'r')
        check(typeof v === 'number' && v >= d.min && v <= d.max, `${card.id} rnd#${i}: ${d.k}=${v} out of range`);
      else if (d.t === 's')
        check(
          d.o.some((o) => String(o[0]) === String(v)),
          `${card.id} rnd#${i}: ${d.k}=${v} not an option`,
        );
      else check(typeof v === 'boolean', `${card.id} rnd#${i}: ${d.k} not boolean`);
    }
    const S = runOne(card.id, p, 100 + i, `${card.id} rnd#${i} ${JSON.stringify(p)}`, st);
    check(S.br >= 5, `${card.id} rnd#${i}: balls too small (r=${S.br.toFixed(1)})`);
  }
  console.log(
    `${(card.id + ' rnd').padEnd(14)} end t: med ${pct(st.t, 0.5).toFixed(1)}s p90 ${pct(st.t, 0.9).toFixed(1)}s max ${Math.max(...st.t).toFixed(1)}s | balls ${Math.min(...st.n)}..${Math.max(...st.n)} | clones separated ${st.sep[0]}/${st.sep[1]}`,
  );
}
// performance: step() at ~800 balls with ring physics and ball-ball collisions active
{
  const p = { ...Z.params('cascadetriple'), maxBalls: 800, rings: 7 };
  const S = Z.makeSim('cascadetriple', p, 3, true);
  while (S.balls.length < 790 && S.t < 60) Z.advance(S, 1 / 60);
  S.end = 0;
  S.capHit = false;
  p.maxBalls = S.balls.length; // keep rings + collisions running for the timing
  const t0 = process.hrtime.bigint();
  for (let f = 0; f < 600; f++) Z.advance(S, 1 / 60);
  const ms = Number(process.hrtime.bigint() - t0) / 1e6 / 600;
  console.log(`perf: ${S.balls.length} balls, ${ms.toFixed(2)} ms per frame (4 steps + particles)`);
  check(ms < 6, `perf: ${ms.toFixed(2)} ms per frame is too slow`);
}
console.log(
  fail
    ? `${fail} failures of ${checks} checks`
    : `cascade OK (${checks} checks, ${CARDS.length} cards, ${((Date.now() - T0) / 1000).toFixed(0)} s)`,
);
process.exit(fail ? 1 : 0);
