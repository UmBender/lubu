import type { PlanGeneration } from "./plan.ts";
import type { CandidateCounts, CompletedPlanItem, PlanItemView } from "./types.ts";

// CLI formatting for lubu plan (ADR-T10-1).

export interface RenderPendingInput {
  completed: readonly CompletedPlanItem[];
  pending: readonly PlanItemView[];
  counts?: CandidateCounts;
}

export interface RenderGeneratedInput {
  generation: PlanGeneration;
  savedItems?: readonly PlanItemView[];
  completed?: readonly CompletedPlanItem[];
  expired?: number;
  dryRun: boolean;
  report: boolean;
}

export function renderPendingPlan(_input: RenderPendingInput): string {
  throw new Error("todo");
}

export function renderGeneratedPlan(_input: RenderGeneratedInput): string {
  throw new Error("todo");
}

export function renderSkippedItem(_item: PlanItemView): string {
  throw new Error("todo");
}
