/* traps: UI parameters. */
import { C_, R_, S_, TRAIL, palOpts } from '../../core/index.js';

export const params = [
  R_('n', 'Trap count', 2, 4, 1),
  S_('layout', 'Layout', [
    ['axis', 'Shared axis (horiz.)'],
    ['vaxis', 'Shared axis (vert.)'],
    ['ring', 'Circle|2'],
  ]),
  S_('shape', 'Trap shape', [
    ['c', 'C-arc'],
    ['half', 'Half-ring'],
    ['double', 'Double arc'],
    ['bars', 'Spinning bar'],
    ['cross', 'Bar cross'],
  ]),
  R_('trapR', 'Trap radius', 60, 220, 2),
  R_('pinch', 'Trap spacing (negative = overlap)', -140, 80, 2),
  R_('th', 'Thickness', 4, 30, 1),
  R_('gap', 'Trap opening, °', 30, 200, 1),
  S_('spinMode', 'Rotation', [
    ['counter', 'Counter-rotate|2'],
    ['same', 'One way'],
    ['pulse', 'Counter-rotate with reversals'],
    ['swing', 'Sway|2'],
  ]),
  R_('spin', 'Rotation speed', 0, 5, 0.05),
  S_('rule', 'Multiply when', [
    ['squeeze', 'Caught between traps'],
    ['enter', 'Enters a trap'],
    ['bounce', 'Each bounce inside'],
  ]),
  R_('split', 'Splits into', 2, 4, 1),
  R_('cool', 'Split cooldown, s', 0.05, 2, 0.05),
  S_('colorMode', 'Clone color', [
    ['gen', 'By generation'],
    ['rand', 'Random|3'],
    ['trap', 'Trap color'],
    ['same', 'Single color'],
  ]),
  R_('shrink', 'Shrink per generation', 0, 0.3, 0.01),
  R_('ballR', 'Ball size', 5, 40, 1),
  R_('start', 'Starting balls', 1, 3, 1),
  R_('grav', 'Gravity', 0, 3000, 10),
  R_('kick', 'Min bounce speed', 0, 2000, 10),
  R_('maxBalls', 'Max balls', 10, 800, 10),
  S_('finale', 'Finale', [
    ['open', 'Traps disappear'],
    ['pop', 'Balls pop'],
    ['swirl', 'Funnel'],
  ]),
  C_('collide', 'Ball collisions'),
  S_('palette', 'Palette', palOpts),
  C_('glow', 'Neon glow'),
  TRAIL,
];
