/* grow: UI parameters. */
import { C_, R_, S_, TRAIL, palOpts } from '../../core/index.js';

export const params = [
  S_('shape', 'Shape', [
    ['circle', 'Circle'],
    ['square', 'Square'],
    ['hex', 'Hexagon'],
    ['heart', 'Heart'],
  ]),
  R_('n', 'Ball count', 6, 300, 1),
  S_('spawn', 'Spawn', [
    ['all', 'All at once'],
    ['stream', 'One by one'],
  ]),
  S_('sizes', 'Sizes', [
    ['equal', 'Equal'],
    ['random', 'Mixed'],
    ['group', 'By color'],
  ]),
  S_('curve', 'Grow', [
    ['linear', 'Steady'],
    ['accel', 'Accelerating'],
    ['pulse', 'Pulsing'],
  ]),
  R_('time', 'Fill time, s', 6, 40, 1),
  R_('fill', 'Fill density', 0.6, 0.88, 0.01),
  R_('speed', 'Ball speed', 0, 600, 10),
  R_('jamT', 'Tension before blast, s', 0.5, 4, 0.1),
  S_('collapse', 'Finale', [
    ['implode', 'Collapse and explode'],
    ['shatter', 'Shattering glass'],
    ['pop', 'Bubble pop'],
    ['fall', 'Opens, everything falls'],
  ]),
  S_('palette', 'Palette', palOpts),
  S_('color', 'Ball color|3', [
    ['rand', 'Random|3'],
    ['size', 'By size'],
  ]),
  C_('ring', 'Fill indicator on outline'),
  TRAIL,
];
