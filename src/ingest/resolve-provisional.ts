import type { Kysely, Transaction } from "kysely";
import type { Database } from "../store/schema.ts";

// The one way to turn a provisional problem into a real one and to drop an
// attempt another one stands for (ADR-T19a-1).

/** Who resolved a provisional problem: `problem_alias.source`. */
export type AliasSource = "sync-judges" | "lubu-fix";

export interface ResolveOptions {
  aliasSource: AliasSource;
  /** Whether the moved attempts are now surely of this problem. */
  raiseToExact: boolean;
  /** ISO 8601. */
  now: string;
}

/** Makes the rows of one table that point at attempt `from` point at `into`. */
type MoveReferences = (db: Kysely<Database>, from: number, into: number) => Promise<void>;

/**
 * Every foreign key to `attempt`, as `table.column`, and how its rows move. A
 * test compares the keys with the real schema.
 */
export const ATTEMPT_REFERENCES = {
  "evaluation.attempt_id": () => {
    throw new Error("todo");
  },
  "plan_item.completed_by_attempt_id": () => {
    throw new Error("todo");
  },
} satisfies Record<string, MoveReferences>;

/** Deletes attempt `from` after giving `into` everything that points at it. */
export function replaceAttempt(_db: Kysely<Database>, _from: number, _into: number): Promise<void> {
  throw new Error("todo");
}

/**
 * Turns a provisional problem into `target` (ADR-T02-2): moves its attempts
 * (dropping one whose code the target already has), labels and plan items,
 * records the alias and deletes the provisional problem and its lookup. The
 * target must exist and be another problem.
 */
export function resolveProvisional(
  _trx: Transaction<Database>,
  _localId: string,
  _target: string,
  _options: ResolveOptions,
): Promise<void> {
  throw new Error("todo");
}
