/* shaft: UI parameters. */
import { C_, R_, S_, TRAIL, palOpts } from '../../core/index.js';

export const params = [
  R_('teeth', 'Spikes per wall', 2, 14, 1),
  R_('depth', 'Spike depth', 20, 220, 2),
  S_('spike', 'Spike shape', [
    ['tri', 'Triangles'],
    ['round', 'Rounded'],
    ['teeth', 'Teeth'],
    ['saw', 'Saw'],
  ]),
  C_('stagger', 'Staggered spikes (right offset)'),
  S_('wallMove', 'Walls', [
    ['static', 'Static|2'],
    ['breathe', 'Closing in'],
    ['sway', 'Sway'],
  ]),
  S_('obst', 'Inside the shaft', [
    ['none', 'Empty'],
    ['bars', 'Spinners'],
    ['bumpers', 'Bumpers'],
  ]),
  R_('width', 'Shaft width', 320, 900, 5),
  R_('len', 'Shaft length', 500, 1150, 10),
  R_('exits', 'Exits', 1, 3, 1),
  S_('exitMode', 'Exit multipliers', [
    ['same', 'Equal'],
    ['mixed', 'Mixed (×1, ×2, ×3)'],
  ]),
  R_('exitW', 'Exit width', 40, 300, 2),
  R_('spawn', 'New shapes per exit', 1, 4, 1),
  R_('start', 'Starting shapes', 1, 6, 1),
  R_('maxObj', 'Max shapes', 5, 400, 5),
  R_('ballR', 'Shape size', 8, 50, 1),
  S_('shape', 'Shapes', [
    ['circle', 'Circles'],
    ['tri', 'Triangles'],
    ['square', 'Squares'],
    ['star', 'Stars'],
    ['mix', 'Mixed|2'],
  ]),
  S_('medium', 'Medium', [
    ['air', 'Air'],
    ['water', 'Water (floating)'],
  ]),
  R_('grav', 'Gravity', 200, 3500, 10),
  R_('bounce', 'Bounciness', 0.2, 1.05, 0.01),
  C_('collide', 'Shape collisions'),
  TRAIL,
  S_('palette', 'Palette', palOpts),
];
