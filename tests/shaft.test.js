// Shaft mode invariants: containment (no tunnelling), exits only through exit pads, spawn rule & cap,
// counter consistency, no stuck shapes, no NaN, completion time. Run: node tests/shaft.test.js [runsPerSet]
import Z from './harness.js';
const E = Z.ENG.shaft;
const N = +(process.argv[2] || 30);
const IDS = Z.CARDS.filter((c) => c.eng === 'shaft').map((c) => c.id);
let fail = 0,
  runs = 0,
  rescues = 0,
  kicks = 0,
  maxT = 0,
  slow = '';
const fails = {};
const check = (ok, key, msg) => {
  if (ok) return;
  fail++;
  fails[key] = (fails[key] || 0) + 1;
  if (fails[key] <= 3) console.log('FAIL', key, msg);
};

function segDist(g, x, y) {
  // min distance from a point to the solid outline
  let m = 1e9;
  for (let i = 0; i < g.nv; i++) {
    if (!g.solid[i]) continue;
    const j = (i + 1) % g.nv,
      ex = g.x[j] - g.x[i],
      ey = g.y[j] - g.y[i],
      l2 = ex * ex + ey * ey || 1;
    const t = Math.max(0, Math.min(1, ((x - g.x[i]) * ex + (y - g.y[i]) * ey) / l2));
    m = Math.min(m, Math.hypot(x - g.x[i] - ex * t, y - g.y[i] - ey * t));
  }
  return m;
}

function runOne(id, p, seed, tag) {
  runs++;
  const S = Z.makeSim(id, p, seed, true),
    g = S.g;
  const last = new Map(),
    hist = new Map();
  let gone = 0,
    doneAt = -1;
  const startN = Math.min(Math.max(1, Math.round(p.start) || 1), p.maxObj);
  for (let f = 0; f < 150 * 60; f++) {
    Z.advance(S, 1 / 60);
    const t = (f + 1) / 60,
      ids = new Set();
    for (const b of S.balls) {
      ids.add(b.id);
      if (!Number.isFinite(b.x + b.y + b.vx + b.vy + b.ang)) {
        check(false, tag, `NaN at t=${t}`);
        return;
      }
      // containment
      const inBox = b.x > g.L - g.A - 1 && b.x < g.R + g.A + 1 && b.y > g.top && b.y < g.ey + g.ch;
      if (!inBox || !E.inside(S, b.x, b.y)) {
        check(false, tag, `outside shaft t=${t.toFixed(2)} (${b.x.toFixed(0)},${b.y.toFixed(0)})`);
        return;
      }
      if (f % 10 === 0) {
        const d = segDist(g, b.x, b.y);
        if (d < 0.4 * b.ri) {
          check(
            false,
            tag + ' depth',
            `deep wall penetration d=${d.toFixed(1)} ri=${b.ri.toFixed(1)} ${b.shape} t=${t.toFixed(2)} at (${b.x.toFixed(0)},${b.y.toFixed(0)}) ey=${g.ey}`,
          );
        }
      }
      // fresh spawn must not overlap others
      if (!last.has(b.id))
        for (const o of S.balls)
          if (o !== b && Math.hypot(o.x - b.x, o.y - b.y) < o.ri + b.ri)
            check(false, tag + ' spawn', `spawn overlap t=${t.toFixed(2)}`);
      last.set(b.id, [b.x, b.y, b.ro]);
      // stuck detection: displacement over a 4 s window
      if (f % 60 === 0) {
        const h = hist.get(b.id) || [];
        h.push([b.x, b.y]);
        if (h.length > 5) h.shift();
        hist.set(b.id, h);
        if (h.length === 5 && !S.fin) {
          let mx = 0;
          for (const q of h) mx = Math.max(mx, Math.hypot(q[0] - h[0][0], q[1] - h[0][1]));
          if (mx < 0.25 * b.r)
            check(
              false,
              tag + ' stuck',
              `shape stuck ${b.shape} at (${b.x.toFixed(0)},${b.y.toFixed(0)}) t=${t.toFixed(1)}`,
            );
        }
      }
    }
    // removed shapes must have left through an exit
    for (const [k, v] of last)
      if (!ids.has(k)) {
        gone++;
        last.delete(k);
        hist.delete(k);
        const ex = S.ex.reduce((a, e) => (Math.abs(e.x - v[0]) < Math.abs(a.x - v[0]) ? e : a));
        check(
          v[1] > g.ey - 50 - v[2] && Math.abs(ex.x - v[0]) <= ex.hw + v[2],
          tag + ' exit',
          `vanished away from exit at (${v[0].toFixed(0)},${v[1].toFixed(0)})`,
        );
      }
    check(gone === S.out, tag + ' count', `exits ${gone} != counter ${S.out}`);
    check(S.ex.reduce((a, e) => a + e.cnt, 0) === S.out, tag + ' count', 'per-exit counts');
    check(
      S.total + S.pend === Math.min(p.maxObj, startN + S.multSum),
      tag + ' spawn',
      `spawn rule: total ${S.total}+pend ${S.pend} vs ${Math.min(p.maxObj, startN + S.multSum)}`,
    );
    check(S.balls.length === S.total - S.out, tag + ' spawn', 'population');
    check(S.total <= p.maxObj, tag + ' cap', 'cap exceeded');
    if (E.done(S, p)) {
      doneAt = t;
      break;
    }
  }
  rescues += S.rescue;
  kicks += S.kicks;
  check(S.rescue <= 3, tag + ' rescue', `safety net used ${S.rescue}x`);
  check(doneAt > 0 && doneAt < 140, tag + ' done', `not done in time (${doneAt})`);
  check(S.out === p.maxObj, tag + ' done', `out ${S.out} != maxObj ${p.maxObj}`);
  check(typeof E.count(S, p) === 'string' && E.count(S, p).includes(String(S.out)), tag, 'count string');
  if (doneAt > maxT) {
    maxT = doneAt;
    slow = tag;
  }
}

