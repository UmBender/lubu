import type { Kysely } from "kysely";
import type { Clock } from "../core/clock.ts";
import type { Database } from "../store/schema.ts";
import type { CompletedPlanItem, PlanItemView, SelectedPlanItem } from "./types.ts";

// Persistence and lifecycle of plan_item rows (ADR-T10-1).

export async function reconcilePlanCompletions(
  _db: Kysely<Database>,
): Promise<CompletedPlanItem[]> {
  throw new Error("todo");
}

export async function loadPendingPlan(_db: Kysely<Database>): Promise<PlanItemView[]> {
  throw new Error("todo");
}

export async function skipPlanItem(_db: Kysely<Database>, _id: number): Promise<PlanItemView> {
  throw new Error("todo");
}

export async function saveNewPlan(
  _db: Kysely<Database>,
  _items: readonly SelectedPlanItem[],
  _clock: Clock,
): Promise<{ expired: number; items: PlanItemView[] }> {
  throw new Error("todo");
}
