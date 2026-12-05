/* Persistent UI state: the open scene, per-scene parameters and global settings (localStorage). */
import { C_, ENG, R_, S_, cardById, clamp } from '../core/index.js';

const STORAGE_KEY = 'zlp3';
const TITLE_MAX = 80;

/** Global settings shown under "General settings". */
export const GPARAMS = [
  R_('speed', 'Simulation speed', 0.25, 3, 0.05),
  { k: 'title', l: 'Custom title (no text by default)', t: 't' },
  C_('counter', 'Counter at the bottom'),
  C_('sound', 'Sound'),
  C_('auto', 'Auto-restart'),
  S_('bg', 'Background', [
    ['dark', 'Dark'],
    ['black', 'Black'],
    ['violet', 'Violet haze'],
    ['teal', 'Sea haze'],
  ]),
];
const GDEF = { speed: 1, title: '', counter: false, sound: true, auto: true, bg: 'dark' };

/** Mode filter labels (engine id → English label). */
export const MODE_NAMES = {
  escape: 'Rings',
  cascade: 'Cascade',
  traps: 'Traps',
  multipliers: 'Multipliers',
  glass: 'Glass',
  shaft: 'Shaft',
  smash: 'Smash',
  lasers: 'Lasers',
  grow: 'Grow',
  sand: 'Sand',
  domino: 'Dominoes',
  pendulum: 'Pendulums',
  maze: 'Maze',
  strings: 'String art',
};

/** cur: open card id; P: card id → saved params; G: global settings. */
export const state = { cur: 'escape', P: {}, G: { ...GDEF } };

/** Copies the values of `src` that fit the schema `defs` into `out` (clamped, known options only). */
export function cleanValues(defs, src, out = {}) {
  for (const d of defs) {
    if (!src || !(d.k in src)) continue;
    const v = src[d.k];
    if (d.t === 'r' && typeof v === 'number' && Number.isFinite(v)) out[d.k] = clamp(v, d.min, d.max);
    else if (d.t === 's' && d.o.some((o) => String(o[0]) === String(v))) out[d.k] = v;
    else if (d.t === 'c') out[d.k] = !!v;
    else if (d.t === 't' && typeof v === 'string') out[d.k] = v.slice(0, TITLE_MAX);
  }
  return out;
}

export function load() {
  try {
    const s = JSON.parse(globalThis.localStorage?.getItem(STORAGE_KEY) || 'null');
    if (!s || typeof s.P !== 'object') return;
    state.cur = typeof s.cur === 'string' ? s.cur : state.cur;
    state.P = s.P;
    state.G = cleanValues(GPARAMS, s.G, { ...GDEF });
  } catch {
    // corrupt or blocked storage: start with defaults
  }
}

export function save() {
  try {
    globalThis.localStorage?.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // storage full or blocked: settings simply are not remembered
  }
}

/** Card defaults with the saved values that still fit the engine's schema on top. */
export function params(id) {
  const card = cardById(id);
  return cleanValues(ENG[card.eng].params, state.P[card.id], { ...card.def });
}
