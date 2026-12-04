/* multipliers: UI parameters. */
import { C_, R_, S_, TRAIL, palOpts } from '../../core/index.js';

export const params = [
  R_('arcs', 'Half-ring count', 2, 8, 1),
  R_('spin', 'Half-ring rotation speed', 0, 2, 0.05),
  S_('spinMode', 'Half-ring motion', [
    ['alt', 'Counter-rotate'],
    ['same', 'Rotate one way'],
    ['swing', 'Sway'],
  ]),
  R_('hole', 'Half-ring opening, °', 0, 60, 1),
  R_('coins', 'Multiplier coins|2', 1, 14, 1),
  R_('vMin', 'Multiplier min', 2, 10, 1),
  R_('vMax', 'Multiplier max', 2, 10, 1),
  S_('coinMove', 'Coins', [
    ['fixed', 'Static'],
    ['slide', 'Slide along arc'],
  ]),
  R_('coinR', 'Coin size', 24, 56, 1),
  S_('side', 'Shot origin', [
    ['left', 'Left'],
    ['right', 'Right'],
    ['random', 'Random|2'],
  ]),
  R_('shot', 'Shot power', 600, 2000, 10),
  R_('fan', 'Coin exit speed', 300, 1400, 10),
  R_('grav', 'Fall speed', 300, 2500, 10),
  R_('ballR', 'Ball size', 6, 20, 1),
  R_('bounce', 'Bounciness', 0.05, 0.95, 0.01),
  R_('kick', 'Min bounce speed', 0, 1400, 10),
  R_('maxBalls', 'Max balls', 20, 800, 10),
  C_('collide', 'Ball collisions'),
  S_('ballCol', 'Ball color|2', [
    ['red', 'Red'],
    ['white', 'White|2'],
    ['gold', 'Gold|2'],
    ['mint', 'Mint'],
    ['gen', 'By generation (palette)'],
  ]),
  S_('palette', 'Palette', palOpts),
  C_('glow', 'Neon glow'),
  TRAIL,
];
