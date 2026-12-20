import type { Kysely } from "kysely";
import type { Clock } from "../core/clock.ts";
import type { Database } from "../store/schema.ts";
import type { Taxonomy } from "../taxonomy/types.ts";
import type { PendingAttempt } from "./pending.ts";

// Interactive debrief session (ADR-T12c-1).

export interface ReviewSessionDeps {
  db: Kysely<Database>;
  taxonomy: Taxonomy;
  clock: Clock;
  ask: (question: string) => Promise<string>;
  out: (text: string) => void;
}

export interface ReviewSessionSummary {
  saved: number;
  skipped: number;
  remaining: number;
  stopped: boolean;
}

/** Appends a note to `attempt.note` without clearing an existing one or `uncaptured`. */
export function appendAttemptNote(
  _db: Kysely<Database>,
  _attemptId: number,
  _note: string,
): Promise<void> {
  return Promise.reject(new Error("todo"));
}

/** Walks pending attempts one by one, persisting each answer immediately. */
export function runReviewSession(
  _deps: ReviewSessionDeps,
  _pending: readonly PendingAttempt[],
): Promise<ReviewSessionSummary> {
  return Promise.reject(new Error("todo"));
}

/** One-line summary printed at the end of an interactive review session. */
export function renderSessionSummary(_summary: ReviewSessionSummary): string {
  throw new Error("todo");
}
