import type { Kysely } from "kysely";
import type { LoggedAttempt } from "../ingest/attempt-log.ts";
import type { Database } from "../store/schema.ts";

// What is left to review (ADR-T12b-1). It only reads.

export type ReviewScope =
  /** No target: my most recent live or virtual participation. */
  | {
      kind: "latest";
      contestId: string;
      mode: string;
      startedAt: string | null;
      participationId: number;
    }
  | { kind: "contest"; contestId: string; participationIds: number[] }
  | { kind: "problem"; problemId: string };

export type PendingReason = "failure" | "uncaptured" | "diverged";

export interface PendingAttempt {
  attempt: LoggedAttempt;
  reasons: PendingReason[];
}

/** What `target` means, or without one the latest participation (null when none). */
export function reviewScope(_db: Kysely<Database>, _target?: string): Promise<ReviewScope | null> {
  throw new Error("todo");
}

/** Every attempt inside the scope. */
export function scopeAttempts(
  _db: Kysely<Database>,
  _scope: ReviewScope,
): Promise<LoggedAttempt[]> {
  throw new Error("todo");
}

/** Why an attempt is still to be reviewed; `_caused` when it has a failure cause. */
export function pendingReasons(_attempt: LoggedAttempt, _caused: boolean): PendingReason[] {
  throw new Error("todo");
}

/** The attempts with a reason, by date then id. */
export function pendingAttempts(
  _attempts: readonly LoggedAttempt[],
  _caused: ReadonlySet<number>,
): PendingAttempt[] {
  throw new Error("todo");
}

export function pendingInScope(
  _db: Kysely<Database>,
  _scope: ReviewScope,
): Promise<PendingAttempt[]> {
  throw new Error("todo");
}
