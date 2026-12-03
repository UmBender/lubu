import { z } from "zod";

// The answer of the difficulty estimate prompt (ADR-T13-1).
// Semantic bounds (rating multiple of 100 in [800, 3500], confidence in (0, 1],
// comparable subset of sent references) are checked by validate.ts.

export const EstimateItem = z.object({
  problem: z.string(),
  rating: z.number(),
  confidence: z.number(),
  comparable: z.array(z.string()),
  reason: z.string(),
});
export type EstimateItem = z.infer<typeof EstimateItem>;

/** One answer per batch: one result per target problem of the prompt. */
export const EstimateAnswer = z.object({ results: z.array(EstimateItem) });
export type EstimateAnswer = z.infer<typeof EstimateAnswer>;
