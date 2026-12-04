// Invariants for the non-ball modes: sand, domino, pendulum, maze, strings.
// Run: node tests/newmodes.test.js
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
const LIMIT = { sand: [6, 60], domino: [6, 60], pendulum: [14, 62], maze: [8, 45], strings: [8, 45] };
const grains = (S) => {
  let n = 0;
  for (const k of S.k) if (k === 2) n++;
  return n;
};
for (const card of Z.CARDS.filter((c) => LIMIT[c.eng])) {
  const E = Z.ENG[card.eng],
    [lo, hi] = LIMIT[card.eng];
  for (let k = -1; k < 8; k++) {
    const p = k < 0 ? Z.params(card.id) : E.randomize(card, Z.mulberry(4242 + k)),
      tag = `${card.id} ${k < 0 ? 'default' : 'rand#' + k}`;
    let fin = null,
      g0 = null,
      lost = false;
    const S = Z.run(card.id, p, 11 + k, hi + 5, (S, t) => {
      if (fin === null && E.done(S, S.p)) fin = t;
      if (card.eng === 'sand') {
        // sand is conserved: grains only appear from the nozzles, never vanish
        const g = grains(S);
        if (g0 !== null && g < g0) lost = true;
        g0 = g;
      }
    });
    check(fin !== null && fin >= lo && fin <= hi, `${tag}: finished at ${fin && fin.toFixed(1)} s, want ${lo}–${hi}`);
    check(typeof E.count(S, S.p) === 'string', `${tag}: count()`);
    if (card.eng === 'sand') {
      check(!lost, `${tag}: sand grains disappeared`);
      if (p.v === 'hour') check(grains(S) === S.total, `${tag}: hourglass lost grains ${grains(S)} / ${S.total}`);
      else check(S.poured >= S.target, `${tag}: poured ${S.poured} / ${S.target}`);
      let stale = 0;
      for (let i = 0; i < S.k.length; i++) if (!S.k[i] && S.g[i]) stale++;
      check(stale === 0, `${tag}: ${stale} empty cells still carry a colour (ghost pixels)`);
    }
    if (card.eng === 'domino')
      check(S.fallen === S.total && S.live.every((o) => o.done), `${tag}: ${S.fallen}/${S.total} fell`);
    if (card.eng === 'pendulum') {
      const v = S.P.map((o, i) => E.pos(S, S.p, i, S.p.cycle)),
        amp = S.p.amp;
      check(
        v.every((x) => Math.abs(x - amp) < 1e-9),
        `${tag}: pendulums not realigned at the end of the cycle`,
      );
    }
    if (card.eng === 'maze') {
      // perfect maze: every cell carved, every open block reachable, and #passages = #cells - 1 (a tree, no loops)
      let unreached = 0,
        links = 0;
      for (let y = 0; y < S.gh; y++)
        for (let x = 0; x < S.gw; x++) {
          const i = x + y * S.gw;
          if (!S.open[i]) continue;
          if (S.dist[i] < 0) unreached++;
          if (x % 2 !== y % 2 && x > 0 && y > 0 && x < S.gw - 1 && y < S.gh - 1) links++;
        }
      check(S.carved === S.cells, `${tag}: carved ${S.carved}/${S.cells}`);
      check(unreached === 0, `${tag}: ${unreached} unreachable blocks`);
      check(links === S.cells - 1, `${tag}: ${links} passages for ${S.cells} cells (loops or gaps)`);
      check(S.path[S.exit] && S.path[S.bi(0, 0)], `${tag}: path does not connect entrance and exit`);
    }
    if (card.eng === 'strings') check(S.k === S.total, `${tag}: wound ${S.k}/${S.total}`);
  }
}
console.log(fail ? `${fail} failures of ${checks}` : `newmodes OK (${checks} checks)`);
process.exit(fail ? 1 : 0);
