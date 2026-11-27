import { HALF_LIFE_DAYS, UNDATED_RECENCY } from "./params.ts";

// MAP estimate of a skill on the Codeforces logistic scale (ADR-T09-1).

export interface Observation {
  difficulty: number;
  outcome: 0 | 1;
  weight: number;
}

export interface Prior {
  mean: number;
  sd: number;
}

export interface Estimate {
  value: number;
  uncertainty: number;
}

const DAY_MS = 86_400_000;
/** Logistic scale of the Codeforces rating: 400 points = a factor of 10. */
const SCALE = 400 / Math.LN10;

export function solveProbability(skill: number, difficulty: number): number {
  return 1 / (1 + 10 ** ((difficulty - skill) / 400));
}

export function recencyWeight(date: string | null, nowMs: number): number {
  const ms = date === null ? NaN : Date.parse(date);
  if (Number.isNaN(ms)) return UNDATED_RECENCY;
  const ageDays = (nowMs - ms) / DAY_MS;
  return ageDays <= 0 ? 1 : 2 ** (-ageDays / HALF_LIFE_DAYS);
}

/**
 * The root of the log-posterior's derivative, which falls strictly in s:
 * Newton steps inside a shrinking bracket, with a bisection whenever a
 * step leaves the bracket or fails to halve the step before last, so the
 * bracket at least halves every two iterations (Numerical Recipes'
 * rtsafe).
 */
export function estimateSkill(observations: readonly Observation[], prior: Prior): Estimate {
  const obs = observations.filter((o) => o.weight > 0);
  if (obs.length === 0) return { value: prior.mean, uncertainty: prior.sd };
  const precision = 1 / prior.sd ** 2;
  const slopeAndCurvature = (s: number): [number, number] => {
    let g = -(s - prior.mean) * precision;
    let h = -precision;
    for (const o of obs) {
      const p = solveProbability(s, o.difficulty);
      g += (o.weight * (o.outcome - p)) / SCALE;
      h -= (o.weight * p * (1 - p)) / SCALE ** 2;
    }
    return [g, h];
  };
  // Outside this bracket the prior term outweighs every observation.
  const reach = (prior.sd ** 2 * obs.reduce((t, o) => t + o.weight, 0)) / SCALE + 1;
  let lo = prior.mean - reach;
  let hi = prior.mean + reach;
  let s = prior.mean;
  let lastStep = hi - lo;
  let stepBefore = lastStep;
  for (let i = 0; i < 200; i++) {
    const [g, h] = slopeAndCurvature(s);
    if (g === 0) break;
    if (g > 0) lo = s;
    else hi = s;
    let next = s - g / h;
    if (!(next > lo && next < hi) || Math.abs(next - s) > stepBefore / 2) next = (lo + hi) / 2;
    stepBefore = lastStep;
    lastStep = Math.abs(next - s);
    s = next;
    if (lastStep < 1e-10 || hi - lo < 1e-10) break;
  }
  const [, h] = slopeAndCurvature(s);
  return { value: s, uncertainty: 1 / Math.sqrt(-h) };
}
