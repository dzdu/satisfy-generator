// Laser battle tests: beam stacking, additive damage, fight length, arena bounds, randomize().
// Run: node tests/lasers.test.js
import Z from './harness.js';
const E = Z.ENG.lasers,
  { CX, CY, ARENA } = Z;
let fail = 0,
  checks = 0;
const check = (ok, msg) => {
  checks++;
  if (!ok) {
    fail++;
    if (fail < 40) console.log('FAIL', msg);
  }
};
const IDS = Z.CARDS.filter((c) => c.eng === 'lasers').map((c) => c.id);
const SEEDS = 30;

// Expected beam count from the trigger counters (kill: base + absorbed beams).
function expectNb(f, p) {
  const b0 = Math.min(p.cap, p.beams0);
  switch (p.stack) {
    case 'wall':
    case 'hit':
      return Math.min(p.cap, b0 + Math.floor(f.trig / p.every));
    case 'pickup':
    case 'time':
      return Math.min(p.cap, b0 + f.trig);
    case 'kill':
      return Math.min(p.cap, b0 + f.absorbed);
    default:
      return b0;
  }
}

/* Runs one fight to the end and checks per-frame invariants. Returns { endT, grew }. */
function fight(id, p, seed, label) {
  const S = Z.makeSim(id, p, seed, true),
    b0 = Math.min(p.cap, p.beams0);
  let bad = null,
    grew = false;
  const prevNb = S.f.map((f) => f.nb);
  for (let fr = 0; fr < 100 * 60 && !(S.endT >= 0 && S.t - S.endT > 1); fr++) {
    Z.advance(S, 1 / 60);
    for (const f of S.f) {
      if (!Number.isFinite(f.x + f.y + f.vx + f.vy + f.hp + f.a)) bad = bad || 'NaN';
      if (f.lens.some((l) => !Number.isFinite(l))) bad = bad || 'NaN beam length';
      if (f.alive && Math.hypot(f.x - CX, f.y - CY) + f.r > ARENA + 1) bad = bad || `fighter ${f.id} left the arena`;
      if (f.nb > p.cap) bad = bad || `beams ${f.nb} > cap ${p.cap}`;
      if (f.nb < prevNb[f.id]) bad = bad || 'beam count decreased';
      if (f.nb !== expectNb(f, p))
        bad = bad || `beam count ${f.nb} != expected ${expectNb(f, p)} (${p.stack}, trig ${f.trig})`;
      if (f.nb > b0) grew = true;
      prevNb[f.id] = f.nb;
    }
    if (bad) break;
  }
  check(!bad, `${label} seed ${seed}: ${bad}`);
  check(S.endT >= 0, `${label} seed ${seed}: fight did not end`);
  if (S.win && !S.paint) {
    const al = S.f.filter((f) => f.alive),
      sides = new Set(al.map((f) => (S.teams ? f.team : f.id)));
    check(sides.size === 1 && al.includes(S.win), `${label} seed ${seed}: winner must be the only surviving side`);
  }
  if (S.paint && S.win) {
    check(
      S.score.every((v) => v <= S.score[S.win.id]),
      `${label} seed ${seed}: paint winner must have the largest area`,
    );
    const sum = S.score.reduce((a, b) => a + b, 0);
    check(sum <= S.inCells, `${label}: painted cells exceed arena`);
    const cnt = new Array(S.f.length).fill(0);
    for (const o of S.grid) if (o >= 0) cnt[o]++;
    check(
      cnt.every((v, i) => v === S.score[i]),
      `${label}: paint score out of sync with grid`,
    );
  }
  check(typeof E.count(S, S.p) === 'string' && E.count(S, S.p).length > 0, `${label}: count`);
  return { endT: S.endT, grew };
}

/* 1. Defaults: every card, 30 seeds — fights last 15–90 s, beams grow, invariants hold. */
for (const id of IDS) {
  const p = Z.params(id);
  let grewN = 0;
  const ts = [];
  for (let s = 1; s <= SEEDS; s++) {
    const r = fight(id, p, s, id);
    ts.push(r.endT);
    if (r.grew) grewN++;
  }
  for (const t of ts) check(t >= 15 && t <= 90, `${id}: default fight length ${t.toFixed(1)} s outside 15–90`);
  check(grewN >= SEEDS * 0.8, `${id}: beams grew in only ${grewN}/${SEEDS} fights`);
  ts.sort((a, b) => a - b);
  console.log(
    `${id}: ${ts[0].toFixed(1)}–${ts[ts.length - 1].toFixed(1)} s (median ${ts[SEEDS >> 1].toFixed(1)}), grew ${grewN}/${SEEDS}`,
  );
}

/* 2. randomize(): 30 outputs per card — complete params, in range, fights end in reasonable time. */
for (const id of IDS) {
  const card = Z.cardById(id);
  const ts = [];
  for (let i = 0; i < 30; i++) {
    const p = E.randomize(card, Z.mulberry(900 + i * 31));
    for (const d of E.params) {
      check(d.k in p, `${id} rnd#${i}: missing ${d.k}`);
      if (d.t === 'r') check(p[d.k] >= d.min && p[d.k] <= d.max, `${id} rnd#${i}: ${d.k}=${p[d.k]} out of range`);
      if (d.t === 's')
        check(
          d.o.some((o) => o[0] === p[d.k]),
          `${id} rnd#${i}: ${d.k}=${p[d.k]} invalid option`,
        );
      if (d.t === 'c') check(typeof p[d.k] === 'boolean', `${id} rnd#${i}: ${d.k} not boolean`);
    }
    check(p.mode === card.def.mode, `${id} rnd#${i}: randomize changed the card's mode`);
    ts.push(fight(id, p, 50 + i, `${id} rnd#${i}`).endT);
  }
  for (const t of ts) check(t >= 8 && t <= 90, `${id}: randomized fight length ${t.toFixed(1)} s outside 8–90`);
}

