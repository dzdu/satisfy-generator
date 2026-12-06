// Marble race invariants: balls fall from the start ring to the finish below; every ball finishes, places are a permutation, the run is reproducible from its seed,
// the winner varies with the seed, Random only touches the two counts, the track grows with the clip length, and
// the melody names the leading ball (whose own sound the app plays instead, if the user gave one).
// Run: node tests/race.test.js
import Z from './harness.js';
let fail = 0,
  checks = 0;
const check = (ok, msg) => {
  checks++;
  if (!ok) {
    fail++;
    console.log('FAIL', msg);
  }
};
const E = Z.ENG.race;
for (const card of Z.CARDS.filter((c) => c.eng === 'race')) {
  const winners = new Set();
  for (let k = -1; k < 8; k++) {
    const p = k < 0 ? Z.params(card.id) : E.randomize(card, Z.mulberry(777 + k)),
      tag = `${card.id} ${k < 0 ? 'default' : 'rand#' + k}`;
    let fin = null;
    const S = Z.run(card.id, p, 21 + k, 95, (S, t) => {
      if (fin === null && E.done(S, S.p)) fin = t;
    });
    check(fin !== null && fin >= 4 && fin <= 60, `${tag}: finished at ${fin && fin.toFixed(1)} s, want 4–60`);
    check(S.places.length === p.n, `${tag}: ${S.places.length}/${p.n} balls finished`);
    check(new Set(S.places).size === S.places.length, `${tag}: a ball finished twice`);
    check(/\d/.test(E.count(S, S.p)), `${tag}: count() names the winner`);
    winners.add(S.places[0]);
    if (k >= 0) {
      const keys = Object.keys(p).filter((x) => p[x] !== card.def[x]);
      check(
        keys.every((x) => x === 'n' || x === 'obs'),
        `${tag}: Random changed ${keys.join(', ')}`,
      );
    }
  }
  check(winners.size >= 3, `${card.id}: only ${winners.size} different winners over 9 runs`);
  // same seed, same race
  const a = Z.run(card.id, Z.params(card.id), 5, 40),
    b = Z.run(card.id, Z.params(card.id), 5, 40);
  check(JSON.stringify(a.places) === JSON.stringify(b.places), `${card.id}: not reproducible`);
  // a longer clip makes a longer track, and the winner still arrives within the clip
  let prev = 0;
  for (const clip of [15, 30, 60, 120]) {
    let win = null;
    const S = Z.run(card.id, { ...Z.params(card.id), clip }, 3, clip, (S, t) => {
      if (win === null && S.places.length) win = t;
    });
    check(S.finish > prev, `${card.id}: clip ${clip} s did not make a longer track`);
    prev = S.finish;
    check(win !== null && win > clip * 0.25, `${card.id}: clip ${clip} s, winner at ${win && win.toFixed(1)} s`);
  }
  // death traps: someone always finishes, the caught ones are out, nobody is both
  for (let s = 1; s <= 4; s++) {
    const S = Z.run(card.id, { ...Z.params(card.id), n: 8, death: true, clip: 30 }, s, 80);
    check(S.places.length >= 1, `${card.id} death seed ${s}: nobody finished`);
    check(S.places.length + S.out.length === 8, `${card.id} death seed ${s}: ${S.places.length}+${S.out.length} of 8`);
    check(!S.out.some((k) => S.places.includes(k)), `${card.id} death seed ${s}: a caught ball finished`);
  }
  // rotation speed 0 stops every turning part; 10 still finishes
  const still = Z.makeSim(card.id, { ...Z.params(card.id), spin: 0 }, 2, true);
  check(!still.obs.some((o) => o.spin || (o.rock && o.w)), `${card.id}: rotation speed 0 still turns`);
  const fast = Z.run(card.id, { ...Z.params(card.id), spin: 10, clip: 30 }, 2, 70);
  check(fast.places.length === fast.balls.length, `${card.id}: rotation speed 10, not all finished`);
  // melody notes carry the leading ball's index
  const S = Z.makeSim(card.id, Z.params(card.id), 9, true),
    who = new Set();
  S.sfx = (i, vol, k) => k !== undefined && who.add(k);
  for (let f = 0; f < 60 * 20; f++) Z.advance(S, 1 / 60);
  check(
    who.size >= 1 && [...who].every((k) => Number.isInteger(k) && k >= 0 && k < S.balls.length),
    `${card.id}: sounds without a ball index`,
  );
}
console.log(fail ? `race: ${fail} of ${checks} checks failed` : `race OK (${checks} checks)`);
process.exit(fail ? 1 : 0);
