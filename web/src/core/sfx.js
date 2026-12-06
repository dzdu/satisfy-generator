/* Sound hook: engines call sfx(i, vol, who) through the sim; the app installs the real synth. `who` is the index of
   the ball that made the sound, for scenes whose balls can carry the user's own sound. */
let impl = () => {};

export const sfx = (i, vol, who) => impl(i, vol, who);

export function setSfx(fn) {
  impl = fn;
}
