// Traps mode tests: multiplication happens and is visible, no overlap of clones, no escapes/embedding, done reached.
// Run: node tests/traps.test.js [seedsPerCard=30] [randomSets=30]
import Z from './harness.js';
const E = Z.ENG.traps;
const SEEDS = +(process.argv[2] || 30),
  RSETS = +(process.argv[3] || 30);
const cards = Z.CARDS.filter((c) => c.eng === 'traps');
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

check(cards.length >= 3, 'at least 3 traps cards');
for (const c of cards) {
  check(/^[a-z]{2,20}$/.test(c.id), `bad id ${c.id}`);
  for (const q of E.params) check(q.k in c.def, `${c.id}: def misses ${q.k}`);
}

const FIRST_MUL = 8,
  MAX_T = 100;
function runOne(id, p, seed, tag) {
  let firstMul = null,
    doneAt = null,
    bad = null,
    maxN = 0;
  const overlap = new Map(),
    embed = new Map();
  let frame = 0;
  const S = Z.makeSim(id, p, seed, true);
  while (frame < MAX_T * 60) {
    Z.advance(S, 1 / 60);
    frame++;
    const t = frame / 60;
    if (firstMul == null && S.muls > 0) firstMul = t;
    maxN = Math.max(maxN, S.balls.length);
    if (S.balls.length > p.maxBalls) {
      bad = `count ${S.balls.length} > cap ${p.maxBalls}`;
      break;
    }
    for (const b of S.balls) {
      if (!Number.isFinite(b.x + b.y + b.vx + b.vy + b.r)) {
        bad = 'NaN';
        break;
      }
      if (Math.hypot(b.x - Z.CX, b.y - Z.CY) > Z.ARENA - b.r + 2) {
        bad = `escaped arena at t=${t.toFixed(2)}`;
        break;
      }
      // embedded in a trap wall / arena for > 4 frames
      const pen = E.pen(S, b);
      if (pen > Math.max(2, b.r * 0.35)) {
        const n = (embed.get(b) || 0) + 1;
        embed.set(b, n);
        if (n > 4) {
          bad = `embedded ${pen.toFixed(1)}px at t=${t.toFixed(2)} (${Math.round(b.x)},${Math.round(b.y)})`;
          break;
        }
      } else embed.delete(b);
      // a fresh clone must separate from its parent within a few frames (afterwards they may cross paths freely)
      if (b.par && !b._sep) {
        const o = b.par,
          d = Math.hypot(b.x - o.x, b.y - o.y);
        if (d >= (b.r + o.r) * 0.9 || !S.balls.includes(o)) b._sep = true;
        else {
          const n = (overlap.get(b) || 0) + 1;
          overlap.set(b, n);
          if (n > 3) {
            bad = `clone stays on top of parent for ${n} frames at t=${t.toFixed(2)}`;
            break;
          }
        }
      }
    }
    if (bad) break;
    if (S.doneT > 0) {
      doneAt = t;
      break;
    }
  }
  check(!bad, `${tag}: ${bad}`);
  check(firstMul != null && firstMul <= FIRST_MUL, `${tag}: first multiplication at ${firstMul}`);
  check(doneAt != null && doneAt < 80, `${tag}: done at ${doneAt} (max balls ${maxN}, cap ${p.maxBalls})`);
  check(maxN >= Math.min(p.maxBalls, 10), `${tag}: only ${maxN} balls`);
  check(typeof E.count(S, p) === 'string', `${tag}: count string`);
  return { firstMul, doneAt };
}

const stats = [];
const t0 = Date.now();
for (const c of cards) {
  const st = { id: c.id, first: [], done: [] };
  for (let s = 1; s <= SEEDS; s++) {
    const r = runOne(c.id, { ...c.def }, s * 7919, `${c.id} seed ${s}`);
    st.first.push(r.firstMul || 99);
    st.done.push(r.doneAt || 999);
  }
  stats.push(st);
}
for (let i = 0; i < RSETS; i++) {
  const c = cards[i % cards.length],
    p = E.randomize(c, Z.mulberry(500 + i));
  for (const q of E.params) check(q.k in p, `randomize set#${i} misses ${q.k}`);
  for (const q of E.params)
    if (q.t === 'r') check(p[q.k] >= q.min && p[q.k] <= q.max, `randomize set#${i}: ${q.k}=${p[q.k]} out of range`);
  const st = { id: `rand#${i} ${p.shape}/${p.layout}/${p.n}/${p.rule}`, first: [], done: [] };
  for (const s of [1, 2]) {
    const r = runOne(c.id, p, s * 31 + i, `randomize set#${i} seed ${s} ${JSON.stringify(p)}`);
    st.first.push(r.firstMul || 99);
    st.done.push(r.doneAt || 999);
  }
  stats.push(st);
}
const avg = (a) => (a.reduce((x, y) => x + y, 0) / a.length).toFixed(1);
for (const s of stats.slice(0, cards.length))
  if (s.first.length)
    console.log(
      `${s.id.padEnd(14)} first mul avg ${avg(s.first)}s max ${Math.max(...s.first).toFixed(1)}s | done avg ${avg(s.done)}s max ${Math.max(...s.done).toFixed(1)}s`,
    );
const rs = stats.slice(cards.length);
if (rs.length)
  console.log(
    `randomize: first mul max ${Math.max(...rs.flatMap((s) => s.first)).toFixed(1)}s | done avg ${avg(rs.flatMap((s) => s.done))}s max ${Math.max(...rs.flatMap((s) => s.done)).toFixed(1)}s`,
  );
console.log(`(${((Date.now() - t0) / 1000).toFixed(0)}s)`);
for (const [k, n] of Object.entries(fails)) if (n > 3) console.log(`  ... ${n}x ${k}`);
console.log(fail ? `${fail} failures` : 'traps OK');
process.exit(fail ? 1 : 0);
