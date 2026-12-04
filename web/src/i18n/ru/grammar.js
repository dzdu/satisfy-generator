/* Russian strings that need grammar: plural forms and colour adjectives in two forms. */

/** Russian plural: 1 шарик, 2 шарика, 5 шариков. */
export function plural(n, one, few, many) {
  const d = n % 10;
  const h = n % 100;
  if (d === 1 && h !== 11) return one;
  if (d >= 2 && d <= 4 && (h < 10 || h >= 20)) return few;
  return many;
}

const COLORS = [
  ['red', 'красный', 'красные'],
  ['orange', 'оранжевый', 'оранжевые'],
  ['yellow', 'жёлтый', 'жёлтые'],
  ['lime', 'салатовый', 'салатовые'],
  ['green', 'зелёный', 'зелёные'],
  ['teal', 'бирюзовый', 'бирюзовые'],
  ['sky blue', 'голубой', 'голубые'],
  ['blue', 'синий', 'синие'],
  ['purple', 'фиолетовый', 'фиолетовые'],
  ['pink', 'розовый', 'розовые'],
  ['white', 'белый', 'белые'],
];

const grammar = {
  'Total: {n} balls': (v) => `Итого: {n} ${plural(Number(v.n), 'шарик', 'шарика', 'шариков')}`,
};
// colour words carry a context suffix: |m = masculine singular, |pl = plural
for (const [en, m, pl] of COLORS) {
  grammar[`${en}|m`] = m;
  grammar[`${en}|pl`] = pl;
}

export default grammar;