/* 3. Damage stacking: N beams on one target deal exactly N × per-beam damage. */
function scenario(params, place) {
  const p = { ...Z.params('lasers'), beamSpin: 0, esc: 0, stack: 'none', layout: 'random', ...params };
  const S = Z.makeSim('lasers', p, 7, true);
  place(S, p);
  for (const f of S.f) {
    f.vx = 0;
    f.vy = 0;
    f.nbF = f.nb;
  }
  return { S, p };
}
const setBeams = (f, n, ang) => {
  f.nb = n;
  f.nbF = n;
  f.a = ang;
  f.offs = new Array(n).fill(0);
  f.lens = new Array(n).fill(0);
};
const h = 1 / 240;
for (const N of [1, 2, 5, 13, 24]) {
  const { S, p } = scenario({ n: 2, dps: 10, cap: 24 }, (S) => {
    const [a, b] = S.f;
    a.x = CX - 200;
    a.y = CY;
    b.x = CX + 100;
    b.y = CY;
    setBeams(a, N, 0);
    setBeams(b, 1, Math.PI / 2);
  });
  const hp0 = S.f[1].hp;
  E.fire(S, p, h);
  check(Math.abs(hp0 - S.f[1].hp - N * p.dps * h) < 1e-9, `N=${N}: damage ${hp0 - S.f[1].hp} != ${N * p.dps * h}`);
  check(S.f[0].hp === 100, `N=${N}: shooter must not be hit by a beam pointing away`);
}
// Two shooters on one target: damages add up.
{
  const { S, p } = scenario({ n: 3, dps: 9 }, (S) => {
    const [a, b, t] = S.f;
    t.x = CX;
    t.y = CY;
    a.x = CX - 250;
    a.y = CY;
    b.x = CX;
    b.y = CY - 250;
    setBeams(a, 3, 0);
    setBeams(b, 4, Math.PI / 2);
    setBeams(t, 1, Math.PI * 0.75);
  });
  const hp0 = S.f[2].hp;
  E.fire(S, p, h);
  check(
    Math.abs(hp0 - S.f[2].hp - 7 * p.dps * h) < 1e-9,
    `two shooters: damage ${hp0 - S.f[2].hp} != ${7 * p.dps * h}`,
  );
}
// Blocking vs piercing: a target behind another target is hit only with pierce on.
for (const pierce of [false, true]) {
  const { S, p } = scenario({ n: 3, dps: 10, pierce }, (S) => {
    const [a, b, c] = S.f;
    a.x = CX - 300;
    a.y = CY;
    b.x = CX;
    b.y = CY;
    c.x = CX + 200;
    c.y = CY;
    setBeams(a, 4, 0);
    setBeams(b, 1, Math.PI / 2);
    setBeams(c, 1, Math.PI / 2);
  });
  E.fire(S, p, h);
  const d = 4 * p.dps * h;
  check(Math.abs(100 - S.f[1].hp - d) < 1e-9, `pierce=${pierce}: front target damage`);
  check(Math.abs(100 - S.f[2].hp - (pierce ? d : 0)) < 1e-9, `pierce=${pierce}: rear target damage ${100 - S.f[2].hp}`);
  check(
    pierce ? S.f[0].lens[0] > 600 : Math.abs(S.f[0].lens[0] - (300 - S.f[1].r)) < 1e-6,
    `pierce=${pierce}: beam length ${S.f[0].lens[0]}`,
  );
}
// Teams: beams pass through teammates without damage and hit the enemy behind them.
{
  const p = {
    ...Z.params('lasersteams'),
    beamSpin: 0,
    esc: 0,
    stack: 'none',
    layout: 'random',
    pierce: false,
    n: 4,
    dps: 10,
  };
  const S = Z.makeSim('lasersteams', p, 3, true);
  const [a, b, c, d] = S.f; // teams: a,c = 0; b,d = 1
  a.x = CX - 300;
  a.y = CY;
  c.x = CX - 100;
  c.y = CY;
  b.x = CX + 150;
  b.y = CY;
  d.x = CX;
  d.y = CY + 300;
  for (const f of S.f) {
    f.vx = f.vy = 0;
    setBeams(f, 1, Math.PI / 2 + 0.3);
  }
  setBeams(a, 2, 0);
  E.fire(S, p, h);
  check(c.hp === 100, 'teams: teammate must not take damage');
  check(Math.abs(100 - b.hp - 2 * p.dps * h) < 1e-9, `teams: enemy behind teammate damage ${100 - b.hp}`);
}
// Kill absorbs the victim's beams (capped).
{
  const { S, p } = scenario({ n: 3, dps: 10, stack: 'kill', cap: 10 }, (S) => {
    const [a, b, c] = S.f;
    a.x = CX - 200;
    a.y = CY;
    b.x = CX + 100;
    b.y = CY;
    c.x = CX;
    c.y = CY + 300;
    setBeams(a, 3, 0);
    setBeams(b, 9, Math.PI / 2);
    setBeams(c, 1, Math.PI);
    b.hp = 1e-6;
  });
  E.fire(S, p, h);
  check(!S.f[1].alive && S.f[0].kills === 1, 'kill: victim must die and killer get credit');
  check(S.f[0].nb === 10, `kill: killer beams ${S.f[0].nb} (expected 3+9 capped to 10)`);
}

console.log(fail ? `${fail} failures of ${checks} checks` : `lasers OK (${checks} checks, cards: ${IDS.join(', ')})`);
process.exit(fail ? 1 : 0);
