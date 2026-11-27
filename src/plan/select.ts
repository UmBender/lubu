import type { CandidatesByKind, PlanSettings, SelectedPlanItem } from "./types.ts";

// Mix, overflow, topic-freshness preference and deduplication (ADR-T10-1).

export function selectPlan(
  _candidates: CandidatesByKind,
  _settings: PlanSettings,
): SelectedPlanItem[] {
  throw new Error("todo");
}
