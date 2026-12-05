import { clamp } from './math.js';

/* Colour palettes: name → [label, t∈[0,1] → css colour]. */
export const PAL = {
  sunset: ['Sunset', (t) => `hsl(${8 + t * 42},100%,${54 + t * 6}%)`],
  rainbow: ['Rainbow', (t) => `hsl(${t * 320},95%,60%)`],
  lime: ['Lime', (t) => `hsl(${72 + t * 80},95%,55%)`],
  ice: ['Ice', (t) => `hsl(${180 + t * 80},90%,62%)`],
  candy: ['Candy', (t) => `hsl(${290 + t * 75},90%,64%)`],
  mono: ['White', (t) => `hsl(40,25%,${94 - t * 32}%)`],
};

/** Options for a palette <select>. */
export const palOpts = Object.entries(PAL).map(([k, v]) => [k, v[0]]);

export const pal = (k, t) => (PAL[k] || PAL.rainbow)[1](clamp(t, 0, 1));
