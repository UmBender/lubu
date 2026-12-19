import type { Kysely } from "kysely";
import { z } from "zod";
import { isoNow, type Clock } from "../core/clock.ts";
import { currentCauses, type Cause } from "../review/causes.ts";
import type { Database } from "../store/schema.ts";
import type { Taxonomy } from "../taxonomy/types.ts";
import { recencyWeight } from "./estimate.ts";

// Recurring pitfalls from stored evaluations (T07e, ADR-T07e-1) and from the
// causes I record (T12g, ADR-T12g-1): a recency-weighted frequency, computed on
// the fly and never saved.

export interface PitfallObservation {
  attemptId: number;
  nodeIds: readonly string[];
  /** The attempt's date, not the evaluation's; null if undated. */
  date: string | null;
  /** True when a manual cause, not the evaluation, named the nodes. */
  manual?: boolean;
}

/** The current `failure` cause of an attempt, dated by the attempt. */
export interface FailureCause {
  attemptId: number;
  cause: Cause;
  date: string | null;
}

export interface PitfallStat {
  nodeId: string;
  /** Attempts that stand for the pitfall, by a manual cause or by the evaluation. */
  count: number;
  /** How many of them come from a manual cause; absent when none does. */
  manual?: number;
  /** Sum of the recency weights of those attempts. */
  score: number;
  lastAt: string | null;
}

export interface PitfallReport {
  computedAt: string;
  /** Attempts whose newest evaluation was read. */
  evaluated: number;
  /** Attempts whose newest evaluation did not parse. */
  skipped: number;
  stats: PitfallStat[];
}

export interface PitfallOptions {
  db: Kysely<Database>;
  taxonomy: Taxonomy;
  clock: Clock;
}

export interface PitfallRenderOptions {
  minEvidence: number;
}

/** The schema id `lubu eval` stores its results under (ADR-T07a-1). */
const EVAL_SCHEMA_ID = "attempt-eval";
const RECURRING_MIN_COUNT = 2;
const RECURRING_MAX = 3;

/** Reads only what this module needs, so every stored schema version works. */
const PitfallsOnly = z.object({
  pitfalls: z.array(z.object({ node_id: z.string().min(1) })),
});

/** The distinct pitfall node ids of an `attempt-eval` result, or null if it does not read. */
export function parsePitfallNodes(resultJson: string): string[] | null {
  let value: unknown;
  try {
    value = JSON.parse(resultJson);
  } catch {
    return null;
  }
  const parsed = PitfallsOnly.safeParse(value);
  if (!parsed.success) return null;
  return [...new Set(parsed.data.pitfalls.map((p) => p.node_id))];
}

const timeOf = (date: string | null): number | null => {
  if (date === null) return null;
  const ms = Date.parse(date);
  return Number.isNaN(ms) ? null : ms;
};

/** One observation per attempt: the manual cause, when it decides, beats the evaluation. */
export function applyCauses(
  evaluated: readonly PitfallObservation[],
  causes: readonly FailureCause[],
): PitfallObservation[] {
  const byAttempt = new Map(evaluated.map((o) => [o.attemptId, o]));
  for (const { attemptId, cause, date } of causes) {
    if (cause.nodeId !== null) {
      byAttempt.set(attemptId, { attemptId, nodeIds: [cause.nodeId], date, manual: true });
    } else if (cause.code !== "unknown") {
      // I said it was not a pitfall, so the evaluation does not come back.
      byAttempt.delete(attemptId);
    }
  }
  return [...byAttempt.values()];
}

/** One stat per pitfall node of the taxonomy that appears, by score then id. */
export function scorePitfalls(
  observations: readonly PitfallObservation[],
  taxonomy: Taxonomy,
  nowMs: number,
): PitfallStat[] {
  const stats = new Map<string, PitfallStat>();
  // A fixed summing order keeps the floating-point score independent of the input order.
  const ordered = [...observations].sort((a, b) => a.attemptId - b.attemptId);
  for (const observation of ordered) {
    const weight = recencyWeight(observation.date, nowMs);
    for (const nodeId of new Set(observation.nodeIds)) {
      if (taxonomy.nodes.get(nodeId)?.dimension !== "pitfall") continue;
      const stat = stats.get(nodeId) ?? { nodeId, count: 0, score: 0, lastAt: null };
      stats.set(nodeId, stat);
      stat.count++;
      if (observation.manual === true) stat.manual = (stat.manual ?? 0) + 1;
      stat.score += weight;
      const [at, last] = [timeOf(observation.date), timeOf(stat.lastAt)];
      if (at !== null && (last === null || at > last)) stat.lastAt = observation.date;
    }
  }
  return [...stats.values()].sort(
    (a, b) => b.score - a.score || (a.nodeId < b.nodeId ? -1 : a.nodeId > b.nodeId ? 1 : 0),
  );
}

