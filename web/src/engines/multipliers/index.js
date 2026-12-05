/* Mode: multipliers.
   A big neon circle with nested half-rings ("U" bowls, open at the top) around its centre. Balls drop from the marker at the top,
   roll along and between the rings; multiplier coins ("x2" … "x10") sit on the rings (fixed or sliding). A ball that touches a coin
   for the first time turns into N balls (the clones pop out of the coin). Rings can rotate, swing or stand still (then they have holes).
   Ring collisions are side-aware (every ball knows which corridor it is in), so balls can never tunnel through a ring. */
import { register } from '../../core/index.js';
import { E } from './engine.js';
import { params } from './params.js';
import setup from './setup.js';
import step from './step.js';
import draw from './draw.js';
import randomize from './randomize.js';

Object.assign(E, { params, ...setup, ...step, ...draw, ...randomize });

const base = {
  arcs: 5,
  spin: 0,
  spinMode: 'alt',
  hole: 22,
  coins: 6,
  vMin: 3,
  vMax: 7,
  coinMove: 'fixed',
  coinR: 50,
  side: 'left',
  shot: 1250,
  fan: 800,
  grav: 1100,
  ballR: 14,
  bounce: 0.6,
  kick: 650,
  maxBalls: 220,
  collide: true,
  ballCol: 'red',
  palette: 'rainbow',
  glow: true,
  trail: '0',
};
register('multipliers', E, [
  {
    id: 'multipliers',
    title: 'How many balls at the end?',
    name: 'Multipliers',
    desc: 'One ball fires from the side and hits an x3…x7 coin, which fires that many balls at the next coins.',
    def: { ...base },
  },
  {
    id: 'multipliersslide',
    title: 'Moving coins: can you keep count?',
    name: 'Sliding Coins',
    desc: 'A shot from the right; multiplier coins slide back and forth along arcs, firing fans of white balls.',
    def: {
      ...base,
      arcs: 5,
      hole: 26,
      coins: 7,
      vMin: 4,
      vMax: 7,
      maxBalls: 180,
      coinMove: 'slide',
      side: 'right',
      ballCol: 'white',
    },
  },
  {
    id: 'multipliersspin',
    title: 'Multiplier Whirl',
    name: 'Multiplier Whirl',
    desc: 'Half-rings counter-rotate carrying x2–x4 coins, and balls change color with each multiplier.',
    def: {
      ...base,
      arcs: 6,
      spin: 0.45,
      hole: 0,
      coins: 8,
      vMin: 3,
      vMax: 5,
      coinR: 40,
      ballR: 11,
      side: 'random',
      ballCol: 'gen',
      palette: 'rainbow',
      maxBalls: 200,
    },
  },
  {
    id: 'multipliersbig',
    title: 'x10: how much can the circle hold?',
    name: 'Big Multipliers',
    desc: 'Few coins, but huge: x6…x10, so one coin fires ten balls at once. Half-rings sway.',
    def: {
      ...base,
      arcs: 4,
      spinMode: 'swing',
      spin: 0.7,
      hole: 0,
      coins: 5,
      vMin: 5,
      vMax: 10,
      coinR: 54,
      side: 'right',
      ballCol: 'gold',
      maxBalls: 320,
      ballR: 12,
    },
  },
]);
