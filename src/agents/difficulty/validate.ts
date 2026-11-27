import type { EstimateItem } from "./schema.ts";

/** Reasons an agent difficulty estimate breaks the rules; empty when valid. */
export function validateEstimate(
  _item: Omit<EstimateItem, "problem">,
  _referenceIds: ReadonlySet<string>,
): string[] {
  throw new Error("todo");
}
