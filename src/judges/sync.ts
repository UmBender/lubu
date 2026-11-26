import type { Kysely } from "kysely";
import type { Clock } from "../core/clock.ts";
import type { Database, LookupMethod } from "../store/schema.ts";
import type { Taxonomy } from "../taxonomy/types.ts";
import type { JudgeHttp } from "./http.ts";

// `lubu sync judges` (T04): judge metadata, provisional problems, my old
// submissions and judge tags, one transaction per source (ADR-T04-1,
// ADR-T04-2).

export const SOURCES = ["codeforces", "atcoder", "cses"] as const;
export type SourceId = (typeof SOURCES)[number];

export interface Handles {
  codeforces?: string;
  atcoder?: string;
}

export interface SyncOptions {
  db: Kysely<Database>;
  http: JudgeHttp;
  clock: Clock;
  taxonomy: Taxonomy;
  handles: Handles;
  /** Which sources to run, in this order (default: all). */
  sources?: readonly SourceId[];
}

export interface SourceReport {
  source: SourceId;
  status: "ok" | "failed";
  error: string | null;
  warnings: string[];
  problemsUpdated: number;
  problemsCreated: number;
  attemptsAdded: number;
  participationsAdded: number;
  labelsWritten: number;
  unmappedTags: string[];
}

/** One provisional problem the sync tried to resolve. */
export interface Resolution {
  problemId: string;
  method: LookupMethod;
  /** The real problem, or null when it stayed provisional. */
  target: string | null;
  reason: string | null;
}

export interface PendingCount {
  site: string | null;
  method: LookupMethod;
  count: number;
}

export interface SiteLabels {
  site: string;
  problems: number;
  /** Problems with at least one label of any source. */
  labelled: number;
}

export interface SyncReport {
  sources: SourceReport[];
  resolutions: Resolution[];
  /** Provisional problems still waiting after the sync, by site and method. */
  pending: PendingCount[];
  labels: SiteLabels[];
}

export async function syncJudges(options: SyncOptions): Promise<SyncReport> {
  void options;
  return Promise.reject(new Error("todo"));
}
