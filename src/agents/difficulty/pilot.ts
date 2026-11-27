import type { Kysely } from "kysely";
import type { Clock } from "../../core/clock.ts";
import type { Database } from "../../store/schema.ts";
import type { Taxonomy } from "../../taxonomy/types.ts";
import type { AgentRunner } from "../runner.ts";
import type { EstimateCallSummary } from "./estimate.ts";

export interface PilotSample {
  problemId: string;
  site: string;
  actual: number;
  predicted: number;
  confidence: number;
  reason: string;
}

export interface PilotMetrics {
  n: number;
  mae: number;
  bias: number;
  correlation: number | null;
  worst: PilotSample[];
}

export interface PilotOptions {
  db: Kysely<Database>;
  dataDir: string;
  taxonomy: Taxonomy;
  runner: AgentRunner;
  clock: Clock;
  model: string;
  count: number;
  only?: readonly string[];
  batch?: number;
}

export interface PilotReport {
  requested: number;
  metrics: PilotMetrics;
  calls: EstimateCallSummary[];
  failed: number;
  stoppedByQuota: boolean;
}

export function computePilotMetrics(_samples: readonly PilotSample[]): PilotMetrics {
  throw new Error("todo");
}

export async function runPilot(_options: PilotOptions): Promise<PilotReport> {
  throw new Error("todo");
}
