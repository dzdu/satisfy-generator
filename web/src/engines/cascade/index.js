/* Mode: cascade multiplier.
   Concentric rotating rings with gaps. A ball that passes OUTWARD through a gap multiplies (×2, ×3 or by the gate label).
   Rules that keep the count honest:
   - b.L = index of the ring the ball is inside; it only ever grows, so a ball multiplies at most once per ring.
   - Rings already passed are one-way solid walls (from outside), so balls never fall back inward and re-count.
   - Clones are spawned side by side (tangential offset 2.3r) with fanned velocities, so they separate at once.
   - Drawing is batched by colour (one path per generation colour) so 800 balls stay at 60 fps. */
import { register } from '../../core/index.js';
import { E } from './engine.js';
import { params } from './params.js';
import setup from './setup.js';
import step from './step.js';
import draw from './draw.js';
import randomize from './randomize.js';

Object.assign(E, { params, ...setup, ...step, ...draw, ...randomize });

const base = {
  mode: 'x2',
  rings: 8,
  outerR: 400,
  innerR: 95,
  th: 10,
  gap: 50,
  gaps: 2,
  shift: 18,
  spin: 1.5,
  alt: true,
  breath: 0,
  ballR: 12,
  balls: 1,
  grav: 800,
  kick: 750,
  collide: false,
  pop: false,
  labels: true,
  maxBalls: 500,
  palette: 'rainbow',
  glow: true,
  trail: '0',
};
register('cascade', E, [
  {
    id: 'cascade',
    title: 'How many balls at the end?',
    name: 'Multiplier Cascade',
    desc: 'Every ring passed doubles the ball. How many will reach the edge?',
    def: { ...base },
  },
  {
    id: 'cascadegates',
    title: 'Which gate will it hit?',
    name: 'Gates ×2 ×3',
    desc: 'Rings have different gates: ×2, ×3, +5 and empty. A new result every time.',
    def: {
      ...base,
      mode: 'gates',
      rings: 6,
      outerR: 380,
      innerR: 110,
      th: 12,
      gap: 34,
      gaps: 3,
      shift: 25,
      spin: 0.8,
      ballR: 11,
      maxBalls: 800,
      palette: 'sunset',
      trail: '0',
    },
  },
  {
    id: 'cascadetriple',
    title: 'Every ring triples the balls',
    name: 'Triple Cascade',
    desc: 'Every ring triples the balls, and the balls bump into each other.',
    def: {
      ...base,
      mode: 'x3',
      rings: 6,
      outerR: 350,
      innerR: 90,
      th: 9,
      gap: 50,
      gaps: 2,
      shift: 30,
      spin: 1.3,
      ballR: 10,
      maxBalls: 800,
      collide: true,
      palette: 'ice',
      trail: '0',
      grav: 900,
    },
  },
  {
    id: 'cascadepop',
    title: 'Rings pop behind the balls',
    name: 'Popping Cascade',
    desc: 'Breathing ×2 rings that shatter once every ball has passed.',
    def: {
      ...base,
      rings: 6,
      balls: 2,
      outerR: 390,
      innerR: 85,
      th: 14,
      gap: 54,
      gaps: 2,
      shift: 40,
      spin: 1.5,
      alt: false,
      breath: 0.08,
      ballR: 13,
      maxBalls: 300,
      pop: true,
      collide: true,
      palette: 'candy',
      trail: '0',
      grav: 700,
    },
  },
  {
    id: 'cascadespiral',
    title: 'The doubling spiral',
    name: 'Spiral Cascade',
    desc: 'Thin rings with gaps twisted into a spiral. ×2 on each.',
    def: {
      ...base,
      rings: 9,
      outerR: 410,
      innerR: 75,
      th: 6,
      gap: 40,
      gaps: 3,
      shift: 14,
      spin: 0.9,
      alt: false,
      ballR: 9,
      maxBalls: 600,
      palette: 'lime',
      trail: '0',
      grav: 600,
      kick: 650,
    },
  },
]);
