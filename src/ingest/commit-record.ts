import type { Kysely } from "kysely";
import type { Clock } from "../core/clock.ts";
import type { Env } from "../store/data-dir.ts";
import type { Database } from "../store/schema.ts";
import type { CommitPlan } from "./commit-message.ts";
import type { ImportRules } from "./config.ts";

// The accepted attempts of a commit `lubu commit` made (T11 AC-6, ADR-T06-1).

export interface CommitRecordOptions {
  repo: string;
  env: Env;
  rules: ImportRules;
  db: Kysely<Database>;
  dataDir: string;
  clock: Clock;
}

export interface CommitRecorded {
  /** New attempts. */
  added: number;
  /** Solutions whose accepted attempt was already there. */
  present: number;
}

export function recordCommit(
  options: CommitRecordOptions,
  plan: CommitPlan,
  sha: string,
): Promise<CommitRecorded> {
  throw new Error(`todo ${options.repo} ${plan.name} ${sha}`);
}
