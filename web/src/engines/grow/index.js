/* Mode: grow.
   Balls bounce inside a container and keep GROWING. Overlaps are resolved with mass-weighted
   position-based relaxation (several passes over a per-step pair list); a ball that is squeezed
   stops growing, so the pack fills the space without explosions. When the fill target is reached
   (or growth stalls) the pack is "jammed": a tense moment of wobbling, then the container collapses
   (implode-and-burst / glass shatter / bubble pop / splits open and everything falls) and all balls
   fly off screen. One run = one grow -> jam -> collapse story; then the container re-forms (loop).
   No text is drawn on the canvas; the fill indicator is a progress stroke along the outline. */
import { CX, CY, register } from '../../core/index.js';
import { E } from './engine.js';
import { params } from './params.js';
import setup from './setup.js';
import step from './step.js';
import draw from './draw.js';
import './randomize.js';

Object.assign(E, { params, ...setup, ...step, ...draw });

E.sdf = (S, x, y) => S.box.f(x - CX, y - CY);

const base = {
  shape: 'circle',
  n: 70,
  spawn: 'all',
  sizes: 'random',
  curve: 'linear',
  time: 16,
  fill: 0.8,
  speed: 300,
  jamT: 1.8,
  collapse: 'implode',
  palette: 'rainbow',
  color: 'rand',
  ring: true,
  trail: '10',
};
register('grow', E, [
  {
    id: 'grow',
    title: 'They grow until they explode',
    name: 'Grow: Blast',
    desc: 'Balls grow until they fill the circle, then everything collapses to a point and explodes.',
    def: { ...base },
  },
  {
    id: 'growheart',
    title: 'The heart fills to the brim',
    name: 'Grow: Heart',
    desc: "Balls appear one by one and grow inside a heart, changing color with size. When it's full, the heart pops like a bubble.",
    def: {
      ...base,
      shape: 'heart',
      spawn: 'stream',
      n: 110,
      sizes: 'random',
      color: 'size',
      palette: 'candy',
      collapse: 'pop',
      time: 18,
      fill: 0.8,
    },
  },
  {
    id: 'growglass',
    title: "The glass won't hold",
    name: 'Grow: Glass',
    desc: 'A hexagonal flask with accelerating growth. At peak pressure the glass shatters.',
    def: {
      ...base,
      shape: 'hex',
      n: 140,
      curve: 'accel',
      palette: 'ice',
      collapse: 'shatter',
      time: 15,
      fill: 0.8,
      jamT: 2.2,
    },
  },
  {
    id: 'growpulse',
    title: 'Growing to the beat',
    name: 'Grow: Pulse',
    desc: 'A square where color means size. Balls grow in heartbeat pulses, then the box opens and everything spills out.',
    def: {
      ...base,
      shape: 'square',
      n: 60,
      sizes: 'group',
      curve: 'pulse',
      palette: 'sunset',
      collapse: 'fall',
      time: 16,
      fill: 0.82,
      speed: 240,
    },
  },
]);
