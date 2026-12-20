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

export interface ReviewPlanItem {
  id: number;
  kind: string;
  problemId: string;
  name: string | null;
  url: string | null;
  reason: string;
  status: string;
}

export interface AnswerReviewRecallInput {
  planItemId: number;
  result: RecallResult;
  note: string | null;
}

export interface AnswerReviewRecallResult {
  recallId: number;
  problemId: string;
  completedAt: string;
}

export interface PromptRecallDeps {
  ask: (question: string) => Promise<string>;
  out: (text: string) => void;
}

export interface PromptRecallAnswer {
  result: RecallResult;
  note: string | null;
}

/** Parses an interactive recall answer (`y`/`s` remembered, `n` forgot, blank cancels). */
export function parseRecallAnswer(_raw: string): RecallResult | "cancel" | null {
  throw new Error("todo");
}

/** Formats a pending review plan item for the interactive recall prompt. */
export function formatReviewItem(_item: ReviewPlanItem): string {
  throw new Error("todo");
}

/** Displays the review item and asks until valid answer or Enter to cancel. */
export function promptReviewRecall(
  _deps: PromptRecallDeps,
  _item: ReviewPlanItem,
): Promise<PromptRecallAnswer | null> {
  return Promise.reject(new Error("todo"));
}

/** Loads and validates a pending review plan item with a problem id. */
export function loadReviewPlanItem(
  _db: Kysely<Database>,
  _itemId: number,
): Promise<ReviewPlanItem> {
  return Promise.reject(new Error("todo"));
}

/** Records a recall and marks the review plan item done in one transaction. */
export function answerReviewRecall(
  _deps: RecallDeps,
  _input: AnswerReviewRecallInput,
): Promise<AnswerReviewRecallResult> {
  return Promise.reject(new Error("todo"));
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
