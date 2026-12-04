/* Sound hook: engines call sfx(i, vol) through the sim; the app installs the real synth. */
let impl = () => {};

export const sfx = (i, vol) => impl(i, vol);

export function setSfx(fn) {
  impl = fn;
}
