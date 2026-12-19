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

/** Verdicts that count against me; CE and UNKNOWN count for nothing. */
export const FAILURES: ReadonlySet<string> = new Set(["WA", "TLE", "MLE", "RE", "PE"]);
const PRECISION_RANK: Record<string, number> = { exact: 0, day: 1, "upper-bound": 2 };

const time = (date: string | null): number | null => {
  if (date === null) return null;
  const ms = Date.parse(date);
  return Number.isNaN(ms) ? null : ms;
};

/** Lower is more reliable: precision first, then undated last. */
function rank(a: AttemptFact): number {
  if (time(a.submittedAt) === null) return 4;
  return PRECISION_RANK[a.precision ?? ""] ?? 3;
}

/** The AC with the most reliable date; the earliest among equals. */
function bestAc(acs: readonly AttemptFact[]): AttemptFact {
  return acs.reduce((best, a) => {
    const [ra, rb] = [rank(a), rank(best)];
    if (ra !== rb) return ra < rb ? a : best;
    const [ta, tb] = [time(a.submittedAt), time(best.submittedAt)];
    return ta !== null && tb !== null && ta < tb ? a : best;
  });
}

function outcomeOf(problemId: string, attempts: readonly AttemptFact[]): ProblemOutcome | null {
  const acs = attempts.filter((a) => a.verdict === "AC");
  const fails = attempts.filter((a) => FAILURES.has(a.verdict));
  if (acs.length > 0) {
    const solve = bestAc(acs);
    const solvedAt = time(solve.submittedAt);
    const before = fails.filter((f) => {
      const t = time(f.submittedAt);
      return t === null || solvedAt === null || t <= solvedAt;
    });
    const date = solvedAt === null ? null : solve.submittedAt;
    return { problemId, solved: true, date, failures: before.length };
  }
  if (fails.length === 0) return null;
  let last: AttemptFact | null = null;
  for (const f of fails) {
    const t = time(f.submittedAt);
    if (t !== null && (last === null || t > (time(last.submittedAt) ?? -Infinity))) last = f;
  }
  return { problemId, solved: false, date: last?.submittedAt ?? null, failures: fails.length };
}

/** One outcome per problem with a counted verdict, sorted by problem id. */
export function problemOutcomes(attempts: readonly AttemptFact[]): ProblemOutcome[] {
  const byProblem = new Map<string, AttemptFact[]>();
  for (const a of attempts) {
    const list = byProblem.get(a.problemId);
    if (list === undefined) byProblem.set(a.problemId, [a]);
    else list.push(a);
  }
  const outcomes: ProblemOutcome[] = [];
  for (const id of [...byProblem.keys()].sort()) {
    const outcome = outcomeOf(id, byProblem.get(id) ?? []);
    if (outcome !== null) outcomes.push(outcome);
  }
  return outcomes;
}
