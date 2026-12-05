/* cascade: UI parameters. */
import { C_, R_, S_, TRAIL, palOpts } from '../../core/index.js';
import { MODES } from './helpers.js';

export const params = [
  S_('mode', 'Multiplier', MODES),
  R_('rings', 'Ring count', 1, 16, 1),
  R_('outerR', 'Outer radius', 200, 430, 5),
  R_('innerR', 'Inner radius', 40, 200, 5),
  R_('th', 'Ring thickness', 4, 24, 1),
  R_('gap', 'Gap size, °', 14, 90, 1),
  R_('gaps', 'Gaps per ring', 1, 4, 1),
  R_('shift', 'Gap offset (spiral), °', 0, 60, 1),
  R_('spin', 'Rotation speed', 0, 3, 0.05),
  C_('alt', 'Adjacent rings counter-rotate'),
  R_('breath', 'Breathing rings (shrink/expand)', 0, 0.15, 0.01),
  R_('ballR', 'Ball size', 4, 30, 1),
  R_('balls', 'Starting balls', 1, 4, 1),
  R_('grav', 'Gravity', 0, 2000, 10),
  R_('kick', 'Min bounce speed', 0, 1500, 10),
  C_('collide', 'Ball collisions'),
  C_('pop', 'Passed rings pop'),
  C_('labels', 'Multiplier dots on gaps'),
  R_('maxBalls', 'Max balls', 10, 800, 10),
  S_('palette', 'Palette', palOpts),
  C_('glow', 'Neon glow'),
  TRAIL,
];
