import { mapTag } from "../taxonomy/taxonomy.ts";
import type { Dimension, Taxonomy, TaxonomyNode } from "../taxonomy/types.ts";
import {
  ANCESTOR_FACTOR,
  IDEA_WEIGHT,
  LEVEL_WEIGHT,
  PRIMARY_ROLE,
  SECONDARY_ROLE,
} from "./params.ts";

// Effective labels (ADR-T03-3) and the credit each node gets from a
// problem (ADR-T09-1).

export interface LabelFact {
  problemId: string;
  nodeId: string;
  role: string;
  confidence: number;
  source: string;
  agentRunId: number | null;
}

export interface EffectiveLabel {
  nodeId: string;
  role: "primary" | "secondary";
  confidence: number;
}

export interface Credit {
  success: Map<string, number>;
  failure: Map<string, number>;
}

const PRECEDENCE: Record<string, number> = { manual: 3, agent: 2, "judge-tag": 1 };
const precedence = (source: string) => PRECEDENCE[source] ?? 0;

function effectiveOf(labels: readonly LabelFact[], taxonomy: Taxonomy): EffectiveLabel[] {
  // Agent: only the latest run (ADR-T03-3, rule 4).
  const latestRun = Math.max(-Infinity, ...labels.map((l) => l.agentRunId ?? -Infinity));
  const live = labels.filter((l) => l.source !== "agent" || l.agentRunId === latestRun);
  // Same node in several sources: the highest source wins (rule 3).
  const byNode = new Map<string, LabelFact>();
  for (const l of live) {
    if (!taxonomy.nodes.has(l.nodeId)) continue;
    const seen = byNode.get(l.nodeId);
    if (seen === undefined || precedence(l.source) > precedence(seen.source))
      byNode.set(l.nodeId, l);
  }
  // Primaries: only those of the highest source with a primary in the dimension (rule 2).
  const top = new Map<Dimension, number>();
  const dimensionOf = (id: string) => (taxonomy.nodes.get(id) as TaxonomyNode).dimension;
  for (const l of live) {
    if (l.role !== "primary" || !taxonomy.nodes.has(l.nodeId)) continue;
    const d = dimensionOf(l.nodeId);
    top.set(d, Math.max(top.get(d) ?? 0, precedence(l.source)));
  }
  return [...byNode.values()]
    .map((l) => ({
      nodeId: l.nodeId,
      role:
        l.role === "primary" && precedence(l.source) === top.get(dimensionOf(l.nodeId))
          ? ("primary" as const)
          : ("secondary" as const),
      confidence: l.confidence,
    }))
    .sort((a, b) => (a.nodeId < b.nodeId ? -1 : 1));
}

/** Problem id → its effective labels, sorted by node id. */
export function effectiveLabels(
  labels: readonly LabelFact[],
  taxonomy: Taxonomy,
): Map<string, EffectiveLabel[]> {
  const byProblem = new Map<string, LabelFact[]>();
  for (const l of labels) {
    const list = byProblem.get(l.problemId);
    if (list === undefined) byProblem.set(l.problemId, [l]);
    else list.push(l);
  }
  return new Map([...byProblem].map(([id, list]) => [id, effectiveOf(list, taxonomy)]));
}

/**
 * Labels of a problem missed in a contest: no agent ever saw it, so its
 * Codeforces tags count as primaries of confidence 1 (ADR-T09-1).
 */
export function missedLabels(tags: readonly string[], taxonomy: Taxonomy): EffectiveLabel[] {
  const nodes = new Set(tags.flatMap((tag) => mapTag(taxonomy, "codeforces", tag) ?? []));
  return [...nodes].sort().map((nodeId) => ({ nodeId, role: "primary" as const, confidence: 1 }));
}

function levelWeight(node: TaxonomyNode): number {
  return node.level === null ? IDEA_WEIGHT : LEVEL_WEIGHT[node.level];
}

/** Calls `visit(id, factor)` on the node and each ancestor, halving per level. */
function climb(taxonomy: Taxonomy, from: string, visit: (id: string, factor: number) => void) {
  let id: string | null = from;
  let factor = 1;
  while (id !== null) {
    visit(id, factor);
    factor *= ANCESTOR_FACTOR;
    id = taxonomy.nodes.get(id)?.parent ?? null;
  }
}

export function nodeCredit(labels: readonly EffectiveLabel[], taxonomy: Taxonomy): Credit {
  const success = new Map<string, number>();
  const failure = new Map<string, number>();
  const counted: { label: EffectiveLabel; node: TaxonomyNode }[] = [];
  for (const label of labels) {
    const node = taxonomy.nodes.get(label.nodeId);
    if (node === undefined || node.dimension === "pitfall") continue;
    counted.push({ label, node });
  }
  for (const { label, node } of counted) {
    const role = label.role === "primary" ? PRIMARY_ROLE : SECONDARY_ROLE;
    const base = role * label.confidence * levelWeight(node);
    climb(taxonomy, node.id, (id, f) => success.set(id, Math.max(success.get(id) ?? 0, base * f)));
  }
  // Failure: only primaries, split by confidence inside each dimension (ADR-T03-3).
  const totals = new Map<Dimension, number>();
  for (const { label, node } of counted) {
    if (label.role !== "primary") continue;
    totals.set(node.dimension, (totals.get(node.dimension) ?? 0) + label.confidence);
  }
  for (const { label, node } of counted) {
    if (label.role !== "primary") continue;
    const share = (label.confidence / (totals.get(node.dimension) ?? 1)) * levelWeight(node);
    climb(taxonomy, node.id, (id, f) => failure.set(id, (failure.get(id) ?? 0) + share * f));
  }
  return { success, failure };
}
