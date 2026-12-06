/* Persistent UI state: the open scene, per-scene parameters and global settings (localStorage). */
import { CARDS, C_, ENG, R_, S_, cardById, clamp } from '../core/index.js';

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
  race: 'Marble race',
};

/** cur: open card id; P: card id → saved params (a Map, so ids from the URL or storage never touch object
    prototypes); G: global settings. */
export const state = { cur: 'escape', P: new Map(), G: { ...GDEF } };

const isCardId = (id) => typeof id === 'string' && CARDS.some((c) => c.id === id);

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
    if (isCardId(s.cur)) state.cur = s.cur;
    state.P = new Map(
      Object.entries(s.P).filter(([id, v]) => isCardId(id) && v !== null && typeof v === 'object' && !Array.isArray(v)),
    );
    state.G = cleanValues(GPARAMS, s.G, { ...GDEF });
  } catch {
    // corrupt or blocked storage: start with defaults
  }
}

export function save() {
  try {
    globalThis.localStorage?.setItem(STORAGE_KEY, JSON.stringify({ ...state, P: Object.fromEntries(state.P) }));
  } catch {
    // storage full or blocked: settings simply are not remembered
  }
}

/** Card defaults with the saved values that still fit the engine's schema on top. */
export function params(id) {
  const card = cardById(id);
  return cleanValues(ENG[card.eng].params, state.P.get(card.id), { ...card.def });
}
