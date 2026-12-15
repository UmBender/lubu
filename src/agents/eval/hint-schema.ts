import { z } from "zod";

// Structured output of the progressive hints of `lubu eval --hint` (T07d, ADR-T07d-1).

export const HINT_SCHEMA_ID = "attempt-hint";
export const HINT_SCHEMA_VERSION = 1;

export type HintLevel = 1 | 2 | 3;

export const HintLevelSchema = z.union([z.literal(1), z.literal(2), z.literal(3)]);

/** What the agent answers: the hint of the asked level and a question back. */
export const HintAnswerSchema = z.object({
  level: HintLevelSchema,
  hint: z.string().min(1),
  follow_up_question: z.string().min(1),
});

export type HintAnswer = z.infer<typeof HintAnswerSchema>;

/** What is stored: the answer plus the question and my answer that led to it. */
export const HintResultSchema = HintAnswerSchema.extend({
  previous_question: z.string().nullable(),
  previous_answer: z.string().nullable(),
});

export type HintResult = z.infer<typeof HintResultSchema>;

export type HintCheck = { ok: true; value: HintAnswer } | { ok: false; error: string };

/** Accepts only the asked level and only prose: no fenced code block anywhere. */
export function checkHintAnswer(_answer: HintAnswer, _asked: HintLevel): HintCheck {
  throw new Error("todo");
}
