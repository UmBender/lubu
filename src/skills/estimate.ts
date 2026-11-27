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

export function solveProbability(_skill: number, _difficulty: number): number {
  throw new Error("todo");
}

export function recencyWeight(_date: string | null, _nowMs: number): number {
  throw new Error("todo");
}

export function estimateSkill(_observations: readonly Observation[], _prior: Prior): Estimate {
  throw new Error("todo");
}
