/**
 * The only source of randomness in lubu: a seeded PRNG (mulberry32). Code
 * receives an `Rng`, so the same seed always gives the same choices.
 */
export interface Rng {
  /** The seed this generator started from, for reproducing a run. */
  readonly seed: number;
  /** A float in [0, 1). */
  next(): number;
  /** An integer in [lo, hi], both inclusive. */
  int(lo: number, hi: number): number;
}

export function seededRng(seed: number): Rng {
  if (!Number.isInteger(seed)) throw new RangeError(`seed must be an integer, got ${seed}`);
  let state = seed >>> 0;
  const next = (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    seed,
    next,
    int: (lo, hi) => {
      if (!Number.isInteger(lo) || !Number.isInteger(hi) || lo > hi) {
        throw new RangeError(`bad range [${lo}, ${hi}]`);
      }
      return lo + Math.floor(next() * (hi - lo + 1));
    },
  };
}

/** A fresh seed from the system, for the CLI entry point only. */
export function systemSeed(): number {
  return Math.floor(Math.random() * 2 ** 32);
}
