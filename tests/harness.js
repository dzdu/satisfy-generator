// Loads the core and every engine into Node (no DOM) so physics can be tested headless.
// Usage: import Z from './harness.js'; const S = Z.makeSim('escape', params, seed, true); Z.advance(S, 1 / 60);
import * as core from '../web/src/core/index.js';
import '../web/src/engines/index.js';
import { RU, setLang, t } from '../web/src/i18n/i18n.js';

const Z = { ...core, I18N_RU: RU, setLang, t };
Z.params = (id) => ({ ...core.cardById(id).def });
// Run a sim for `secs` simulated seconds at 60 fps; onFrame(S, t) may throw to fail a test.
Z.run = (id, params, seed, secs, onFrame) => {
  const S = core.makeSim(id, params, seed, true);
  for (let f = 0; f < secs * 60; f++) {
    core.advance(S, 1 / 60);
    if (onFrame) onFrame(S, f / 60);
  }
  return S;
};
export default Z;
