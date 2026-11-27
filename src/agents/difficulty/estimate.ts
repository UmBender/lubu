import type { Kysely } from "kysely";
import type { Clock } from "../../core/clock.ts";
import type { Database } from "../../store/schema.ts";
import type { Taxonomy } from "../../taxonomy/types.ts";
import type { AgentRunner } from "../runner.ts";
import type { EstimateCandidate } from "./input.ts";

export const DEFAULT_ESTIMATE_MODEL = "gemini-4-neon-high";
export const DEFAULT_ESTIMATE_BATCH = 4;

export interface EstimateOptions {
  db: Kysely<Database>;
  dataDir: string;
  taxonomy: Taxonomy;
  runner: AgentRunner;
  clock: Clock;
  model: string;
  statement: (candidate: EstimateCandidate) => Promise<string | null>;
  only?: readonly string[];
  limit?: number;
  force?: boolean;
  dryRun?: boolean;
  batch?: number;
}

export type EstimateOutcome =
  | {
      problemId: string;
      site: string;
      status: "estimated";
      rating: number;
      confidence: number;
      comparable: string[];
      reason: string;
    }
  | { problemId: string; site: string; status: "skipped" | "failed"; reason: string }
  | { problemId: string; site: string; status: "cached" | "pending" };

export interface EstimateCallSummary {
  model: string;
  problems: number;
  status: "ok" | "invalid-output" | "failed";
  inputTokens: number | null;
}

export interface EstimateReport {
  outcomes: EstimateOutcome[];
  calls: EstimateCallSummary[];
  stoppedByQuota: boolean;
  dryRun: boolean;
}

export async function estimateDifficulties(_options: EstimateOptions): Promise<EstimateReport> {
  throw new Error("todo");
}
