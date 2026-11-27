import type { Kysely } from "kysely";
import type { Database } from "../../store/schema.ts";
import type { Taxonomy } from "../../taxonomy/types.ts";
import type { SolvedCfRef } from "./references.ts";

export const ESTIMATE_SITES = ["local", "gempro", "dmoj", "cf", "atcoder"] as const;

export interface EstimateCandidate {
  problemId: string;
  site: string;
  problemCode: string;
  url: string | null;
  title: string | null;
  contestName: string | null;
  idx: string | null;
  tags: string[];
  code: { text: string; language: string | null; truncated: boolean } | null;
}

export interface LoadedDifficultyContext {
  candidates: EstimateCandidate[];
  pool: SolvedCfRef[];
  nodesByProblem: Map<string, Set<string>>;
  centerRating: number;
}

export interface PilotCandidate {
  problemId: string;
  site: string;
  actualRating: number;
  title: string | null;
  contestName: string | null;
  idx: string | null;
  tags: string[];
  code: { text: string; language: string | null; truncated: boolean };
}

export async function loadEstimateContext(
  _db: Kysely<Database>,
  _dataDir: string,
  _taxonomy: Taxonomy,
  _options: { only?: readonly string[] },
): Promise<LoadedDifficultyContext> {
  throw new Error("todo");
}

export async function loadPilotContext(
  _db: Kysely<Database>,
  _dataDir: string,
  _taxonomy: Taxonomy,
  _options: { only?: readonly string[] },
): Promise<{
  candidates: PilotCandidate[];
  pool: SolvedCfRef[];
  nodesByProblem: Map<string, Set<string>>;
  centerRating: number;
}> {
  throw new Error("todo");
}

export function estimateInputHash(_candidate: EstimateCandidate): string {
  throw new Error("todo");
}
