// Invariants for the "escape" mode (rings with gaps, ball escapes ring by ring).
// Run: node tests/escape.test.js        (add -v for per-card statistics)
import Z from './harness.js';
const E = Z.ENG.escape,
  { CX, CY, TAU, wrap, D } = Z;
const VERBOSE = process.argv.includes('-v');
let fail = 0,
  checks = 0;
const check = (ok, msg) => {
  checks++;
  if (!ok) {
    fail++;
    if (fail < 60) console.log('FAIL', msg);
  }
};
const CARDS = Z.CARDS.filter((c) => c.eng === 'escape');

/* Is (x,y) inside one of ring r's gaps, given the ring rotation `rot`? (independent re-implementation) */
function inGap(r, x, y, rot, tol = 0) {
  const a = Math.atan2(y - CY, x - CX) - rot;
  return r.gaps.some((g) => Math.abs(wrap(a - g.c)) < g.h + tol);
}

/* Run one sim and collect statistics + invariant violations. */
function runOne(id, p, seed, maxSecs) {
  const S = Z.makeSim(id, p, seed, true),
    res = { bad: [], S };
  let doneAt = -1;
  const ht = S.ht;
  for (let f = 0; f < maxSecs * 60; f++) {
    Z.advance(S, 1 / 60);
    for (const b of S.balls) {
      if (!Number.isFinite(b.x + b.y + b.vx + b.vy + b.r)) {
        res.bad.push('NaN ball');
        break;
      }
      if (b.out) continue;
      const v = Math.hypot(b.vx, b.vy);
      if (v > S.vmax + 1) res.bad.push(`speed ${v.toFixed(0)} > vmax ${S.vmax}`);
      const d = Math.hypot(b.x - CX, b.y - CY);
      // THE invariant: a ball is never outside a ring that is still intact (it may only poke into a gap)
      for (const r of S.rings)
        if (r.alive && d > r.R + ht + 0.5)
          res.bad.push(
            `ball outside intact ring #${r.i} at t=${S.t.toFixed(2)} (d=${d.toFixed(1)} R=${r.R.toFixed(1)})`,
          );
    }
    if (S.parts.length > 3000) res.bad.push('too many particles ' + S.parts.length);
    if (S.shards.length > 300) res.bad.push('too many shards ' + S.shards.length);
    if (res.bad.length) break;
    if (S.doneT > 0 && doneAt < 0) {
      doneAt = S.t;
      break;
    }
  }
  res.doneAt = doneAt;
  // every ring broken by passing was passed through its gap (checked from the logged ball position + ring rotation)
  const rings = S.rings;
  for (const e of S.log) {
    if (e.cause !== 'pass') continue;
    if (!inGap(rings[e.i], e.x, e.y, e.rot)) res.bad.push(`ring #${e.i} passed outside its gap at t=${e.t.toFixed(2)}`);
  }
  // rings break strictly from the inside out
  for (let k = 0; k < S.log.length; k++)
    if (S.log[k].i !== k) {
      res.bad.push('rings broken out of order');
      break;
    }
  const T = S.log.map((e) => e.t);
  res.n = T.length;
  res.fast = 0;
  res.triple = 0;
  res.maxIn05 = 0;
  for (let i = 1; i < T.length; i++) if (T[i] - T[i - 1] < 0.15) res.fast++;
  for (let i = 2; i < T.length; i++) if (T[i] - T[i - 2] < 0.3) res.triple++;
  for (let i = 0, j = 0; i < T.length; i++) {
    while (T[i] - T[j] > 0.5) j++;
    res.maxIn05 = Math.max(res.maxIn05, i - j + 1);
  }
  return res;
}

/* Geometry sanity right after init: rings do not overlap, the ball fits the innermost ring and every gap,
   gaps of rings that always rotate together never line up. */
