/* lasers: UI parameters. */
import { C_, R_, S_, TRAIL, palOpts } from '../../core/index.js';

export const params = [
  S_('mode', 'Mode', [
    ['ffa', 'Free-for-all'],
    ['teams', 'Two teams'],
    ['paint', 'Territory capture'],
  ]),
  R_('n', 'Fighters', 2, 6, 1),
  R_('fR', 'Fighter size', 16, 56, 1),
  R_('speed', 'Speed', 150, 1100, 10),
  R_('beamSpin', 'Laser rotation', 0, 4, 0.05),
  R_('dps', 'Beam damage per second', 2, 80, 1),
  R_('beams0', 'Starting beams', 1, 8, 1),
  S_('stack', 'New beam per…', [
    ['wall', 'Wall hit'],
    ['hit', 'Enemy hit'],
    ['kill', 'Kill (takes beams)'],
    ['time', 'Time'],
    ['pickup', 'Arena power-ups'],
    ['none', 'Never'],
  ]),
  R_('every', 'Every N (hits / strikes / seconds)', 1, 8, 1),
  R_('cap', 'Max beams', 1, 24, 1),
  S_('layout', 'Beam layout', [
    ['fan', 'Fan'],
    ['even', 'Evenly around'],
    ['random', 'Random|2'],
  ]),
  R_('fan', 'Fan step, °', 1, 20, 0.5),
  C_('pierce', 'Beams pierce through'),
  R_('esc', 'Damage ramp-up', 0, 3, 0.1),
  R_('paintT', 'Capture duration, s', 10, 60, 1),
  C_('sweep', 'Beam trail'),
  S_('palette', 'Palette', palOpts),
  TRAIL,
];
