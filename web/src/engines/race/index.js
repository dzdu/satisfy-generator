/* Mode: marble race. Balls drop from a start ring at the top through a run of mixed, moving obstacle sections to a
   finish line at the bottom, with the camera on the leader; the winner is pure chance. Each card has its own mix of
   sections (sections.js POOLS) and backdrop. Random only changes how many balls and how many obstacles;
   the backdrop, the rotation speed and death traps (deadly-looking traps that catch balls) are the user's pick. The track is as long as the clip length chosen for recording (`clip: true`). Each
   ball can carry the user's own name, image (drawn inside it) and sound (only the leader's plays); see core/media.js and
   app/media-ui.js. */
import { C_, R_, S_, register } from '../../core/index.js';
import { THEMES } from './bg.js';
import { count, done, init, step } from './engine.js';
import { draw } from './draw.js';

const E = {
  interp: true,
  clip: true,
  params: [
    R_('n', 'Balls', 2, 12, 1),
    R_('obs', 'Obstacles', 1, 10, 1),
    R_('spin', 'Rotation speed', 0, 10, 1),
    C_('death', 'Death traps'),
    S_('theme', 'Backdrop', THEMES),
  ],
  init,
  step,
  done,
  count,
  draw,
  // Random changes only the two counts (the backdrop, rotation speed and death traps stay); who wins is up to the seed
  randomize(card, rng, cur = card.def) {
    return {
      ...card.def,
      theme: cur.theme || card.def.theme,
      spin: cur.spin ?? card.def.spin,
      death: cur.death ?? card.def.death,
      n: 3 + Math.floor(rng() * 8),
      obs: 1 + Math.floor(rng() * 10),
    };
  },
};

register('race', E, [
  {
    id: 'racesky',
    title: 'Who will win?',
    name: 'Sky Drop',
    desc: 'Balls drop from the start ring through every kind of obstacle to the finish. Pure chance decides who wins.',
    thumb: 2,
    def: { v: 'sky', n: 4, obs: 5, spin: 4, death: false, theme: 'sky' },
  },
  {
    id: 'raceplinko',
    title: 'Pick your ball',
    name: 'Plinko Fall',
    desc: 'Peg boards with sliding doors, bumpers, stick mazes and swinging gates on the way down.',
    thumb: 2,
    def: { v: 'plinko', n: 6, obs: 5, spin: 4, death: false, theme: 'sunset' },
  },
  {
    id: 'racediamond',
    title: 'Who gets through first?',
    name: 'Diamond Drop',
    desc: 'Sliding diamonds, a bowl with one way out, bumpers and spinners under the sea.',
    thumb: 2,
    def: { v: 'diamond', n: 5, obs: 5, spin: 4, death: false, theme: 'ocean' },
  },
  {
    id: 'racespin',
    title: 'Spinners decide',
    name: 'Spinner Storm',
    desc: 'Spinning bars, teeth from the walls and moving gates over the night city.',
    thumb: 2,
    def: { v: 'spin', n: 6, obs: 5, spin: 4, death: false, theme: 'city' },
  },
  {
    id: 'racelava',
    title: 'Last one burns',
    name: 'Lava Run',
    desc: 'A long fall through the lava cave: gates, diamonds, pegs and spinners keep changing the lead.',
    thumb: 2,
    def: { v: 'lava', n: 8, obs: 5, spin: 4, death: false, theme: 'lava' },
  },
]);
