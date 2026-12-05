/* Parameter schema builders. Labels are English source strings, translated by the UI. */

/** Range slider. */
export const R_ = (k, l, min, max, s) => ({ k, l, t: 'r', min, max, s });
/** Select: o = [[value, label], ...]. */
export const S_ = (k, l, o) => ({ k, l, t: 's', o });
/** Checkbox. */
export const C_ = (k, l) => ({ k, l, t: 'c' });

export const TRAIL = S_('trail', 'Ball trail', [
  ['0', 'None'],
  ['10', 'Short'],
  ['36', 'Long'],
]);
