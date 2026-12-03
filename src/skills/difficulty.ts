import {
  ATCODER_SLOPE_ABOVE,
  ATCODER_TO_CF,
  CSES_DROP_OFF,
  CSES_OFFSET,
  RATING_MAX,
  RATING_MIN,
  RELIABILITY,
} from "./params.ts";

// Difficulty of a problem on the Codeforces rating scale (ADR-T09-1).

export interface LogFit {
  a: number;
  b: number;
  residualSd: number;
  n: number;
}

export interface SolvePoint {
  rating: number;
  solved: number;
}

export interface CsesTaskStat {
  code: string;
  category: string;
  solved: number;
}

export type DifficultySource = "cf-rating" | "atcoder" | "cses-estimate" | "agent-estimate";

export interface Difficulty {
  rating: number;
  reliability: number;
  source: DifficultySource;
}

export interface ProblemScale {
  site: string;
  code: string;
  difficulty: number | null;
  difficultyScale: string | null;
}

export function clampRating(rating: number): number {
  return Math.min(RATING_MAX, Math.max(RATING_MIN, rating));
}

/** Linear between the points of ATCODER_TO_CF, rounded to a whole rating. */
export function atcoderToCf(difficulty: number): number {
  let [px, py] = ATCODER_TO_CF[0] ?? [0, RATING_MIN];
  if (difficulty <= px) return py;
  for (const [x, y] of ATCODER_TO_CF.slice(1)) {
    if (difficulty <= x) return Math.round(py + ((y - py) * (difficulty - px)) / (x - px));
    [px, py] = [x, y];
  }
  return Math.round(py + ATCODER_SLOPE_ABOVE * (difficulty - px));
}

/** Least squares of rating on ln(solved); null without two distinct solve counts. */
export function fitLogSolves(points: readonly SolvePoint[]): LogFit | null {
  const usable = points.filter((p) => p.solved >= 1);
  const xs = usable.map((p) => Math.log(p.solved));
  const n = usable.length;
  if (new Set(xs).size < 2) return null;
  const mx = xs.reduce((s, x) => s + x, 0) / n;
  const my = usable.reduce((s, p) => s + p.rating, 0) / n;
  let sxy = 0;
  let sxx = 0;
  usable.forEach((p, i) => {
    const dx = (xs[i] ?? 0) - mx;
    sxy += dx * (p.rating - my);
    sxx += dx * dx;
  });
  const b = sxy / sxx;
  const a = my - b * mx;
  const sse = usable.reduce((s, p, i) => s + (p.rating - a - b * (xs[i] ?? 0)) ** 2, 0);
  return { a, b, residualSd: Math.sqrt(sse / n), n };
}

/**
 * Drop-off shift of each CSES section: fewer users reach the later
 * sections, so their solver counts understate how easy a task is. Half of
 * it is corrected; 0 for the section with the most solvers.
 */
export function csesShifts(tasks: readonly CsesTaskStat[], fit: LogFit): Map<string, number> {
  const tops = new Map<string, number>();
  for (const t of tasks) {
    if (t.solved < 1) continue;
    tops.set(t.category, Math.max(tops.get(t.category) ?? 0, t.solved));
  }
  const top = Math.max(0, ...tops.values());
  // `+ 0` turns the -0 of the top section into 0.
  return new Map(
    [...tops].map(([category, t]) => [category, CSES_DROP_OFF * fit.b * Math.log(top / t) + 0]),
  );
}

/** Task code → estimated rating, for tasks somebody solved. */
export function csesRatings(tasks: readonly CsesTaskStat[], fit: LogFit): Map<string, number> {
  const shifts = csesShifts(tasks, fit);
  const ratings = new Map<string, number>();
  for (const t of tasks) {
    if (t.solved < 1) continue;
    const shift = shifts.get(t.category) ?? 0;
    const raw = fit.a + fit.b * Math.log(t.solved) + CSES_OFFSET + shift;
    ratings.set(t.code, Math.round(clampRating(raw)));
  }
  return ratings;
}

export function problemDifficulty(
  problem: ProblemScale,
  cses: ReadonlyMap<string, number>,
  agentEstimates: ReadonlyMap<string, number> = new Map(),
): Difficulty | null {
  const { difficulty, difficultyScale } = problem;
  if (difficulty !== null && difficultyScale === "cf-rating") {
    return {
      rating: clampRating(difficulty),
      reliability: RELIABILITY["cf-rating"],
      source: "cf-rating",
    };
  }
  if (difficulty !== null && difficultyScale === "atcoder-difficulty") {
    return {
      rating: clampRating(atcoderToCf(difficulty)),
      reliability: RELIABILITY.atcoder,
      source: "atcoder",
    };
  }
  const estimated = problem.site === "cses" ? cses.get(problem.code) : undefined;
  if (estimated !== undefined) {
    return {
      rating: estimated,
      reliability: RELIABILITY["cses-estimate"],
      source: "cses-estimate",
    };
  }
  const agentRating =
    RELIABILITY["agent-estimate"] > 0
      ? agentEstimates.get(`${problem.site}:${problem.code}`)
      : undefined;
  if (agentRating === undefined) return null;
  return {
    rating: clampRating(agentRating),
    reliability: RELIABILITY["agent-estimate"],
    source: "agent-estimate",
  };
}
