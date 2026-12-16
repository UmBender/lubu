import { z } from "zod";

// Structured output of `lubu eval --stress` (T07c, ADR-T07c-1).

export const STRESS_SCHEMA_ID = "attempt-stress";
export const STRESS_SCHEMA_VERSION = 1;
export const PROPOSAL_PROMPT_ID = "attempt-stress-proposal";
export const QUESTIONS_PROMPT_ID = "attempt-stress";

const ProgramsSchema = z.strictObject({
  generator_cpp: z.string().min(1),
  brute_cpp: z.string().min(1),
  max_tests: z.number().int().min(1),
});

const DirectSchema = z.strictObject({
  input: z.string().min(1),
  expected_output: z.string(),
});

/** First call: the two programs, or one input that should break the solution. */
export const StressProposalSchema = z.strictObject({
  unique_output: z.boolean(),
  proposal: z.union([ProgramsSchema, DirectSchema]),
});

export type StressProposal = z.infer<typeof StressProposalSchema>;

/** Second call: only questions about the proven counterexample. */
export const StressQuestionsSchema = z.strictObject({
  socratic_questions: z.array(z.string().min(1)).min(1).max(5),
});

export type StressQuestions = z.infer<typeof StressQuestionsSchema>;

export const CounterexampleSchema = z.object({
  failure: z.enum(["WA", "RE", "TLE"]),
  detail: z.string(),
  input: z.string(),
  expected: z.string(),
  actual: z.string(),
  /** Of the generator; null for a direct counterexample. */
  seed: z.number().nullable(),
  size: z.number().nullable(),
});

export type Counterexample = z.infer<typeof CounterexampleSchema>;

/** What is stored in `evaluation`: enough to repeat the run. */
export const StressResultSchema = StressProposalSchema.extend({
  samples_checked: z.number(),
  tests: z.number(),
  stopped: z.enum(["counterexample", "tests", "time"]),
  counterexample: CounterexampleSchema.nullable(),
  socratic_questions: z.array(z.string()),
});

export type StressResult = z.infer<typeof StressResultSchema>;

const MAX_QUOTE_CHARS = 60;

const squash = (text: string) => text.replace(/\s+/g, " ").trim();

/** True when the text repeats a long piece of the statement (ADR-0003). */
export function quotesStatement(text: string, statement: string): boolean {
  const from = squash(statement);
  const where = squash(text);
  for (let i = 0; i + MAX_QUOTE_CHARS <= from.length; i++) {
    if (where.includes(from.slice(i, i + MAX_QUOTE_CHARS))) return true;
  }
  return false;
}
