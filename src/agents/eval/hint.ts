import type { Kysely } from "kysely";
import type { Clock } from "../../core/clock.ts";
import type { Database } from "../../store/schema.ts";
import type { Taxonomy } from "../../taxonomy/types.ts";
import type { AgentRunner, Effort } from "../runner.ts";
import type { HintLevel, HintResult } from "./hint-schema.ts";

// Progressive Socratic hints (`lubu eval --hint`, T07d, ADR-T07d-1).

/** The question that led to this level and my answer to it (null when skipped). */
export interface HintPrevious {
  question: string;
  answer: string | null;
}

export interface HintOptions {
  db: Kysely<Database>;
  dataDir: string;
  taxonomy: Taxonomy;
  runner: AgentRunner;
  clock: Clock;
  attemptId: number;
  model: string;
  effort: Effort;
  writeup: string | null;
  level: HintLevel;
  previous: HintPrevious | null;
  force?: boolean;
  dryRun?: boolean;
}

export type HintOutcome =
  | { status: "hinted" | "cached"; attemptId: number; problemId: string; result: HintResult }
  | { status: "dry-run"; attemptId: number; problemId: string; prompt: string }
  | { status: "failed" | "quota"; attemptId: number; problemId: string; error: string };

/** Asks for one hint level of one stored attempt, caching in `agent_run` + `evaluation`. */
export function hintAttempt(_options: HintOptions): Promise<HintOutcome> {
  return Promise.reject(new Error("todo"));
}
