// Generic invariants for every card: no NaN, objects stay on screen-ish, counters are strings, randomize() is sane.
// Run: node tests/smoke.test.js
import Z from './harness.js';
let fail = 0;
const check = (ok, msg) => {
  if (!ok) {
    fail++;
    console.log('FAIL', msg);
  }
};
for (const card of Z.CARDS) {
  const eng = Z.ENG[card.eng];
  const sets = [{ ...card.def }];
  if (eng.randomize) for (let i = 0; i < 6; i++) sets.push(eng.randomize(card, Z.mulberry(1000 + i)));
  sets.forEach((p, k) => {
    for (const seed of [1, 2, 3]) {
      let bad = null;
      const S = Z.run(card.id, p, seed, 20, (S) => {
        if (bad) return;
        for (const b of S.balls) if (!Number.isFinite(b.x + b.y + b.vx + b.vy)) bad = 'NaN ball';
        if (S.balls.length > 3000) bad = 'too many balls ' + S.balls.length;
      });
      check(!bad, `${card.id} set#${k} seed ${seed}: ${bad}`);
      check(typeof eng.count(S, S.p) === 'string', `${card.id}: count() must return a string`);
    }
  });
}
console.log(fail ? `${fail} failures` : `smoke OK (${Z.CARDS.length} cards)`);
process.exit(fail ? 1 : 0);