function geometry(id, p, seed, tag) {
  const S = Z.makeSim(id, p, seed, true),
    R = S.rings,
    ht = S.ht;
  for (let i = 1; i < R.length; i++) check(R[i].R - R[i - 1].R > S.th + 0.5, `${tag}: rings #${i - 1}/#${i} overlap`);
  for (const b of S.balls)
    check(Math.hypot(b.x - CX, b.y - CY) + b.r < R[0].R - ht, `${tag}: ball does not start inside ring 0`);
  R.forEach((r, i) => {
    if (!r.gaps.length) {
      check(r.hp > 0, `${tag}: ring #${i} without gaps and durability`);
      return;
    }
    const br = S.brL[i];
    check(r.R * Math.sin(r.gaps[0].h) >= br + ht, `${tag}: ball does not fit gap of ring #${i}`);
    check(r.gaps.length * 2 * r.gaps[0].h <= TAU * 0.4 + 1e-9, `${tag}: ring #${i} is mostly gap`);
    // the ring that always turns together with ring i: its neighbour, or the one after it when neighbours counter-rotate
    for (const j of [i - (S.mode === 'alt' ? 2 : 1)]) {
      const q = R[j];
      if (!q || !q.gaps.length) continue;
      let sep = Math.PI;
      for (const g of r.gaps) for (const h of q.gaps) sep = Math.min(sep, Math.abs(wrap(g.c - h.c)));
      check(
        sep >= r.gaps[0].h + q.gaps[0].h + Math.max(r.beta, q.beta) - 1e-6,
        `${tag}: gaps of rings #${j}/#${i} line up (${(sep / D).toFixed(1)}°)`,
      );
    }
  });
  return S;
}

function stats(label, list) {
  const n = list.reduce((a, r) => a + r.n, 0),
    fast = list.reduce((a, r) => a + r.fast, 0);
  const tri = list.reduce((a, r) => a + r.triple, 0),
    mx = Math.max(...list.map((r) => r.maxIn05));
  const d = list
    .map((r) => r.doneAt)
    .filter((x) => x >= 0)
    .sort((a, b) => a - b);
  if (VERBOSE)
    console.log(
      `${label.padEnd(22)} breaks ${n}, fast pairs ${fast} (${((100 * fast) / Math.max(1, n)).toFixed(1)}%), triples ${tri}, max in 0.5s ${mx}, done ${d.length}/${list.length} t=${d.length ? d[0].toFixed(0) + '/' + d[d.length >> 1].toFixed(0) + '/' + d[d.length - 1].toFixed(0) : '-'}`,
    );
  return { n, fast, tri, mx, done: d.length, max: d.length ? d[d.length - 1] : Infinity, min: d.length ? d[0] : 0 };
}

/* ---- 1. every card, 30 seeds ---- */
for (const card of CARDS) {
  const p = { ...card.def },
    list = [];
  geometry(card.id, p, 1, card.id);
  for (let seed = 1; seed <= 30; seed++) {
    const r = runOne(card.id, p, seed, 120);
    check(!r.bad.length, `${card.id} seed ${seed}: ${r.bad[0]}`);
    list.push(r);
  }
  const s = stats(card.id, list),
    multi = p.split || p.balls > 1;
  check(s.done === list.length, `${card.id}: only ${s.done}/${list.length} sims finished within 120 s`);
  check(s.max <= 100, `${card.id}: slowest sim took ${s.max.toFixed(0)} s`);
  check(s.min >= 4, `${card.id}: a sim finished in ${s.min.toFixed(1)} s (too fast to watch)`);
  if (!multi) {
    // escaping must feel earned: rings fall one by one, never in a cascade
    check(
      s.fast / s.n <= (p.rotMode === 'alt' ? 0.1 : 0.04),
      `${card.id}: ${s.fast}/${s.n} rings broken < 0.15 s after the previous one`,
    );
    check(s.tri <= Math.ceil(s.n * 0.005), `${card.id}: ${s.tri} times three rings broke within 0.3 s`);
    check(s.mx <= 3, `${card.id}: ${s.mx} rings broke within 0.5 s`);
  }
}

