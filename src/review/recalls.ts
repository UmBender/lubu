import type { Kysely } from "kysely";
import { isoNow, type Clock } from "../core/clock.ts";
import { RecallResult, type Database } from "../store/schema.ts";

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
export async function recordRecall(deps: RecallDeps, entry: NewRecall): Promise<number> {
  const row = await deps.db
    .insertInto("problem_recall")
    .values({
      problem_id: entry.problemId,
      plan_item_id: entry.planItemId,
      result: entry.result,
      note: entry.note,
      created_at: isoNow(deps.clock),
    })
    .returning("id")
    .executeTakeFirstOrThrow();
  return row.id;
}

/** Every recall, oldest first, ties by id. */
export async function listRecalls(db: Kysely<Database>): Promise<Recall[]> {
  const rows = await db
    .selectFrom("problem_recall")
    .selectAll()
    .orderBy("created_at")
    .orderBy("id")
    .execute();
  return rows.map((row) => ({
    id: row.id,
    problemId: row.problem_id,
    planItemId: row.plan_item_id,
    result: RecallResult.parse(row.result),
    note: row.note,
    createdAt: row.created_at,
  }));
}
