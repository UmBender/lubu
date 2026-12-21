import type { Kysely } from "kysely";
import { solveTiming } from "../../plan/slow.ts";
import { problemDifficulty } from "../../skills/difficulty.ts";
import type { Database, PeerBenchmarkBand } from "../../store/schema.ts";

// Contest timing context for `lubu eval` (T29, T30).

const MINUTE_MS = 60_000;

export interface PeerBenchmarkDisplay {
  band: PeerBenchmarkBand;
  p25Minutes: number;
  medianMinutes: number;
  p75Minutes: number;
  sampleSize: number;
  ratingLow: number;
  ratingHigh: number;
}

export interface ContestTiming {
  minutes: number;
  from: "start" | "previous-ac";
  /** Personal p75 threshold in CF-rating peer band (±100, ≥ 8 peers), when available. */
  thresholdMinutes: number | null;
  /** Whether `minutes` exceeds `thresholdMinutes`; null when no threshold is available. */
  slow: boolean | null;
  /** Aggregated contest peer benchmarks for this problem+contest (ADR-T30-1), when available. */
  peerBenchmarks?: readonly PeerBenchmarkDisplay[];
}

export function formatContestTimingBody(timing: ContestTiming): string {
  const fromLabel = timing.from === "previous-ac" ? "from previous AC" : "from start";
  const mins = Math.round(timing.minutes);
  if (timing.thresholdMinutes === null) {
    return `${mins} min (${fromLabel})`;
  }
  const p75 = Math.round(timing.thresholdMinutes);
  const slowPart = timing.slow === true ? "slow, " : "";
  return `${mins} min (${fromLabel}; ${slowPart}own p75 ${p75} min)`;
}

function formatPeerBenchmarkBand(b: PeerBenchmarkDisplay): string {
  const med = Math.round(b.medianMinutes);
  const p75 = Math.round(b.p75Minutes);
  if (b.band === "peer") {
    const center = Math.round((b.ratingLow + b.ratingHigh) / 2);
    const half = Math.round((b.ratingHigh - b.ratingLow) / 2);
    const range =
      center - half === b.ratingLow && center + half === b.ratingHigh
        ? `${center}±${half}`
        : `${b.ratingLow}–${b.ratingHigh}`;
    return `peers (${range}): med ${med}m / p75 ${p75}m (n=${b.sampleSize})`;
  }
  return `higher (${b.ratingLow}–${b.ratingHigh}): med ${med}m / p75 ${p75}m (n=${b.sampleSize})`;
}

export function formatPeerBenchmarks(benchmarks: readonly PeerBenchmarkDisplay[]): string {
  return benchmarks.map(formatPeerBenchmarkBand).join("; ");
}

export function formatContestTiming(timing: ContestTiming): string {
  const timeLine = `time: ${formatContestTimingBody(timing)}`;
  if (timing.peerBenchmarks === undefined || timing.peerBenchmarks.length === 0) {
    return timeLine;
  }
  return `${timeLine}\nbenchmarks: ${formatPeerBenchmarks(timing.peerBenchmarks)}`;
}

async function resolveSlowPace(
  db: Kysely<Database>,
  problemId: string,
  expectedMinutes: number,
): Promise<{ thresholdMinutes: number; slow: boolean } | null> {
  const [problems, participations, attempts, estimates] = await Promise.all([
    db
      .selectFrom("problem")
      .select(["id", "site", "code", "difficulty", "difficulty_scale"])
      .execute(),
    db.selectFrom("participation").select(["id", "mode", "started_at"]).execute(),
    db
      .selectFrom("attempt")
      .select([
        "problem_id",
        "participation_id",
        "verdict",
        "submitted_at",
        "submitted_at_precision",
      ])
      .execute(),
    db
      .selectFrom("difficulty_estimate")
      .select(["problem_id", "rating"])
      .orderBy("created_at")
      .orderBy("id")
      .execute(),
  ]);
  const agentEstimates = new Map(estimates.map((e) => [e.problem_id, e.rating]));
  const ratings = new Map<string, number>();
  for (const p of problems) {
    const difficulty = problemDifficulty(
      {
        site: p.site,
        code: p.code,
        difficulty: p.difficulty,
        difficultyScale: p.difficulty_scale,
      },
      new Map(),
      agentEstimates,
    );
    if (difficulty !== null) ratings.set(p.id, difficulty.rating);
  }
  if (!ratings.has(problemId)) return null;
  const paces = solveTiming({
    participations: participations.map((p) => ({
      id: p.id,
      mode: p.mode,
      startedAt: p.started_at,
    })),
    attempts: attempts.map((a) => ({
      problemId: a.problem_id,
      participationId: a.participation_id,
      verdict: a.verdict,
      submittedAt: a.submitted_at,
      precision: a.submitted_at_precision,
    })),
    ratings,
  });
  const pace = paces.get(problemId);
  if (pace === undefined || pace.minutes !== expectedMinutes) return null;
  return { thresholdMinutes: pace.thresholdMinutes, slow: pace.slow };
}

