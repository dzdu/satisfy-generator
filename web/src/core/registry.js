/* Engines register themselves here together with their cards (the scenes shown in the UI). */

/** Engine id → engine. */
export const ENG = {};
/** All cards in registration order; each card gets `eng` = its engine id. */
export const CARDS = [];

export function register(id, eng, cards) {
  ENG[id] = eng;
  for (const c of cards) {
    c.eng = id;
    CARDS.push(c);
  }
}

/** The card with this id, or the first card. */
export const cardById = (id) => CARDS.find((c) => c.id === id) || CARDS[0];
