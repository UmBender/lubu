import type { Kysely } from "kysely";
import { isoNow, type Clock } from "../core/clock.ts";
import type { Database } from "../store/schema.ts";
import {
  GENERATOR_VERSION,
  type CompletedPlanItem,
  type PlanItemView,
  type PlanKind,
  type SelectedPlanItem,
} from "./types.ts";

// Persistence and lifecycle of plan_item rows (ADR-T10-1).

export async function reconcilePlanCompletions(
  db: Kysely<Database>,
): Promise<CompletedPlanItem[]> {
  const pending = await db
    .selectFrom("plan_item")
    .select(["id", "kind", "problem_id", "created_at"])
    .where("status", "=", "pending")
    .where("problem_id", "is not", null)
    .orderBy("id", "asc")
    .execute();
  if (pending.length === 0) return [];

  const problemIds = [...new Set(pending.map((p) => p.problem_id as string))];
  const acs = await db
    .selectFrom("attempt")
    .select(["id", "problem_id", "submitted_at", "created_at"])
    .where("problem_id", "in", problemIds)
    .where("verdict", "=", "AC")
    .execute();

  const acsByProblem = new Map<string, { id: number; at: string; ms: number }[]>();
  for (const ac of acs) {
    const at = ac.submitted_at ?? ac.created_at;
    const ms = Date.parse(at);
    if (Number.isNaN(ms)) continue;
    const list = acsByProblem.get(ac.problem_id);
    const fact = { id: ac.id, at, ms };
    if (list === undefined) acsByProblem.set(ac.problem_id, [fact]);
    else list.push(fact);
  }
  for (const list of acsByProblem.values()) {
    list.sort((a, b) => (a.ms !== b.ms ? a.ms - b.ms : a.id - b.id));
  }

  const completed: CompletedPlanItem[] = [];
  for (const item of pending) {
    const problemId = item.problem_id as string;
    const createdMs = Date.parse(item.created_at);
    const match = (acsByProblem.get(problemId) ?? []).find((ac) => ac.ms > createdMs);
    if (match === undefined) continue;
    await db
      .updateTable("plan_item")
      .set({
        status: "done",
        completed_at: match.at,
        completed_by_attempt_id: match.id,
      })
      .where("id", "=", item.id)
      .execute();
    completed.push({
      id: item.id,
      kind: item.kind as PlanKind,
      problemId,
      attemptId: match.id,
      completedAt: match.at,
    });
  }
  return completed;
}

export async function loadPendingPlan(db: Kysely<Database>): Promise<PlanItemView[]> {
  const rows = await db
    .selectFrom("plan_item")
    .leftJoin("problem", "problem.id", "plan_item.problem_id")
    .select([
      "plan_item.id",
      "plan_item.kind",
      "plan_item.problem_id",
      "plan_item.node_id",
      "plan_item.reason",
      "plan_item.priority",
      "plan_item.due_at",
      "plan_item.status",
      "plan_item.created_at",
      "problem.name",
      "problem.url",
    ])
    .where("plan_item.status", "=", "pending")
    .orderBy("plan_item.priority", "desc")
    .orderBy("plan_item.id", "asc")
    .execute();

  return rows.map((row) => ({
    id: row.id,
    kind: row.kind as PlanKind,
    problemId: row.problem_id,
    nodeId: row.node_id,
    name: row.name,
    url: row.url,
    reason: row.reason,
    priority: row.priority,
    dueAt: row.due_at,
    status: row.status,
    createdAt: row.created_at,
  }));
}

export async function skipPlanItem(db: Kysely<Database>, id: number): Promise<PlanItemView> {
  const row = await db
    .selectFrom("plan_item")
    .leftJoin("problem", "problem.id", "plan_item.problem_id")
    .select([
      "plan_item.id",
      "plan_item.kind",
      "plan_item.problem_id",
      "plan_item.node_id",
      "plan_item.reason",
      "plan_item.priority",
      "plan_item.due_at",
      "plan_item.status",
      "plan_item.created_at",
      "problem.name",
      "problem.url",
    ])
    .where("plan_item.id", "=", id)
    .executeTakeFirst();

  if (row === undefined) throw new Error(`plan item #${id} not found`);
  if (row.status !== "pending") throw new Error(`plan item #${id} is already ${row.status}`);

  await db.updateTable("plan_item").set({ status: "skipped" }).where("id", "=", id).execute();

  return {
    id: row.id,
    kind: row.kind as PlanKind,
    problemId: row.problem_id,
    nodeId: row.node_id,
    name: row.name,
    url: row.url,
    reason: row.reason,
    priority: row.priority,
    dueAt: row.due_at,
    status: "skipped",
    createdAt: row.created_at,
  };
}

export async function saveNewPlan(
  db: Kysely<Database>,
  items: readonly SelectedPlanItem[],
  clock: Clock,
): Promise<{ expired: number; items: PlanItemView[] }> {
  const now = isoNow(clock);
  return db.transaction().execute(async (trx) => {
    const expiredResult = await trx
      .updateTable("plan_item")
      .set({ status: "expired" })
      .where("status", "=", "pending")
      .executeTakeFirst();
    const expired = Number(expiredResult.numUpdatedRows);

    const seeds = items.flatMap((i) => (i.candidate.seed === null ? [] : [i.candidate.seed]));
    if (seeds.length > 0) {
      const seedIds = seeds.map((s) => s.id);
      const existingProblems = new Set(
        (
          await trx.selectFrom("problem").select("id").where("id", "in", seedIds).execute()
        ).map((p) => p.id),
      );
      const contestIds = seeds.flatMap((s) => (s.contestId === null ? [] : [s.contestId]));
      const existingContests =
        contestIds.length === 0
          ? new Set<string>()
          : new Set(
              (
                await trx
                  .selectFrom("contest")
                  .select("id")
                  .where("id", "in", contestIds)
                  .execute()
              ).map((c) => c.id),
            );

      for (const seed of seeds) {
        if (existingProblems.has(seed.id)) continue;
        existingProblems.add(seed.id);
        await trx
          .insertInto("problem")
          .values({
            id: seed.id,
            site: seed.site,
            code: seed.code,
            contest_id:
              seed.contestId !== null && existingContests.has(seed.contestId)
                ? seed.contestId
                : null,
            idx: seed.idx,
            name: seed.name,
            url: seed.url,
            difficulty: seed.rating,
            difficulty_scale: seed.rating === null ? null : "cf-rating",
            summary: null,
            metadata_source: seed.source,
            created_at: now,
            updated_at: now,
          })
          .execute();
      }
    }

    const saved: PlanItemView[] = [];
    for (const item of items) {
      const inserted = await trx
        .insertInto("plan_item")
        .values({
          kind: item.candidate.kind,
          problem_id: item.candidate.problemId,
          node_id: item.candidate.nodeId,
          reason: item.reason,
          priority: item.priority,
          due_at: item.dueAt,
          status: "pending",
          generator_version: GENERATOR_VERSION,
          created_at: now,
          completed_at: null,
          completed_by_attempt_id: null,
        })
        .returning("id")
        .executeTakeFirstOrThrow();
      saved.push({
        id: inserted.id,
        kind: item.candidate.kind,
        problemId: item.candidate.problemId,
        nodeId: item.candidate.nodeId,
        name: item.candidate.name,
        url: item.candidate.url,
        reason: item.reason,
        priority: item.priority,
        dueAt: item.dueAt,
        status: "pending",
        createdAt: now,
      });
    }

    return { expired, items: saved };
  });
}