for (const id of IDS) {
  const card = Z.cardById(id);
  for (let s = 1; s <= N; s++) runOne(id, { ...card.def }, s * 7919, `${id}/def`);
  for (let k = 0; k < N; k++) {
    const p = E.randomize(card, Z.mulberry(4242 + k * 31));
    for (const d of E.params) check(p[d.k] !== undefined, id + ' rand', `randomize misses ${d.k}`);
    runOne(id, p, 100 + k, `${id}/rand`);
  }
  console.log(`${id}: done`);
}
// extreme parameter corners
const ext = [
  {
    ballR: 50,
    width: 320,
    teeth: 14,
    depth: 220,
    shape: 'star',
    exits: 3,
    obst: 'bars',
    wallMove: 'breathe',
    maxObj: 30,
  },
  {
    ballR: 8,
    width: 900,
    teeth: 2,
    depth: 20,
    shape: 'tri',
    grav: 3500,
    bounce: 1.05,
    maxObj: 150,
    spawn: 4,
    collide: true,
  },
  {
    ballR: 30,
    width: 400,
    spike: 'teeth',
    teeth: 10,
    depth: 200,
    medium: 'water',
    grav: 200,
    maxObj: 25,
    obst: 'bumpers',
  },
  {
    ballR: 12,
    spike: 'saw',
    stagger: true,
    exits: 3,
    exitMode: 'mixed',
    wallMove: 'sway',
    obst: 'bumpers',
    maxObj: 120,
    len: 500,
  },
  { ballR: 18, spike: 'round', teeth: 12, depth: 220, grav: 3500, bounce: 0.2, maxObj: 60, collide: false, start: 6 },
];
ext.forEach((o, i) => {
  for (let s = 1; s <= 5; s++) runOne('shaft', { ...Z.cardById('shaft').def, ...o }, s, `extreme#${i}`);
});
console.log(
  `runs ${runs}, rescues ${rescues}, anti-stuck kicks ${kicks}, slowest finish ${maxT.toFixed(1)}s (${slow})`,
);
console.log(fail ? `${fail} failures ${JSON.stringify(fails)}` : 'shaft OK');
process.exit(fail ? 1 : 0);
