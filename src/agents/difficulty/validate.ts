import { RATING_MAX, RATING_MIN } from "../../skills/params.ts";
import type { EstimateItem } from "./schema.ts";

/** Reasons an agent difficulty estimate breaks the rules; empty when valid. */
export function validateEstimate(
  item: Omit<EstimateItem, "problem">,
  referenceIds: ReadonlySet<string>,
): string[] {
  const reasons: string[] = [];
  if (!Number.isInteger(item.rating) || item.rating < RATING_MIN || item.rating > RATING_MAX) {
    reasons.push(`rating ${item.rating} must be an integer in [${RATING_MIN}, ${RATING_MAX}]`);
  } else if (item.rating % 100 !== 0) {
    reasons.push(`rating ${item.rating} must be a multiple of 100`);
  }
  if (!Number.isFinite(item.confidence) || item.confidence <= 0 || item.confidence > 1) {
    reasons.push(`confidence ${item.confidence} must be in (0, 1]`);
  }
  for (const id of item.comparable) {
    if (!referenceIds.has(id)) reasons.push(`unknown comparable reference ${id}`);
  }
  if (item.reason.trim() === "") {
    reasons.push("reason must not be empty");
  }
  return reasons;
}
