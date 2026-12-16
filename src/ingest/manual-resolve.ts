import type { Kysely } from "kysely";
import type { Database } from "../store/schema.ts";

// Resolving a provisional problem by hand, with the resolution of the sync
// (ADR-T19c-1).

/** A refusal: the message says why, and nothing was changed. */
export class ManualResolveError extends Error {}

export interface ManualResolveOptions {
  /** ISO 8601. */
  now: string;
  /** Measure the result, then undo it. */
  dryRun: boolean;
}

/** What a resolution did (or, in a dry run, would do). */
export interface ManualResolveReport {
  local: string;
  target: string;
  /** How the target row was made, or null when it already existed. */
  created: "catalog" | "minimal" | null;
  attemptsMoved: number;
  /** Attempts dropped because the target already had their code. */
  attemptsMerged: number;
  labelsMoved: number;
  /** Labels the target already had. */
  labelsDropped: number;
  planItems: number;
  /** Older aliases that now point to the target. */
  aliases: number;
}

/**
 * Turns the provisional problem `localText` into the problem `targetText`
 * (an id, a problem number or a link), creating the target when it is missing.
 * Throws a `ManualResolveError` and changes nothing when it cannot.
 */
export function manualResolve(
  _db: Kysely<Database>,
  _localText: string,
  _targetText: string,
  _options: ManualResolveOptions,
): Promise<ManualResolveReport> {
  return Promise.reject(new Error("todo"));
}
