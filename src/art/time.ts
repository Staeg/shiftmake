/** Small helpers for animation as a pure function of time. */
export const clamp = (v: number, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const ease = (t: number) => t * t * (3 - 2 * t);
/** Progress through the window [from, to], eased. */
export const span = (p: number, from: number, to: number) => ease(clamp((p - from) / (to - from)));

/** The moment in an attack when it connects. */
export const IMPACT = 0.46;
