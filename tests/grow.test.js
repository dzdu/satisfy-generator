// Grow mode tests: balls stay inside the container while growing, overlaps stay small, radii never shrink
// before the collapse, the jam + collapse happen in time, every ball leaves the screen, done is reached.
// Run: node tests/grow.test.js [seedsPerCard=30] [randomSets=30]
import Z from './harness.js';
const E = Z.ENG.grow;
const SEEDS = +(process.argv[2] || 30),
  RSETS = +(process.argv[3] || 30);
const cards = Z.CARDS.filter((c) => c.eng === 'grow');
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

check(cards.length >= 3, 'at least 3 grow cards');
for (const c of cards) {
  check(/^[a-z]{2,20}$/.test(c.id), `bad id ${c.id}`);
  for (const q of E.params) check(q.k in c.def, `${c.id}: def misses ${q.k}`);
}

const MAX_T = 90;
function runOne(id, p, seed, tag) {
  const S = Z.makeSim(id, p, seed, true),
    rPrev = new Map();
  let bad = null,
    jamAt = null,
    colAt = null,
    outAt = null,
    doneAt = null,
    maxOv = 0,
    maxPhi = 0,
    maxN = 0,
    f = 0;
  while (f < MAX_T * 60) {
    Z.advance(S, 1 / 60);
    f++;
    const t = f / 60,
      B = S.balls,
      growing = S.phase === 'grow' || S.phase === 'jam';
    maxN = Math.max(maxN, B.length);
    for (const b of B)
      if (!Number.isFinite(b.x + b.y + b.vx + b.vy + b.r) || !(b.r > 0)) {
        bad = `NaN/bad radius at t=${t.toFixed(2)}`;
        break;
      }
    if (bad) break;
    if (growing) {
      maxPhi = Math.max(maxPhi, S.phi);
      for (let i = 0; i < B.length; i++) {
        const b = B[i],
          d = E.sdf(S, b.x, b.y);
        if (d + b.r > 0.5) {
          bad = `outside container by ${(d + b.r).toFixed(2)}px at t=${t.toFixed(2)}`;
          break;
        }
        const r0 = rPrev.get(b);
        if (r0 != null && b.r < r0 - 1e-9) {
          bad = `radius shrank ${r0} -> ${b.r} at t=${t.toFixed(2)}`;
          break;
        }
        rPrev.set(b, b.r);
        for (let j = i + 1; j < B.length; j++) {
          const o = B[j],
            pen = b.r + o.r - Math.hypot(o.x - b.x, o.y - b.y);
          if (pen <= 1.5) continue; // balls are drawn 1.2px smaller, so contacts this shallow are invisible
          const q = pen / Math.min(b.r, o.r);
          if (q > maxOv) maxOv = q;
        }
      }
      if (bad) break;
    }
    if (jamAt == null && S.phase === 'jam') jamAt = t;
    if (colAt == null && S.phase === 'col') colAt = t;
    if (outAt == null && (S.phase === 'reform' || S.phase === 'end')) outAt = t;
    if (S.phase === 'reform' || S.phase === 'end') check(S.balls.length === 0, `${tag}: balls left after collapse`);
    if (S.doneT > 0) {
      doneAt = t;
      break;
    }
  }
  check(!bad, `${tag}: ${bad}`);
  check(maxOv < 0.1, `${tag}: max overlap ${(maxOv * 100).toFixed(1)}% of radius`);
  check(jamAt != null && jamAt >= 5 && jamAt <= 60, `${tag}: jam at ${jamAt}`);
  check(colAt != null && colAt >= 6 && colAt <= 62, `${tag}: collapse at ${colAt}`);
  check(maxPhi >= Math.min(p.fill, 0.7) - 0.08, `${tag}: max fill ${maxPhi.toFixed(3)} (target ${p.fill})`);
  check(
    outAt != null && colAt != null && outAt - colAt < 6.5,
    `${tag}: balls gone ${outAt && colAt ? (outAt - colAt).toFixed(1) : '?'} s after collapse`,
  );
  check(doneAt != null, `${tag}: done not reached (phase ${S.phase})`);
  check(typeof E.count(S, p) === 'string', `${tag}: count string`);
  return { jamAt, doneAt, maxOv, maxPhi, n: maxN };
}

