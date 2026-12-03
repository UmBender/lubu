import type { Kysely } from "kysely";
import type { Database } from "../store/schema.ts";
import type { MappedVerdict } from "./verdicts.ts";

// Local attempts first, the judge completes them (ADR-T06-2, amending
// ADR-T04-2).

/** How far apart a submission and my record of it may be. */
export const RECONCILE_WINDOW_MS = 10 * 60_000;

export type ApiOrigin = "cf-api" | "atcoder-api" | "gempro";

/** One submission as a judge reports it. */
export interface JudgeSubmission {
  problemId: string;
  participationId: number | null;
  origin: ApiOrigin;
  mapped: MappedVerdict;
  submittedAt: string;
  language: string;
  failedTest: number | null;
  timeMs: number | null;
  memoryKb: number | null;
  externalId: string;
}

export interface MatchSubmission {
  externalId: string;
  problemId: string;
  verdict: string;
  submittedAt: string;
}

export interface MatchLocal {
  id: number;
  problemId: string;
  verdict: string;
  submittedAt: string | null;
  precision: string | null;
}

export interface Matching {
  /** Submission id → local attempt id. */
  links: Map<string, number>;
  /** Submissions left with more than one candidate. */
  ambiguous: string[];
}

/** Whether my verdict and the judge's can be the same submission. */
export function compatibleVerdicts(mine: string, judge: string): boolean {
  throw new Error(`todo ${mine} ${judge}`);
}

/** Links each submission with its only candidate among the local attempts. */
export function matchSubmissions(
  submissions: readonly MatchSubmission[],
  locals: readonly MatchLocal[],
): Matching {
  throw new Error(`todo ${submissions.length} ${locals.length}`);
}

export interface ReconcileOptions {
  origin: ApiOrigin;
  /** `capture_since` of config.yaml, or null before the first `lubu submit`. */
  captureSince: string | null;
  now: string;
}

export interface ReconcileResult {
  /** New attempts from the judge. */
  added: number;
  /** Local attempts completed for the first time. */
  linked: number;
  /** How many of `added` are marked as not captured. */
  uncaptured: number;
  warnings: string[];
}

/** Completes the local attempts and adds the submissions that have none. */
export function reconcileSubmissions(
  db: Kysely<Database>,
  submissions: readonly JudgeSubmission[],
  options: ReconcileOptions,
): Promise<ReconcileResult> {
  void db;
  throw new Error(`todo ${submissions.length} ${options.origin}`);
}