/* ---- 2. regression: the reported bug "the ball sometimes flies straight through all rings" ----
   Old neon/escape defaults: tiny 9°/14° spiral shift (gaps overlapped into a channel), counter-rotation, 26 tight rings
   (old code also tunnelled at > ~1700 px/s through the thin rings). */
{
  const old = [
    {
      rings: 26,
      outerR: 500,
      innerR: 70,
      th: 6,
      gap: 26,
      gaps: 1,
      shift: 9,
      spin: 0.7,
      rotMode: 'alt',
      ballR: 11,
      grav: 1100,
      kick: 1000,
    },
    {
      rings: 12,
      outerR: 480,
      innerR: 90,
      th: 14,
      gap: 38,
      gaps: 1,
      shift: 14,
      spin: 1,
      rotMode: 'same',
      ballR: 20,
      grav: 900,
      kick: 950,
    },
    {
      rings: 40,
      outerR: 520,
      innerR: 60,
      th: 4,
      gap: 120,
      gaps: 4,
      shift: 0,
      spin: 4,
      rotMode: 'alt',
      ballR: 30,
      grav: 3000,
      kick: 2000,
      vmax: 3500,
    },
  ];
  old.forEach((o, k) => {
    const p = { ...Z.params('neon'), ...o },
      list = [];
    geometry('neon', p, 1, 'old#' + k);
    for (let seed = 1; seed <= 30; seed++) {
      const r = runOne('neon', p, seed, 150);
      check(!r.bad.length, `old params #${k} seed ${seed}: ${r.bad[0]}`);
      list.push(r);
    }
    const s = stats('old params #' + k, list);
    if (k === 2) return; // deliberately extreme sliders: only the hard invariants above (no tunnelling, passes only via gaps)
    check(s.mx <= 3, `old params #${k}: ${s.mx} rings broke within 0.5 s (cascade)`);
    check(s.tri <= Math.ceil(s.n * 0.01), `old params #${k}: ${s.tri} triples`);
  });
}

/* ---- 3. tunnelling: gapless rings that only break after 12 hits, ball at max speed and gravity ---- */
{
  const p = {
    ...Z.params('escapehp'),
    rings: 6,
    gaps: 0,
    hp: 12,
    hpUp: false,
    th: 1,
    ballR: 5,
    kick: 2000,
    vmax: 3500,
    grav: 3000,
  };
  for (let seed = 1; seed <= 30; seed++) {
    const r = runOne('escapehp', p, seed, 60);
    check(!r.bad.length, `tunnel seed ${seed}: ${r.bad[0]}`);
    check(
      r.S.log.every((e) => e.cause === 'hp'),
      `tunnel seed ${seed}: a gapless ring was "passed"`,
    );
    check(
      r.S.rings.every((q) => q.alive || q.hp <= 0),
      `tunnel seed ${seed}: ring broke before 12 hits`,
    );
  }
}

/* ---- 4. randomize(): 40 outputs, each is complete, sane and watchable ---- */
{
  const keys = E.params.map((d) => d.k),
    list = [],
    single = [];
  for (let i = 0; i < 40; i++) {
    const card = CARDS[i % CARDS.length],
      p = E.randomize(card, Z.mulberry(777 + i * 31));
    check(
      keys.every((k) => p[k] !== undefined),
      `randomize #${i}: missing keys ${keys.filter((k) => p[k] === undefined)}`,
    );
    for (const d of E.params)
      if (d.t === 'r')
        check(p[d.k] >= d.min && p[d.k] <= d.max, `randomize #${i}: ${d.k}=${p[d.k]} outside slider range`);
      else if (d.t === 's')
        check(
          d.o.some((o) => o[0] === p[d.k]),
          `randomize #${i}: ${d.k}=${p[d.k]} not an option`,
        );
    geometry(card.id, p, 1, 'randomize #' + i);
    for (const seed of [1, 2]) {
      const r = runOne(card.id, p, seed, 120);
      check(!r.bad.length, `randomize #${i} seed ${seed}: ${r.bad[0]}`);
      check(r.doneAt > 0 && r.doneAt <= 100, `randomize #${i} seed ${seed}: finished at ${r.doneAt.toFixed(1)} s`);
      check(
        r.doneAt < 0 || r.doneAt >= 4,
        `randomize #${i} seed ${seed}: finished in ${r.doneAt.toFixed(1)} s (instant)`,
      );
      if (!p.split && p.balls === 1) {
        check(r.maxIn05 <= 3, `randomize #${i} seed ${seed}: ${r.maxIn05} rings within 0.5 s`);
        single.push(r);
      }
      list.push(r);
    }
  }
  stats('randomize()', list);
  const s1 = stats('randomize() 1 ball', single);
  check(s1.fast / s1.n <= 0.1, `randomize single ball: ${s1.fast}/${s1.n} fast pairs`);
  check(s1.tri <= Math.ceil(s1.n * 0.01), `randomize single ball: ${s1.tri} triples`);
}

