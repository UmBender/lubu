import type { Kysely } from "kysely";
import type { Clock } from "../../core/clock.ts";
import type { Database } from "../../store/schema.ts";
import type { Taxonomy } from "../../taxonomy/types.ts";
import type { AgentRunner } from "../runner.ts";
import type { Candidate, Tier } from "./input.ts";
import type { Labelling } from "./schema.ts";

// `lubu classify` (T08, ADR-T08-1): batches of problems per agent call,
// each item validated, cached and escalated on its own.

/** Until the pilot (T08, AC-10) picks them. */
export const DEFAULT_CLASSIFY_MODELS = {
  simple: "gemini-3.8-flash-low",
  strong: "claude-sonnet-5-5-high",
} as const;

export const DEFAULT_BATCH = { simple: 10, strong: 4 } as const;

/** Below this best subject primary confidence, the simple tier escalates. */
export const LOW_CONFIDENCE = 0.6;

export interface ClassifyOptions {
  db: Kysely<Database>;
  dataDir: string;
  taxonomy: Taxonomy;
  runner: AgentRunner;
  clock: Clock;
  models: { simple: string; strong: string };
  /** The statement of a problem, read now and never stored; null when there is none. */
  statement: (candidate: Candidate) => Promise<string | null>;
  only?: readonly string[];
  limit?: number;
  force?: boolean;
  dryRun?: boolean;
  /** Send every problem to this tier, without escalation (the pilot). */
  tier?: Tier;
  batch?: { simple: number; strong: number };
}

export type Outcome =
  | {
      problemId: string;
      site: string;
      status: "classified";
      tier: Tier;
      model: string;
      escalated: boolean;
      lowConfidence: boolean;
      labelling: Labelling;
    }
  | { problemId: string; site: string; status: "skipped" | "failed"; reason: string }
  | { problemId: string; site: string; status: "cached" | "pending" };

export interface CallSummary {
  tier: Tier;
  model: string;
  problems: number;
  status: "ok" | "invalid-output" | "failed";
  inputTokens: number | null;
}

export interface ClassifyReport {
  outcomes: Outcome[];
  calls: CallSummary[];
  stoppedByQuota: boolean;
  dryRun: boolean;
}

export async function classifyProblems(options: ClassifyOptions): Promise<ClassifyReport> {
  void options;
  return Promise.reject(new Error("todo"));
}
