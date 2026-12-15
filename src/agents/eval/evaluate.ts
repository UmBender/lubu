import type { Kysely } from "kysely";
import type { Clock } from "../../core/clock.ts";
import type { Database } from "../../store/schema.ts";
import type { Taxonomy } from "../../taxonomy/types.ts";
import type { AgentRunner, Effort } from "../runner.ts";
import type { EvalAnswer } from "./schema.ts";

export const DEFAULT_EVAL_AGY_MODEL = "gemini-4-neon-high";
export const DEFAULT_EVAL_CLAUDE_MODEL = "opus";
export const DEFAULT_EVAL_EFFORT: Effort = "high";

export interface EvaluateOptions {
  db: Kysely<Database>;
  dataDir: string;
  taxonomy: Taxonomy;
  runner: AgentRunner;
  clock: Clock;
  attemptId: number;
  model: string;
  effort: Effort;
  writeup: string | null;
  force?: boolean;
  dryRun?: boolean;
}

export type EvaluateOutcome =
  | { status: "evaluated" | "cached"; attemptId: number; problemId: string; result: EvalAnswer }
  | { status: "dry-run"; attemptId: number; problemId: string; prompt: string }
  | { status: "failed" | "quota"; attemptId: number; problemId: string; error: string };

export function evaluateAttempt(_options: EvaluateOptions): Promise<EvaluateOutcome> {
  return Promise.reject(new Error("todo"));
}