/* ---- 5. any slider combination (like the UI's generic random) keeps the invariants ---- */
{
  const rng = Z.mulberry(4242),
    list = [];
  for (let i = 0; i < 30; i++) {
    const p = {};
    for (const d of E.params) {
      if (d.t === 'r') p[d.k] = +(Math.round((d.min + rng() * (d.max - d.min)) / d.s) * d.s).toFixed(4);
      else if (d.t === 's') p[d.k] = d.o[(rng() * d.o.length) | 0][0];
      else if (d.t === 'c') p[d.k] = rng() < 0.5;
    }
    geometry('escape', p, 1, 'sliders #' + i);
    const r = runOne('escape', p, 1 + i, 60);
    check(!r.bad.length, `sliders #${i}: ${r.bad[0]}`);
    list.push(r);
  }
  stats('any sliders', list);
}

/* ---- 6. determinism ---- */
{
  const a = runOne('neon', Z.params('neon'), 99, 30).S,
    b = runOne('neon', Z.params('neon'), 99, 30).S;
  check(
    JSON.stringify(a.log) === JSON.stringify(b.log) && a.balls[0].x === b.balls[0].x,
    'same seed must give the same run',
  );
}

/* ---- 7. count() and draw() smoke (draw on a recording fake context) ---- */
{
  // the user asked for NO text on the video: draw() must never call fillText/strokeText
  let texts = 0;
  const fake = new Proxy(
    {},
    {
      get: (t, k) =>
        k in t
          ? t[k]
          : k === 'createConicGradient'
            ? () => ({ addColorStop() {} })
            : k === 'fillText' || k === 'strokeText'
              ? () => {
                  texts++;
                }
              : () => {},
      set: (t, k, v) => ((t[k] = v), true),
    },
  );
  const drawSets = CARDS.map((c) => [c.id, { ...c.def }]).concat(
    CARDS.map((c, i) => [c.id, E.randomize(c, Z.mulberry(55 + i))]),
  );
  for (const [id, p] of drawSets)
    for (const secs of [1.5, 6, 20]) {
      const S = Z.run(id, p, 3, secs);
      check(typeof E.count(S, S.p) === 'string' && E.count(S, S.p).length > 0, `${id}: count()`);
      let err = null;
      try {
        E.draw(fake, S, S.p);
      } catch (e) {
        err = e;
      }
      check(!err, `${id}: draw() threw ${err}`);
    }
  check(texts === 0, `draw() wrote text ${texts} times (no text allowed on the video)`);
  const ids = Z.CARDS.map((c) => c.id);
  check(new Set(ids).size === ids.length, 'card ids unique');
  for (const c of CARDS) check(/^[a-z]{2,20}$/.test(c.id) && c.title && c.name && c.desc, `card ${c.id} fields`);
}

console.log(fail ? `${fail} failures (${checks} checks)` : `escape OK (${checks} checks, ${CARDS.length} cards)`);
process.exit(fail ? 1 : 0);
