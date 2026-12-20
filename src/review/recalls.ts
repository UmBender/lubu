import type { Kysely } from "kysely";
import { fixedClock, isoNow, type Clock } from "../core/clock.ts";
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
export function parseRecallAnswer(raw: string): RecallResult | "cancel" | null {
  const normalized = raw.trim().toLowerCase();
  if (normalized === "") return "cancel";
  if (normalized === "y" || normalized === "s") return "remembered";
  if (normalized === "n") return "forgot";
  return null;
}

/** Formats a pending review plan item for the interactive recall prompt. */
export function formatReviewItem(item: ReviewPlanItem): string {
  const title = item.name === null ? "" : ` — ${item.name}`;
  const lines = [`#${item.id} [review] ${item.problemId}${title}`];
  if (item.url !== null) lines.push(`  ${item.url}`);
  lines.push(`  ${item.reason}`);
  return `${lines.join("\n")}\n`;
}

/** Displays the review item and asks until valid answer or Enter to cancel. */
export async function promptReviewRecall(
  deps: PromptRecallDeps,
  item: ReviewPlanItem,
): Promise<PromptRecallAnswer | null> {
  deps.out(formatReviewItem(item));
  for (;;) {
    const raw = await deps.ask("did you remember the idea? (y/s/n, Enter cancel): ");
    const parsed = parseRecallAnswer(raw);
    if (parsed === "cancel") return null;
    if (parsed === null) {
      deps.out("  please answer y, s or n (or Enter to cancel)\n");
      continue;
    }
    const noteRaw = (await deps.ask("note (Enter for none): ")).trim();
    return { result: parsed, note: noteRaw === "" ? null : noteRaw };
  }
}

/** Loads and validates a pending review plan item with a problem id. */
export async function loadReviewPlanItem(
  db: Kysely<Database>,
  itemId: number,
): Promise<ReviewPlanItem> {
  const row = await db
    .selectFrom("plan_item")
    .leftJoin("problem", "problem.id", "plan_item.problem_id")
    .select([
      "plan_item.id",
      "plan_item.kind",
      "plan_item.problem_id",
      "plan_item.reason",
      "plan_item.status",
      "problem.name",
      "problem.url",
    ])
    .where("plan_item.id", "=", itemId)
    .executeTakeFirst();

  if (row === undefined) throw new Error(`plan item #${itemId} not found`);
  if (row.kind !== "review") {
    throw new Error(`plan item #${itemId} is not a review item (${row.kind})`);
  }
  if (row.status !== "pending") {
    throw new Error(`plan item #${itemId} is already ${row.status}`);
  }
  if (row.problem_id === null) {
    throw new Error(`plan item #${itemId} has no problem`);
  }

  return {
    id: row.id,
    kind: row.kind,
    problemId: row.problem_id,
    name: row.name,
    url: row.url,
    reason: row.reason,
    status: row.status,
  };
}

/** Records a recall and marks the review plan item done in one transaction. */
export async function answerReviewRecall(
  deps: RecallDeps,
  input: AnswerReviewRecallInput,
): Promise<AnswerReviewRecallResult> {
  const nowMs = deps.clock.now();
  const now = isoNow(fixedClock(nowMs));
  return deps.db.transaction().execute(async (trx) => {
    const item = await loadReviewPlanItem(trx, input.planItemId);
    const recallId = await recordRecall(
      { db: trx, clock: fixedClock(nowMs) },
      {
        problemId: item.problemId,
        planItemId: item.id,
        result: input.result,
        note: input.note,
      },
    );
    await trx
      .updateTable("plan_item")
      .set({
        status: "done",
        completed_at: now,
        completed_by_attempt_id: null,
      })
      .where("id", "=", item.id)
      .execute();
    return { recallId, problemId: item.problemId, completedAt: now };
  });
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
