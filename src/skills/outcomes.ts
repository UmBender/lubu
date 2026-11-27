// One outcome per problem from its attempts (T09 note, "Resultado de cada
// problema"; ADR-T09-1).

export interface AttemptFact {
  problemId: string;
  verdict: string;
  submittedAt: string | null;
  precision: string | null;
}

export interface ProblemOutcome {
  problemId: string;
  solved: boolean;
  /** The solve date, or the last failure of an unsolved problem; null if undated. */
  date: string | null;
  /** Failures before the AC (solved) or all failures (unsolved). */
  failures: number;
}

/** One outcome per problem with a counted verdict, sorted by problem id. */
export function problemOutcomes(_attempts: readonly AttemptFact[]): ProblemOutcome[] {
  throw new Error("todo");
}
