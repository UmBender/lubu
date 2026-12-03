/**
 * The only source of time in lubu. Everything else receives a `Clock`, so
 * tests pin time with `fixedClock` or `manualClock` (AGENTS.md, "Determinismo").
 */
export interface Clock {
  /** Milliseconds since the Unix epoch. */
  now(): number;
}

/** The real wall clock, for the CLI entry point only. */
export const systemClock: Clock = { now: () => Date.now() };

/** A clock stopped at `epochMs`. */
export function fixedClock(epochMs: number): Clock {
  return { now: () => epochMs };
}

/** A clock that moves only when the test calls `advance`. */
export interface ManualClock extends Clock {
  advance(ms: number): void;
}

export function manualClock(startMs: number): ManualClock {
  let current = startMs;
  return {
    now: () => current,
    advance: (ms) => {
      if (!Number.isFinite(ms) || ms < 0) throw new RangeError(`cannot advance by ${ms} ms`);
      current += ms;
    },
  };
}

/** `YYYY-MM-DD` of an instant in the local time zone. */
export function localDate(ms: number): string {
  const at = new Date(ms);
  const two = (n: number): string => String(n).padStart(2, "0");
  return `${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())}`;
}

/** ISO 8601 (UTC) of the clock's current time. */
export function isoNow(clock: Clock): string {
  return new Date(clock.now()).toISOString();
}
