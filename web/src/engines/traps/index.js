/* Mode: multiplying traps.
   2–4 traps (C-arcs, half-rings, double arcs, rotating bars/crosses) on a common axis or around a circle.
   A ball multiplies when squeezed between two traps (touches walls of two different traps almost at once),
   or — optionally — when it flies inside a trap, or on each bounce inside a trap.
   Every split is visible: pieces are placed side by side (never on top of each other), fly apart in a fan,
   flash, pop and emit particles (no text is drawn). */
import { register } from '../../core/index.js';
import { E } from './engine.js';
import { params } from './params.js';
import setup from './setup.js';
import step from './step.js';
import draw from './draw.js';
import randomize from './randomize.js';

Object.assign(E, { params, ...setup, ...step, ...draw, ...randomize });

const BASE = {
  n: 2,
  layout: 'axis',
  shape: 'c',
  trapR: 160,
  pinch: -36,
  th: 10,
  gap: 100,
  spinMode: 'counter',
  spin: 1.4,
  rule: 'squeeze',
  split: 2,
  cool: 0.45,
  colorMode: 'gen',
  shrink: 0,
  ballR: 11,
  start: 1,
  grav: 900,
  kick: 750,
  maxBalls: 250,
  finale: 'open',
  collide: false,
  palette: 'candy',
  glow: true,
  trail: '0',
};

register('traps', E, [
  {
    id: 'traps',
    title: 'Traps multiply the balls',
    name: 'Cloning Traps',
    desc: 'Two traps on a shared axis counter-rotate; a ball caught between them multiplies.',
    def: { ...BASE },
  },
  {
    id: 'trapsrollers',
    title: 'Rollers crush the balls',
    name: 'Crusher Rollers',
    desc: 'Three crosses counter-rotate like rollers; a ball caught between them splits in two and shrinks.',
    def: {
      ...BASE,
      n: 3,
      shape: 'cross',
      trapR: 140,
      pinch: 20,
      th: 12,
      spin: 3.2,
      cool: 0.35,
      shrink: 0.06,
      ballR: 13,
      grav: 400,
      kick: 700,
      maxBalls: 200,
      finale: 'pop',
      collide: false,
      palette: 'sunset',
    },
  },
  {
    id: 'trapsring',
    title: 'Fly in, multiply',
    name: 'Four-Trap Circle',
    desc: "Four half-rings in a circle sway toward each other; every entry spawns a ball in the trap's color.",
    def: {
      ...BASE,
      n: 4,
      layout: 'ring',
      shape: 'half',
      trapR: 150,
      pinch: 30,
      th: 9,
      spinMode: 'swing',
      spin: 1.2,
      rule: 'enter',
      cool: 0.3,
      colorMode: 'trap',
      ballR: 10,
      grav: 0,
      kick: 650,
      maxBalls: 300,
      finale: 'swirl',
      palette: 'rainbow',
    },
  },
  {
    id: 'trapsbounce',
    title: 'Every bounce inside triples',
    name: 'Triple Bounce',
    desc: 'Three double arcs on a vertical axis; every bounce inside splits the ball into three smaller ones.',
    def: {
      ...BASE,
      n: 3,
      layout: 'vaxis',
      shape: 'double',
      trapR: 150,
      pinch: -30,
      th: 8,
      gap: 80,
      spinMode: 'pulse',
      spin: 1.6,
      rule: 'bounce',
      split: 3,
      cool: 0.7,
      shrink: 0.1,
      ballR: 14,
      grav: 500,
      kick: 650,
      maxBalls: 300,
      finale: 'pop',
      palette: 'ice',
    },
  },
]);
