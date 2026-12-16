import type { Kysely } from "kysely";
import type { Clock } from "../core/clock.ts";
import type { Database, RecallResult } from "../store/schema.ts";

// Whether I still remembered how to solve a problem (ADR-T12a-1).

export interface NewRecall {
  problemId: string;
  /** The plan item that asked, if any. */
  planItemId: number | null;
  result: RecallResult;
  note: string | null;
}

export interface Recall extends NewRecall {
  id: number;
  createdAt: string;
}

export interface RecallDeps {
  db: Kysely<Database>;
  clock: Clock;
}

/** Appends a recall and returns its id. */
export function recordRecall(_deps: RecallDeps, _entry: NewRecall): Promise<number> {
  throw new Error("todo");
}

/** Every recall, oldest first, ties by id. */
export function listRecalls(_db: Kysely<Database>): Promise<Recall[]> {
  throw new Error("todo");
}
