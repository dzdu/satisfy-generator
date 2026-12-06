/* Mode: marble race. Numbered balls rise from the bottom to a finish line at the top through moving obstacles, with
   the camera on the leader; the winner is pure chance. Random only changes how many balls and how many obstacles;
   the backdrop is the user's pick. The track is as long as the clip length chosen for recording (`clip: true`). Each
   ball can carry the user's own image (drawn inside it) and sound (played while it leads); see core/media.js and
   app/media-ui.js. */
import { R_, S_, register } from '../../core/index.js';
import { THEMES } from './bg.js';
import { count, done, init, step } from './engine.js';
import { draw } from './draw.js';

const E = {
  interp: true,
  clip: true,
  params: [R_('n', 'Balls', 2, 12, 1), R_('obs', 'Obstacles', 1, 10, 1), S_('theme', 'Backdrop', THEMES)],
  init,
  step,
  done,
  count,
  draw,
  // Random changes only the two counts; who wins is up to the seed
  randomize(card, rng, cur = card.def) {
    return {
      ...card.def,
      theme: cur.theme || card.def.theme,
      n: 3 + Math.floor(rng() * 8),
      obs: 1 + Math.floor(rng() * 10),
    };
  },
};

register('race', E, [
  {
    id: 'racepegs',
    title: 'Pick your ball',
    name: 'Peg Race',
    desc: 'Numbered balls rise through a board of pegs to the finish line. Pure chance decides who wins.',
    thumb: 3,
    def: { v: 'pegs', n: 6, obs: 5, theme: 'space' },
  },
  {
    id: 'racespin',
    title: 'Who gets through first?',
    name: 'Spinner Race',
    desc: 'Rotating bars swat the balls left and right on their way up.',
    thumb: 3,
    def: { v: 'spin', n: 6, obs: 5, theme: 'city' },
  },
  {
    id: 'racezigzag',
    title: 'Zigzag to the top',
    name: 'Zigzag Race',
    desc: 'Ramps from alternating walls send the balls back and forth as they climb.',
    thumb: 4,
    def: { v: 'zigzag', n: 6, obs: 5, theme: 'ocean' },
  },
  {
    id: 'racebump',
    title: 'Bumpers decide',
    name: 'Bumper Race',
    desc: 'Big bumpers kick the balls harder than they came in: the lead changes all the time.',
    thumb: 3,
    def: { v: 'bump', n: 6, obs: 5, theme: 'sunset' },
  },
  {
    id: 'racegates',
    title: 'Time the gap',
    name: 'Gate Race',
    desc: 'Walls with sliding gaps: a ball must reach the opening at the right moment to rise.',
    thumb: 4,
    def: { v: 'gates', n: 6, obs: 5, theme: 'lava' },
  },
]);
