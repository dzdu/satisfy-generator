/* Canvas geometry and small math helpers shared by every engine. */
export const W = 1080;
export const H = 1920;
export const CX = 540;
export const CY = 1010;
export const TAU = Math.PI * 2;
export const D = Math.PI / 180;
/** Radius of the standard circular arena. */
export const ARENA = 470;

/** Wraps an angle to [-π, π). */
export const wrap = (a) => {
  let r = (a + Math.PI) % TAU;
  if (r < 0) r += TAU;
  return r - Math.PI;
};

export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
