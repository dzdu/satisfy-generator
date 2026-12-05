/* shaft: the Random button. */
import { palOpts } from '../../core/index.js';

export default {
  randomize(card, rng) {
    const pick = (a) => a[Math.floor(rng() * a.length)],
      ri = (a, b) => Math.round(a + (b - a) * rng()),
      rf = (a, b, s) => +(Math.round((a + (b - a) * rng()) / s) * s).toFixed(2);
    const p = { ...card.def };
    p.palette = pick(palOpts.map((o) => o[0]));
    p.shape = pick(['circle', 'tri', 'square', 'star', 'mix', 'mix']);
    p.spike = pick(['tri', 'tri', 'round', 'teeth', 'saw']);
    p.stagger = rng() < 0.4;
    p.teeth = ri(3, 9);
    p.width = rf(440, 820, 5);
    p.len = rf(760, 1150, 10);
    p.ballR = ri(13, 28);
    p.depth = rf(50, 170, 2);
    p.exitW = rf(90, 180, 2);
    p.bounce = rf(0.55, 0.95, 0.01);
    p.grav = rf(900, 2200, 10);
    p.spawn = rng() < 0.8 ? 2 : 3;
    p.start = ri(1, 3);
    p.maxObj = rf(40, 140, 5);
    p.collide = rng() < 0.85;
    p.trail = pick(['0', '0', '10']);
    p.wallMove = 'static';
    p.obst = 'none';
    p.medium = 'air';
    p.exits = 1;
    p.exitMode = 'same';
    if (rng() < 0.25) p.wallMove = pick(['breathe', 'sway']);
    if (rng() < 0.25) p.obst = pick(['bars', 'bumpers']);
    if (card.id === 'shaftwater') {
      p.medium = 'water';
      p.spike = pick(['round', 'round', 'tri', 'saw']);
      p.maxObj = rf(30, 90, 5);
      p.bounce = rf(0.5, 0.9, 0.01);
    }
    if (card.id === 'shaftspin') {
      p.obst = 'bars';
      p.width = rf(640, 880, 5);
      p.ballR = ri(12, 20);
      p.depth = rf(40, 110, 2);
      p.teeth = ri(4, 9);
      if (rng() < 0.5) p.wallMove = pick(['breathe', 'sway']);
    }
    if (card.id === 'shaftmulti') {
      p.exits = ri(2, 3);
      p.exitMode = 'mixed';
      p.width = rf(700, 900, 5);
      p.ballR = ri(12, 20);
      p.exitW = rf(80, 120, 2);
      p.spawn = 2;
      p.maxObj = rf(80, 200, 10);
      if (rng() < 0.5) p.obst = 'bumpers';
    }
    if (p.obst === 'bars' && p.width < 600) p.width = rf(600, 800, 5);
    return p;
  },
};
