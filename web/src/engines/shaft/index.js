/* Mode: shaft with spikes.
   A vertical shaft with spiked walls; shapes fall / float between the spikes. Every shape that leaves through
   an exit at the bottom spawns N new shapes at the top (N = exit multiplier) until the total cap is reached.
   Physics: rigid bodies (position, velocity, angle, angular velocity) with polygon-aware contacts:
   - wall faces vs the body's support point (exact for convex & star shapes against flat walls);
   - wall vertices (spike tips) vs the body's radial boundary;
   - body vs body via radial boundary distance along the centre line.
   Sub-stepping keeps per-substep motion below the body's inner radius (no tunnelling), and a point-in-polygon
   safety net puts a body back to its last valid position if anything ever pushed its centre out of the shaft. */
import { register } from '../../core/index.js';
import { E } from './engine.js';
import { params } from './params.js';
import setup from './setup.js';
import bodies from './bodies.js';
import step from './step.js';
import draw from './draw.js';
import randomize from './randomize.js';

Object.assign(E, { params, ...setup, ...bodies, ...step, ...draw, ...randomize });

const BASE = {
  teeth: 6,
  depth: 110,
  spike: 'tri',
  stagger: false,
  wallMove: 'static',
  obst: 'none',
  width: 560,
  len: 1000,
  exits: 1,
  exitMode: 'same',
  exitW: 120,
  spawn: 2,
  start: 1,
  maxObj: 100,
  ballR: 22,
  shape: 'mix',
  medium: 'air',
  grav: 1300,
  bounce: 0.8,
  collide: true,
  trail: '0',
  palette: 'rainbow',
};
register('shaft', E, [
  {
    id: 'shaft',
    title: 'Will they all reach the exit?',
    name: 'Spike Shaft',
    desc: 'Shapes fall between spikes; each exit spawns two new ones at the top.',
    def: { ...BASE },
  },
  {
    id: 'shaftwater',
    title: 'How many will swim out?',
    name: 'Underwater Shaft',
    desc: 'Shapes drift slowly between round spikes as the current sways them side to side.',
    def: {
      ...BASE,
      medium: 'water',
      spike: 'round',
      stagger: true,
      teeth: 5,
      depth: 120,
      width: 600,
      ballR: 20,
      bounce: 0.7,
      grav: 1400,
      maxObj: 60,
      start: 3,
      palette: 'ice',
    },
  },
  {
    id: 'shaftspin',
    title: 'Can they slip past the spinners?',
    name: 'Spinner Shaft',
    desc: 'Spinning bars knock shapes around while toothed walls slowly close in.',
    def: {
      ...BASE,
      obst: 'bars',
      spike: 'teeth',
      wallMove: 'breathe',
      width: 780,
      depth: 70,
      teeth: 7,
      ballR: 15,
      shape: 'square',
      maxObj: 120,
      exitW: 110,
      palette: 'sunset',
      grav: 1500,
    },
  },
  {
    id: 'shaftmulti',
    title: 'Which exit multiplies more?',
    name: 'Three-Exit Shaft',
    desc: 'Three exits with ×1, ×2 and ×3 multipliers, bumpers inside and saw-tooth walls.',
    def: {
      ...BASE,
      exits: 3,
      exitMode: 'mixed',
      obst: 'bumpers',
      spike: 'saw',
      stagger: true,
      width: 860,
      depth: 90,
      teeth: 6,
      ballR: 18,
      start: 3,
      shape: 'star',
      maxObj: 200,
      exitW: 100,
      palette: 'candy',
      bounce: 0.75,
    },
  },
]);
