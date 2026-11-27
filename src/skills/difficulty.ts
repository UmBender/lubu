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

export type DifficultySource = "cf-rating" | "atcoder" | "cses-estimate";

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

export function clampRating(_rating: number): number {
  throw new Error("todo");
}

export function atcoderToCf(_difficulty: number): number {
  throw new Error("todo");
}

export function fitLogSolves(_points: readonly SolvePoint[]): LogFit | null {
  throw new Error("todo");
}

/** Drop-off shift of each CSES section (0 for the section with the most solvers). */
export function csesShifts(_tasks: readonly CsesTaskStat[], _fit: LogFit): Map<string, number> {
  throw new Error("todo");
}

export function csesRatings(_tasks: readonly CsesTaskStat[], _fit: LogFit): Map<string, number> {
  throw new Error("todo");
}

export function problemDifficulty(
  _problem: ProblemScale,
  _cses: ReadonlyMap<string, number>,
): Difficulty | null {
  throw new Error("todo");
}
