import type { Kysely } from "kysely";
import type { Clock } from "../../core/clock.ts";
import type { Rng } from "../../core/rng.ts";
import type { StatementSource } from "../../judges/statements.ts";
import type { Database } from "../../store/schema.ts";
import type { AgentRunner, Effort } from "../runner.ts";
import type { ProgramBench } from "./programs.ts";
import type { Sample } from "./samples.ts";
import type { StressResult } from "./stress-schema.ts";

// Stress test of a failed attempt (`lubu eval --stress`, T07c, ADR-T07c-1).

export interface StressOptions {
  db: Kysely<Database>;
  dataDir: string;
  bench: ProgramBench;
  runner: AgentRunner;
  clock: Clock;
  rng: Rng;
  attemptId: number;
  model: string;
  effort: Effort;
  samples: readonly Sample[];
  /** Reads the statement now; it is never stored (ADR-0003). */
  statement: (problem: StatementSource) => Promise<string | null>;
  force?: boolean;
  dryRun?: boolean;
}

export type StressOutcome = { attemptId: number; problemId: string } & (
  | { status: "stressed" | "cached"; result: StressResult }
  | { status: "dry-run"; prompt: string }
  | {
      status: "failed" | "quota";
      error: string;
      /** A proven counterexample whose questions could not be asked. */
      unfinished: StressResult | null;
    }
);

export function stressAttempt(_options: StressOptions): Promise<StressOutcome> {
  throw new Error("todo");
}
