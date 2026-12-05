/* Mode: laser battle.
   Fighters bounce in the arena, each firing a fan of rotating lasers. Lasers STACK:
   (a) a fighter gains beams over the fight (wall hits / hits dealt / kills / time / pickups);
   (b) damage from every beam that touches a target adds up (optionally beams pierce through).
   Variants: free-for-all, two teams, territory painting. */
import { register } from '../../core/index.js';
import { E } from './engine.js';
import { params } from './params.js';
import setup from './setup.js';
import step from './step.js';
import draw from './draw.js';
import './randomize.js';

Object.assign(E, { params, ...setup, ...step, ...draw });

const base = {
  mode: 'ffa',
  n: 3,
  fR: 30,
  speed: 450,
  beamSpin: 1.2,
  dps: 7,
  beams0: 1,
  stack: 'wall',
  every: 1,
  cap: 24,
  layout: 'fan',
  fan: 4,
  pierce: false,
  esc: 1,
  paintT: 30,
  sweep: true,
  palette: 'rainbow',
  trail: '0',
};
register('lasers', E, [
  {
    id: 'lasers',
    title: 'Every wall hit adds a laser',
    name: 'Laser Battle',
    desc: 'Balls with spinning lasers gain a beam with every wall hit. Only one survives.',
    def: { ...base },
  },
  {
    id: 'lasersabsorb',
    title: 'The winner takes all the beams',
    name: 'Lasers: Absorb',
    desc: 'Six fighters. Kill someone and take all their beams. By the end the leader is a star of lasers.',
    def: {
      ...base,
      n: 6,
      fR: 28,
      speed: 420,
      beams0: 2,
      stack: 'kill',
      layout: 'even',
      dps: 12,
      beamSpin: 1,
      esc: 1.2,
    },
  },
  {
    id: 'lasersteams',
    title: 'Red vs. blue',
    name: 'Lasers: Teams',
    desc: 'Two teams of three; beams pass through allies and pierce enemies. Arena power-ups add beams.',
    def: {
      ...base,
      mode: 'teams',
      n: 6,
      fR: 28,
      speed: 420,
      beams0: 1,
      stack: 'pickup',
      every: 2,
      layout: 'fan',
      fan: 6,
      pierce: true,
      dps: 6,
      esc: 1,
    },
  },
  {
    id: 'laserspaint',
    title: 'Whose color takes the arena?',
    name: 'Lasers: Territory',
    desc: "Beams paint the arena floor in each fighter's color. After 30 seconds, the biggest area wins.",
    def: {
      ...base,
      mode: 'paint',
      n: 4,
      fR: 26,
      speed: 380,
      beams0: 2,
      stack: 'time',
      every: 3,
      cap: 16,
      layout: 'fan',
      fan: 5,
      beamSpin: 1.4,
      paintT: 30,
      sweep: false,
    },
  },
  {
    id: 'lasersloot',
    title: 'Collect beams, shoot more',
    name: 'Lasers: Power-ups',
    desc: 'Power-ups spawn on the arena, each giving a fighter one more beam in a random direction.',
    def: { ...base, n: 4, fR: 30, speed: 520, stack: 'pickup', every: 1, layout: 'random', dps: 8, beamSpin: 0.9 },
  },
]);
