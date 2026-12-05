// Fingerprints every scene (default params, 3 seeds, 12 simulated seconds) so refactors can be checked for
// behaviour changes. `node tests/golden.test.js write` records tests/golden/scenes.json; without args it compares.
import fs from 'node:fs';
import path from 'node:path';
import Z from './harness.js';

const file = path.join(import.meta.dirname, 'golden', 'scenes.json');
const round = (v) => Math.round(v * 1e6) / 1e6;
function fingerprint(id, seed) {
  const S = Z.run(id, Z.params(id), seed, 12);
  const balls = S.balls.map((b) => [round(b.x), round(b.y), round(b.vx), round(b.vy)]);
  return JSON.stringify([Z.ENG[Z.cardById(id).eng].count(S, S.p), balls.length, balls.slice(0, 50), round(S.t || 0)]);
}
const now = {};
for (const c of Z.CARDS) now[c.id] = [1, 2, 3].map((s) => fingerprint(c.id, s));
if (process.argv[2] === 'write') {
  fs.writeFileSync(file, JSON.stringify(now, null, 1));
  console.log(`golden written (${Object.keys(now).length} scenes)`);
} else {
  const old = JSON.parse(fs.readFileSync(file, 'utf8'));
  const diff = Object.keys(now).filter((k) => JSON.stringify(now[k]) !== JSON.stringify(old[k]));
  console.log(diff.length ? `changed: ${diff.join(', ')}` : 'golden OK');
  process.exit(diff.length ? 1 : 0);
}