export async function loadContestTiming(
  db: Kysely<Database>,
  attemptId: number,
): Promise<ContestTiming | null> {
  const attempt = await db
    .selectFrom("attempt")
    .select([
      "id",
      "problem_id",
      "participation_id",
      "verdict",
      "submitted_at",
      "submitted_at_precision",
    ])
    .where("id", "=", attemptId)
    .executeTakeFirst();
  if (
    attempt === undefined ||
    attempt.participation_id === null ||
    attempt.submitted_at === null ||
    attempt.submitted_at_precision !== "exact"
  ) {
    return null;
  }
  const attemptMs = Date.parse(attempt.submitted_at);
  if (Number.isNaN(attemptMs)) return null;

  const participation = await db
    .selectFrom("participation")
    .select(["id", "contest_id", "mode", "started_at"])
    .where("id", "=", attempt.participation_id)
    .executeTakeFirst();
  if (
    participation === undefined ||
    (participation.mode !== "live" && participation.mode !== "virtual") ||
    participation.started_at === null
  ) {
    return null;
  }
  const startMs = Date.parse(participation.started_at);
  if (Number.isNaN(startMs) || attemptMs < startMs) return null;

  const [participationAcs, benchmarkRows] = await Promise.all([
    db
      .selectFrom("attempt")
      .select(["id", "problem_id", "submitted_at", "submitted_at_precision"])
      .where("participation_id", "=", participation.id)
      .where("verdict", "=", "AC")
      .where("submitted_at_precision", "=", "exact")
      .execute(),
    db
      .selectFrom("contest_peer_benchmark")
      .select([
        "band",
        "p25_minutes",
        "median_minutes",
        "p75_minutes",
        "sample_size",
        "rating_low",
        "rating_high",
      ])
      .where("problem_id", "=", attempt.problem_id)
      .where("contest_id", "=", participation.contest_id)
      .execute(),
  ]);

  const bandOrder = (b: string) => (b === "peer" ? 0 : 1);
  const peerBenchmarks: PeerBenchmarkDisplay[] = benchmarkRows
    .map((r) => ({
      band: r.band as PeerBenchmarkBand,
      p25Minutes: r.p25_minutes,
      medianMinutes: r.median_minutes,
      p75Minutes: r.p75_minutes,
      sampleSize: r.sample_size,
      ratingLow: r.rating_low,
      ratingHigh: r.rating_high,
    }))
    .sort((a, b) => bandOrder(a.band) - bandOrder(b.band));
  const benchmarkField = peerBenchmarks.length > 0 ? { peerBenchmarks } : {};

  const sortedAcs = participationAcs
    .flatMap((row) => {
      const ms = row.submitted_at === null ? Number.NaN : Date.parse(row.submitted_at);
      if (Number.isNaN(ms)) return [];
      return [{ id: row.id, problemId: row.problem_id, ms }];
    })
    .sort((a, b) => a.ms - b.ms || (a.problemId < b.problemId ? -1 : 1));

  let previous = startMs;
  let from: "start" | "previous-ac" = "start";
  const seen = new Set<string>();
  for (const ac of sortedAcs) {
    if (ac.ms > attemptMs || ac.id === attempt.id || ac.problemId === attempt.problem_id) break;
    if (seen.has(ac.problemId) || ac.ms < previous) continue;
    seen.add(ac.problemId);
    previous = ac.ms;
    from = "previous-ac";
  }

  const minutes = (attemptMs - previous) / MINUTE_MS;
  if (attempt.verdict !== "AC") {
    return { minutes, from, thresholdMinutes: null, slow: null, ...benchmarkField };
  }
  const pace = await resolveSlowPace(db, attempt.problem_id, minutes);
  return {
    minutes,
    from,
    thresholdMinutes: pace?.thresholdMinutes ?? null,
    slow: pace?.slow ?? null,
    ...benchmarkField,
  };
}
