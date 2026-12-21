import { SLOW_MIN_PEERS, SLOW_PEER_WINDOW, SLOW_PERCENTILE } from "./types.ts";

// Solves that took long for my own pace, measured inside contests (ADR-T10-2).

const MINUTE_MS = 60_000;

export interface SlowAttemptFact {
  problemId: string;
  participationId: number | null;
  verdict: string;
  submittedAt: string | null;
  precision: string | null;
}

export interface SlowParticipationFact {
  id: number;
  mode: string;
  startedAt: string | null;
}

export interface SlowSolve {
  minutes: number;
  /** The percentile of the peer times that this solve exceeded. */
  thresholdMinutes: number;
}

export interface SolvePace extends SlowSolve {
  slow: boolean;
}

export interface SlowInput {
  attempts: readonly SlowAttemptFact[];
  participations: readonly SlowParticipationFact[];
  /** CF-scale rating per problem id; problems without one are not measured. */
  ratings: ReadonlyMap<string, number>;
}

interface Ac {
  problemId: string;
  participationId: number | null;
  ms: number;
  exact: boolean;
}

interface Measure {
  problemId: string;
  rating: number;
  minutes: number;
}

function datedAcs(attempts: readonly SlowAttemptFact[]): Ac[] {
  return attempts
    .flatMap((a) => {
      const ms = a.submittedAt === null ? Number.NaN : Date.parse(a.submittedAt);
      if (a.verdict !== "AC" || Number.isNaN(ms)) return [];
      return [
        {
          problemId: a.problemId,
          participationId: a.participationId,
          ms,
          exact: a.precision === "exact",
        },
      ];
    })
    .sort((a, b) => a.ms - b.ms || (a.problemId < b.problemId ? -1 : 1));
}

/** Time from the previous AC (or the start) to each first-ever AC of a contest. */
function measure(input: SlowInput): Measure[] {
  const acs = datedAcs(input.attempts);
  const firstAc = new Map<string, number>();
  for (const ac of acs) if (!firstAc.has(ac.problemId)) firstAc.set(ac.problemId, ac.ms);

  const measures: Measure[] = [];
  for (const p of input.participations) {
    if ((p.mode !== "live" && p.mode !== "virtual") || p.startedAt === null) continue;
    let previous = Date.parse(p.startedAt);
    if (Number.isNaN(previous)) continue;
    const seen = new Set<string>();
    for (const ac of acs) {
      if (ac.participationId !== p.id || !ac.exact || seen.has(ac.problemId)) continue;
      if (ac.ms < previous) continue;
      seen.add(ac.problemId);
      const minutes = (ac.ms - previous) / MINUTE_MS;
      previous = ac.ms;
      const rating = input.ratings.get(ac.problemId);
      if (rating === undefined || firstAc.get(ac.problemId) !== ac.ms) continue;
      measures.push({ problemId: ac.problemId, rating, minutes });
    }
  }
  return measures;
}

export function solveTiming(input: SlowInput): Map<string, SolvePace> {
  const measures = measure(input);
  const paces = new Map<string, SolvePace>();
  for (const m of measures) {
    const peers = measures
      .filter((p) => Math.abs(p.rating - m.rating) <= SLOW_PEER_WINDOW)
      .map((p) => p.minutes)
      .sort((a, b) => a - b);
    if (peers.length < SLOW_MIN_PEERS) continue;
    // Nearest-rank percentile.
    const threshold = peers[Math.ceil(SLOW_PERCENTILE * peers.length) - 1] as number;
    paces.set(m.problemId, {
      minutes: m.minutes,
      thresholdMinutes: threshold,
      slow: m.minutes > threshold,
    });
  }
  return paces;
}

export function slowSolves(input: SlowInput): Map<string, SlowSolve> {
  const slow = new Map<string, SlowSolve>();
  for (const [problemId, pace] of solveTiming(input)) {
    if (pace.slow) {
      slow.set(problemId, { minutes: pace.minutes, thresholdMinutes: pace.thresholdMinutes });
    }
  }
  return slow;
}