/** The pitfalls worth a warning in the plan: at most three seen at least twice. */
export function recurringPitfalls(stats: readonly PitfallStat[]): PitfallStat[] {
  return stats.filter((s) => s.count >= RECURRING_MIN_COUNT).slice(0, RECURRING_MAX);
}

/** The current `failure` causes, each with the date of its attempt. */
async function failureCauses(db: Kysely<Database>): Promise<FailureCause[]> {
  const causes = await currentCauses(db, "failure");
  const attempts = await db
    .selectFrom("attempt_cause")
    .innerJoin("attempt", "attempt.id", "attempt_cause.attempt_id")
    .select(["attempt.id", "attempt.submitted_at"])
    .where("attempt_cause.role", "=", "failure")
    .distinct()
    .execute();
  const dates = new Map(attempts.map((a) => [a.id, a.submitted_at]));
  return [...causes.values()].map(({ attemptId, cause }) => ({
    attemptId,
    cause,
    date: dates.get(attemptId) ?? null,
  }));
}

export async function computePitfalls(options: PitfallOptions): Promise<PitfallReport> {
  const { db, taxonomy, clock } = options;
  const rows = await db
    .selectFrom("evaluation")
    .innerJoin("attempt", "attempt.id", "evaluation.attempt_id")
    .select(["evaluation.attempt_id", "evaluation.result_json", "attempt.submitted_at"])
    .where("evaluation.schema_id", "=", EVAL_SCHEMA_ID)
    .orderBy("evaluation.created_at", "desc")
    .orderBy("evaluation.id", "desc")
    .execute();

  // Newest evaluation first, so the first row seen of an attempt is the one that counts.
  const seen = new Set<number>();
  const observations: PitfallObservation[] = [];
  let skipped = 0;
  for (const row of rows) {
    if (seen.has(row.attempt_id)) continue;
    seen.add(row.attempt_id);
    const nodeIds = parsePitfallNodes(row.result_json);
    if (nodeIds === null) skipped++;
    else observations.push({ attemptId: row.attempt_id, nodeIds, date: row.submitted_at });
  }

  return {
    computedAt: isoNow(clock),
    evaluated: observations.length,
    skipped,
    stats: scorePitfalls(
      applyCauses(observations, await failureCauses(db)),
      taxonomy,
      clock.now(),
    ),
  };
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

export function renderPitfalls(report: PitfallReport, options: PitfallRenderOptions): string {
  const lines = [
    `pitfalls · ${report.computedAt.slice(0, 10)} · ${plural(report.evaluated, "evaluated attempt")}`,
  ];
  if (report.skipped > 0) {
    lines.push(`  ${plural(report.skipped, "evaluation")} skipped: result did not parse`);
  }
  const shown = report.stats.filter((s) => s.count >= options.minEvidence);
  if (shown.length === 0) {
    lines.push(
      "no pitfalls yet: run lubu eval on some attempts first, or record causes with lubu review",
    );
  }
  // Once a manual cause is on the list, every line says where its attempts came from.
  const split = shown.some((s) => s.manual !== undefined);
  for (const s of shown) {
    const manual = s.manual ?? 0;
    const sources = split ? `: ${manual} manual, ${s.count - manual} eval` : "";
    const last = s.lastAt === null ? "" : `, last ${s.lastAt.slice(0, 10)}`;
    lines.push(
      `${s.nodeId}  ${s.score.toFixed(2)}  (${plural(s.count, "attempt")}${sources}${last})`,
    );
  }
  return `${lines.join("\n")}\n`;
}
