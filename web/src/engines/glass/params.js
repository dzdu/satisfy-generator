/* glass: UI parameters. */
import { R_, S_, TRAIL } from '../../core/index.js';
import { NEON, BALLS } from './helpers.js';

export const params = [
  S_('layout', 'Glass position', [
    ['right', 'Right half'],
    ['bottom', 'Bottom'],
    ['ring', 'Ring'],
    ['core', 'Center'],
  ]),
  R_('arcs', 'Half-ring count', 4, 6, 1),
  R_('sway', 'Half-ring sway', 0, 0.6, 0.01),
  R_('spin', 'Half-ring rotation', 0, 1.2, 0.05),
  S_('vals', 'Multipliers', [
    ['low', 'x2…x7'],
    ['mid', 'x2…x10'],
    ['high', 'x3…x15'],
  ]),
  R_('coins', 'Multiplier coins', 4, 10, 1),
  S_('side', 'Cannon', [
    ['auto', 'Random|2'],
    ['left', 'Left'],
    ['right', 'Right'],
  ]),
  R_('shot', 'Shot power', 600, 1300, 10),
  R_('burst', 'Multiplier exit speed', 300, 1100, 10),
  R_('chip', 'Shard size, % of glass', 1, 10, 0.5),
  R_('hard', 'Hits per chip', 1, 3, 1),
  R_('ballR', 'Ball size', 9, 18, 1),
  R_('grav', 'Gravity', 700, 2200, 10),
  R_('bounce', 'Bounciness', 0.1, 0.8, 0.01),
  R_('maxBalls', 'Max balls', 100, 800, 10),
  S_('ball', 'Ball color|2', BALLS),
  S_('neon', 'Arena color', NEON),
  TRAIL,
];
