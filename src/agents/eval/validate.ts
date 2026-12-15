import type { Taxonomy } from "../../taxonomy/types.ts";
import type { EvalAnswer } from "./schema.ts";

export type EvalValidation = { ok: true; value: EvalAnswer } | { ok: false; error: string };

/** Checks that every pitfall node id exists in the taxonomy's pitfall dimension. */
export function validateEval(answer: EvalAnswer, taxonomy: Taxonomy): EvalValidation {
  const bad: string[] = [];
  for (const pitfall of answer.pitfalls) {
    const node = taxonomy.nodes.get(pitfall.node_id);
    if (node === undefined || node.dimension !== "pitfall") bad.push(pitfall.node_id);
  }
  if (bad.length > 0) {
    return { ok: false, error: `unknown or non-pitfall node id(s): ${bad.join(", ")}` };
  }
  return { ok: true, value: answer };
}