const t0 = Date.now(),
  stats = [];
for (const c of cards) {
  const st = { id: c.id, jam: [], done: [], ov: [], phi: [] };
  for (let s = 1; s <= SEEDS; s++) {
    const r = runOne(c.id, { ...c.def }, s * 7919, `${c.id} seed ${s}`);
    st.jam.push(r.jamAt || 99);
    st.done.push(r.doneAt || 999);
    st.ov.push(r.maxOv);
    st.phi.push(r.maxPhi);
  }
  stats.push(st);
}
// randomize(): complete params, within schema, behaves
for (const c of cards)
  for (let k = 0; k < RSETS; k++) {
    const p = E.randomize(c, Z.mulberry(500 + k * 31));
    for (const q of E.params) {
      check(q.k in p, `${c.id} rand set#${k}: misses ${q.k}`);
      if (q.t === 'r')
        check(p[q.k] >= q.min && p[q.k] <= q.max, `${c.id} rand set#${k}: ${q.k}=${p[q.k]} out of range`);
      if (q.t === 's')
        check(
          q.o.some((o) => String(o[0]) === String(p[q.k])),
          `${c.id} rand set#${k}: ${q.k}=${p[q.k]} not an option`,
        );
    }
    runOne(
      c.id,
      p,
      100 + k,
      `${c.id} rand set#${k} (${p.shape}/${p.n}/${p.sizes}/${p.curve}/${p.spawn}/${p.collapse})`,
    );
  }
// extremes of the schema
for (const shape of ['circle', 'square', 'hex', 'heart'])
  for (const [n, sizes, curve, spawn] of [
    [6, 'equal', 'linear', 'all'],
    [300, 'random', 'accel', 'all'],
    [300, 'group', 'pulse', 'stream'],
    [20, 'random', 'pulse', 'stream'],
  ])
    for (const collapse of ['implode', 'shatter', 'pop', 'fall'])
      runOne(
        'grow',
        {
          ...Z.params('grow'),
          shape,
          n,
          sizes,
          curve,
          spawn,
          collapse,
          time: n > 100 ? 14 : 10,
          speed: 600,
          fill: 0.86,
        },
        3,
        `extreme ${shape}/${n}/${sizes}/${curve}/${spawn}/${collapse}`,
      );

// step() cost at the maximum (300 balls, densest phase)
{
  const p = { ...Z.params('grow'), n: 300, sizes: 'random', time: 12 },
    S = Z.makeSim('grow', p, 9, true);
  let worst = 0,
    sum = 0,
    cnt = 0;
  while (S.phase === 'grow' || S.phase === 'jam') {
    const a = process.hrtime.bigint();
    Z.advance(S, 1 / 60);
    const ms = Number(process.hrtime.bigint() - a) / 1e6;
    if (S.phi > 0.6 * p.fill) {
      sum += ms;
      cnt++;
      worst = Math.max(worst, ms);
    }
    if (S.t > 60) break;
  }
  console.log(`cost @300 balls, dense: avg ${(sum / cnt).toFixed(2)} ms/frame (4 steps), worst ${worst.toFixed(1)} ms`);
  check(sum / cnt < 6, `too slow: ${(sum / cnt).toFixed(2)} ms per frame`);
}

const f1 = (a) => (a.reduce((x, y) => x + y, 0) / a.length).toFixed(1),
  mx = (a) => Math.max(...a);
for (const s of stats)
  console.log(
    `${s.id.padEnd(10)} jam avg ${f1(s.jam)}s max ${mx(s.jam).toFixed(1)} | done avg ${f1(s.done)}s max ${mx(s.done).toFixed(1)} | max overlap ${(mx(s.ov) * 100).toFixed(1)}% | fill avg ${(s.phi.reduce((a, b) => a + b) / s.phi.length).toFixed(3)}`,
  );
console.log(`${(Date.now() - t0) / 1000}s`, fail ? `${fail} failures` : 'grow OK');
process.exit(fail ? 1 : 0);
