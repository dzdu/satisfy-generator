/* Seeded randomness. Engines call rnd()/rr(); the simulation runner swaps in the sim's own generator
   while it runs, so every run is reproducible from its seed. */

/** mulberry32: a tiny, fast, seedable PRNG returning numbers in [0, 1). */
export function mulberry(seed) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

let current = Math.random;

/** Installs `gen` as the active generator and returns the previous one. */
export function useRng(gen) {
  const prev = current;
  current = gen;
  return prev;
}

export const rnd = () => current();
export const rr = (a, b) => a + (b - a) * current();
