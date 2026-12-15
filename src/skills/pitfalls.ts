import type { Kysely } from "kysely";
import type { Clock } from "../core/clock.ts";
import type { Database } from "../store/schema.ts";
import type { Taxonomy } from "../taxonomy/types.ts";

// Recurring pitfalls from stored evaluations (T07e, ADR-T07e-1): a
// recency-weighted frequency, computed on the fly and never saved.

export interface PitfallObservation {
  attemptId: number;
  nodeIds: readonly string[];
  /** The attempt's date, not the evaluation's; null if undated. */
  date: string | null;
}

export interface PitfallStat {
  nodeId: string;
  /** Attempts whose evaluation named the pitfall. */
  count: number;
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

/** The distinct pitfall node ids of an `attempt-eval` result, or null if it does not read. */
export function parsePitfallNodes(resultJson: string): string[] | null {
  void resultJson;
  throw new Error("todo");
}

/** One stat per pitfall node of the taxonomy that appears, by score then id. */
export function scorePitfalls(
  observations: readonly PitfallObservation[],
  taxonomy: Taxonomy,
  nowMs: number,
): PitfallStat[] {
  void [observations, taxonomy, nowMs];
  throw new Error("todo");
}

/** The pitfalls worth a warning in the plan: at most three seen at least twice. */
export function recurringPitfalls(stats: readonly PitfallStat[]): PitfallStat[] {
  void stats;
  throw new Error("todo");
}

export function computePitfalls(options: PitfallOptions): Promise<PitfallReport> {
  void options;
  return Promise.reject(new Error("todo"));
}

export function renderPitfalls(report: PitfallReport, options: PitfallRenderOptions): string {
  void [report, options];
  throw new Error("todo");
}
