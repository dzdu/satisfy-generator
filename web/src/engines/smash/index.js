/* Mode: smash a field of balls.
   A hex-packed field of coloured cells inside the arena; heavy wrecker ball(s) bounce with gravity and destroy them.
   Variations: field shape, colour pattern, pop effect (sparks / fall / pile / vanish), wrecker grows or splits,
   colour race (each wrecker breaks only its own colour), chain reactions.
   Motion: pure ballistic arcs; at most one reflection per sub-step along the averaged contact normal; speed is
   regulated only at bounces. Endgame: a wrecker that has not broken anything for a while aims its next bounce at
   the nearest remaining cell (and grows slowly if really stuck). A hard safety net guarantees a finish. */
import { register } from '../../core/index.js';
import { E } from './engine.js';
import { params } from './params.js';
import setup from './setup.js';
import step from './step.js';
import draw from './draw.js';
import randomize from './randomize.js';

Object.assign(E, { params, ...setup, ...step, ...draw, ...randomize });

register('smash', E, [
  {
    id: 'smash',
    title: 'Will it clear the whole field?',
    name: 'Smash',
    desc: 'A heavy ball crushes a field of hundreds of colored balls.',
    def: {
      cell: 15,
      shape: 'circle',
      pattern: 'stripes',
      bands: 7,
      palette: 'rainbow',
      wreckers: 1,
      wR: 32,
      mode: 'through',
      evolve: 'none',
      race: false,
      chain: 0,
      popfx: 'shatter',
      grav: 1100,
      kick: 1300,
      power: 90,
      trail: '10',
    },
  },
  {
    id: 'smashspiral',
    title: 'Spiral Field',
    name: 'Spiral Field',
    desc: 'A rainbow spiral in a donut: the ball splits on impact and debris falls.',
    lock: { pattern: 'spiral' },
    def: {
      cell: 10,
      shape: 'ring',
      pattern: 'spiral',
      bands: 8,
      palette: 'rainbow',
      wreckers: 1,
      wR: 30,
      mode: 'through',
      evolve: 'split',
      race: false,
      chain: 0,
      popfx: 'fall',
      grav: 900,
      kick: 1300,
      power: 40,
      trail: '10',
    },
  },
  {
    id: 'smashrace',
    title: 'Which color wins?',
    name: 'Color Race',
    desc: 'Each ball only breaks its own color. Who clears their part first?',
    lock: { race: true },
    def: {
      cell: 12,
      shape: 'circle',
      pattern: 'sectors',
      bands: 4,
      palette: 'rainbow',
      wreckers: 4,
      wR: 30,
      mode: 'through',
      evolve: 'none',
      race: true,
      chain: 0,
      popfx: 'shatter',
      grav: 700,
      kick: 1350,
      power: 100,
      trail: '10',
    },
  },
  {
    id: 'smashheart',
    title: 'Will it break the heart?',
    name: 'Heart',
    desc: 'A heart-shaped field of rings: the ball grows with every hit as debris piles up below.',
    lock: { shape: 'heart', evolve: 'grow' },
    def: {
      cell: 10,
      shape: 'heart',
      pattern: 'rings',
      bands: 6,
      palette: 'candy',
      wreckers: 1,
      wR: 22,
      mode: 'through',
      evolve: 'grow',
      race: false,
      chain: 0,
      popfx: 'pile',
      grav: 1100,
      kick: 1300,
      power: 90,
      trail: '10',
    },
  },
  {
    id: 'smashchain',
    title: 'Chain Reaction',
    name: 'Chain Reaction',
    desc: 'Same-color neighbors pop in a chain, wiping out whole patches at once.',
    lock: { chain: true },
    def: {
      cell: 9,
      shape: 'hex',
      pattern: 'waves',
      bands: 7,
      palette: 'rainbow',
      wreckers: 1,
      wR: 30,
      mode: 'through',
      evolve: 'none',
      race: false,
      chain: 0.42,
      popfx: 'vanish',
      grav: 1000,
      kick: 1300,
      power: 90,
      trail: '10',
    },
  },
]);
