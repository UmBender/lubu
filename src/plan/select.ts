import { formatReason } from "./reason.ts";
import {
  PLAN_KINDS,
  type CandidatesByKind,
  type PlanCandidate,
  type PlanKind,
  type PlanSettings,
  type SelectedPlanItem,
} from "./types.ts";

// Mix, overflow, topic-freshness preference and deduplication (ADR-T10-1).

export function selectPlan(
  candidates: CandidatesByKind,
  settings: PlanSettings,
): SelectedPlanItem[] {
  if (settings.size <= 0) return [];
  const seen = new Set<string>();
  const weakNodes = new Set<string>();
  const picked: PlanCandidate[] = [];

  const listFor = (kind: PlanKind): readonly PlanCandidate[] => {
    if (kind !== "new-problem" || weakNodes.size === 0) return candidates[kind];
    const fresh: PlanCandidate[] = [];
    const overlapping: PlanCandidate[] = [];
    for (const c of candidates["new-problem"]) {
      if (c.mappedNodes.some((n) => weakNodes.has(n))) overlapping.push(c);
      else fresh.push(c);
    }
    return [...fresh, ...overlapping];
  };

  const take = (kind: PlanKind, count: number): number => {
    if (count <= 0) return 0;
    let got = 0;
    for (const c of listFor(kind)) {
      if (got >= count) break;
      if (seen.has(c.problemId)) continue;
      seen.add(c.problemId);
      if (c.kind === "weak-topic") weakNodes.add(c.nodeId);
      picked.push(c);
      got++;
    }
    return got;
  };

  // Pass 1: mix order with forward carry when a type runs out.
  let carry = 0;
  for (const kind of PLAN_KINDS) {
    if (picked.length >= settings.size) break;
    const budget = settings.mix[kind] + carry;
    const want = Math.min(settings.size - picked.length, budget);
    const got = take(kind, want);
    carry = budget - got;
  }

  // Pass 2: wrap around if slots remain up to `size`.
  if (picked.length < settings.size) {
    for (const kind of PLAN_KINDS) {
      if (picked.length >= settings.size) break;
      take(kind, settings.size - picked.length);
    }
  }

  return picked.map((candidate, index) => ({
    candidate,
    reason: formatReason(candidate),
    priority: picked.length - index,
    dueAt: candidate.kind === "review" ? candidate.dueAt : null,
  }));
}
