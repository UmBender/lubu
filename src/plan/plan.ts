import type { Kysely } from "kysely";
import type { Clock } from "../core/clock.ts";
import type { Database } from "../store/schema.ts";
import type { Taxonomy } from "../taxonomy/types.ts";
import type { CandidateCounts, PlanSettings, SelectedPlanItem } from "./types.ts";

// Orchestrates skill computation and plan selection (ADR-T10-1).

export interface GeneratePlanOptions {
  db: Kysely<Database>;
  taxonomy: Taxonomy;
  clock: Clock;
  settings: PlanSettings;
}

export interface PlanGeneration {
  generatorVersion: number;
  generatedAt: string;
  practiceEstimate: number;
  practiceUncertainty: number;
  contestEstimate: number;
  contestOffset: number;
  counts: CandidateCounts;
  items: SelectedPlanItem[];
}

export async function generatePlan(_options: GeneratePlanOptions): Promise<PlanGeneration> {
  throw new Error("todo");
}
