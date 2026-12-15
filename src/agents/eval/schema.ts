import { z } from "zod";

// Structured output schema for `lubu eval` (T07a, ADR-T07a-1).

export const EVAL_SCHEMA_ID = "attempt-eval";
export const EVAL_SCHEMA_VERSION = 1;

export const EvalPitfallSchema = z.object({
  node_id: z.string().min(1),
  evidence: z.string().min(1),
});

export const WriteupReviewSchema = z.object({
  logical_gaps: z.array(z.string().min(1)),
  unclear_points: z.array(z.string().min(1)),
});

export const EvalAnswerSchema = z.object({
  summary: z.string().min(1),
  time_complexity: z.string().min(1),
  space_complexity: z.string().min(1),
  bottlenecks: z.array(z.string().min(1)),
  pitfalls: z.array(EvalPitfallSchema),
  writeup_review: WriteupReviewSchema.nullable(),
  socratic_questions: z.array(z.string().min(1)).min(1),
});

export type EvalAnswer = z.infer<typeof EvalAnswerSchema>;
