/* smash: UI parameters. */
import { C_, R_, S_, TRAIL, palOpts } from '../../core/index.js';
import { SHAPES, PATTERNS, FX } from './helpers.js';

export const params = [
  R_('cell', 'Field ball size', 7, 30, 1),
  S_('shape', 'Field shape', SHAPES),
  S_('pattern', 'Field coloring', PATTERNS),
  R_('bands', 'Stripes / rings / colors', 2, 16, 1),
  S_('palette', 'Palette', palOpts),
  R_('wreckers', 'Smashers', 1, 6, 1),
  R_('wR', 'Smasher size', 10, 80, 1),
  S_('mode', 'Smasher', [
    ['through', 'Passes through'],
    ['bounce', 'Bounces off balls'],
  ]),
  S_('evolve', 'On each hit', [
    ['none', 'No change'],
    ['grow', 'Grows'],
    ['split', 'Splits apart'],
  ]),
  C_('race', 'Color race: each breaks only its own color'),
  R_('chain', 'Chain reaction (same-color neighbors)', 0, 0.6, 0.05),
  S_('popfx', 'Broken balls', FX),
  R_('grav', 'Gravity', 0, 3000, 10),
  R_('kick', 'Smasher speed', 400, 2500, 10),
  R_('power', 'Impact power (how deep it cuts)', 0, 300, 10),
  TRAIL,
];
