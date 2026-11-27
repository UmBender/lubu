import type { Taxonomy } from "../taxonomy/types.ts";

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

/** Problem id → its effective labels, sorted by node id. */
export function effectiveLabels(
  _labels: readonly LabelFact[],
  _taxonomy: Taxonomy,
): Map<string, EffectiveLabel[]> {
  throw new Error("todo");
}

export function nodeCredit(_labels: readonly EffectiveLabel[], _taxonomy: Taxonomy): Credit {
  throw new Error("todo");
}
