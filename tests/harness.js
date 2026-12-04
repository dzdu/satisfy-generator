// Loads web/core.js and engines into Node (no DOM) so physics can be tested headless.
// Usage: const Z = require('./harness'); const S = Z.makeSim('escape', params, seed, true); Z.advance(S, 1/60);
const fs = require('fs'), path = require('path'), vm = require('vm');
const web = path.join(__dirname, '..', 'web');
globalThis.Z = {};
const files = ['i18n.js', 'i18n-engines.js', 'core.js', ...fs.readdirSync(path.join(web, 'engines')).filter(f => f.endsWith('.js')).sort().map(f => 'engines/' + f)];
globalThis.localStorage = { getItem: () => null, setItem: () => { } };
for (const f of files) vm.runInThisContext(fs.readFileSync(path.join(web, f), 'utf8'), { filename: f });
const Z = globalThis.Z;
Z.params = id => ({ ...Z.cardById(id).def });
// Run a sim for `secs` simulated seconds at 60 fps; onFrame(S, t) may throw to fail a test.
Z.run = (id, params, seed, secs, onFrame) => {
  const S = Z.makeSim(id, params, seed, true);
  for (let f = 0; f < secs * 60; f++) { Z.advance(S, 1 / 60); if (onFrame) onFrame(S, f / 60); }
  return S;
};
module.exports = Z;
