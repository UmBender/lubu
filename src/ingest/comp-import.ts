import type { Kysely } from "kysely";
import type { Clock } from "../core/clock.ts";
import type { Env } from "../store/data-dir.ts";
import type { Database } from "../store/schema.ts";
import type { ImportRules, Override } from "./config.ts";
import type { Identity } from "./identity.ts";
import type { LayoutId } from "./layout.ts";

// `lubu import comp`: one presumed-AC attempt per main solution of ~/comp
// (ADR-T01-1, ADR-T02-1, ADR-T02-2, ADR-T02-3).

/**
 * inserted: a new attempt; unchanged: already imported as is; moved: the
 * attempt of this path and code now points to another problem; present:
 * the same problem and code came from elsewhere (another path, `lubu commit`).
 */
export type SolutionStatus = "inserted" | "unchanged" | "moved" | "present";

export interface ImportedSolution {
  path: string;
  unit: string;
  /** The commit that first added the file. */
  commit: string;
  subject: string;
  /** Author date of that commit, ISO 8601 UTC (an upper bound). */
  date: string;
  layout: LayoutId;
  language: string;
  sha256: string;
  identity: Identity;
  /** The problem the attempt points to (the identity's, through aliases). */
  problemId: string;
  status: SolutionStatus;
}

export interface ExcludedFile {
  path: string;
  /** "root refs/", "dir atcoder", "file base.cpp", "commit <hash>", "auxiliary", "no-output", "no-layout" or "override". */
  rule: string;
  reason: string;
}

export interface ImportReport {
  repo: string;
  ref: string;
  head: string;
  solutions: ImportedSolution[];
  excluded: ExcludedFile[];
  /** Tracked files that are not source code. */
  nonSource: number;
  /** Provisional problems deleted because no attempt points to them anymore. */
  removedProvisional: number;
}

export interface ImportOptions {
  repo: string;
  ref: string;
  /** Environment of the git commands. */
  env: Env;
  rules: ImportRules;
  overrides: readonly Override[];
  db: Kysely<Database>;
  dataDir: string;
  clock: Clock;
}

export function importComp(options: ImportOptions): Promise<ImportReport> {
  void options;
  return Promise.reject(new Error("todo"));
}
