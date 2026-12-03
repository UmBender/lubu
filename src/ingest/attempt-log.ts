import type { Kysely } from "kysely";
import type { Database } from "../store/schema.ts";
import type { OpenContest } from "./capture-problem.ts";

// `lubu log`: my recent attempts.

export interface LoggedAttempt {
  id: number;
  at: string;
  precision: string | null;
  verdict: string;
  claimedVerdict: string | null;
  problemId: string;
  origin: string;
  contestId: string | null;
  mode: string | null;
  failedTest: number | null;
  timeMs: number | null;
  memoryKb: number | null;
  message: string | null;
  note: string | null;
  externalId: string | null;
  uncaptured: boolean;
}

export function recentAttempts(
  db: Kysely<Database>,
  options: { limit: number; problem?: string },
): Promise<LoggedAttempt[]> {
  void db;
  throw new Error(`todo ${options.limit}`);
}

export function renderLog(attempts: readonly LoggedAttempt[], open: OpenContest | null): string {
  throw new Error(`todo ${attempts.length} ${open?.contestId ?? ""}`);
}
