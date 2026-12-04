/* Mode: glass (glass and multipliers).
   A round neon arena with nested half-rings ("U" bowls). Multiplier coins (xN) sit on the rings; a ball that
   passes through a coin is cloned (xN, once per ball per coin). The biggest coins are behind a translucent blue
   GLASS sheet. Balls bounce off intact glass; every hard hit knocks out a jagged, irregular chunk (≈`chip`% of the
   sheet) at the impact point, the fracture front advances with crack lines, and the coins behind get exposed.
   Glass = occupancy grid (4 px cells) for physics + an offscreen canvas for the look (redrawn only on change).
   Glass layouts: right half / bottom / ring band / central disc. Rings static or rotating. */
import { register } from '../../core/index.js';
import { E } from './engine.js';
import { params } from './params.js';
import setup from './setup.js';
import step from './step.js';
import draw from './draw.js';
import './randomize.js';

Object.assign(E, { params, ...setup, ...step, ...draw });

const base = {
  layout: 'right',
  arcs: 5,
  sway: 0.3,
  spin: 0,
  vals: 'low',
  coins: 9,
  side: 'auto',
  shot: 820,
  burst: 680,
  chip: 5,
  hard: 1,
  ballR: 15,
  grav: 1000,
  bounce: 0.55,
  maxBalls: 360,
  ball: '#ff2a2a',
  neon: '#4fd9ea',
  trail: '0',
};
register('glass', E, [
  {
    id: 'glass',
    title: 'Break the glass, x7 is behind it',
    name: 'Glass: Half',
    desc: 'One ball launches from the side. An xN coin turns it into N balls; the right half is behind glass that they chip away to reach the big multipliers.',
    def: { ...base },
  },
  {
    id: 'glassfloor',
    title: 'The glass floor',
    name: 'Glass: Floor',
    desc: 'A side cannon fires one ball. Multipliers clone it, and the biggest ones sit under a glass floor that gets chipped away bit by bit.',
    def: { ...base, layout: 'bottom', vals: 'mid', coins: 8, ball: '#ffd23a', neon: '#b38bff', chip: 4, maxBalls: 560 },
  },
  {
    id: 'glassring',
    title: 'The glass ring',
    name: 'Glass: Ring',
    desc: 'One shot from the side, spinning half-rings and a glass ring around the center. Each xN coin releases N balls; the biggest multiplier waits inside.',
    def: {
      ...base,
      layout: 'ring',
      arcs: 6,
      spin: 0.3,
      sway: 0,
      vals: 'mid',
      coins: 8,
      ball: '#ffffff',
      ballR: 12,
      chip: 4,
      hard: 1,
      maxBalls: 500,
    },
  },
  {
    id: 'glasscore',
    title: 'The glass core',
    name: 'Glass: Core',
    desc: 'One ball launches from the side and xN coins multiply it. The center is a glass disc with the biggest multiplier inside.',
    def: {
      ...base,
      layout: 'core',
      arcs: 6,
      spin: 0.3,
      sway: 0,
      vals: 'mid',
      coins: 10,
      ball: '#6dff6a',
      neon: '#ffcf5a',
      ballR: 12,
      chip: 4,
      hard: 1,
      maxBalls: 500,
    },
  },
]);
