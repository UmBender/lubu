import type { Kysely } from "kysely";
import type { Clock } from "../core/clock.ts";
import type { Database } from "../store/schema.ts";
import type { OpenContest } from "./capture-problem.ts";

// `lubu contest start` and `lubu contest stop`: the participation I am doing,
// on any site (ADR-T06-1).

export type ContestMode = "live" | "virtual";

export interface ContestSpec {
  /** `<site>:<code>`; `local:<slug>` for a free name. */
  id: string;
  site: string;
  /** The code, or the free name starting with its site. */
  name: string;
  url: string | null;
}

export interface ContestAttempt {
  id: number;
  problemId: string;
  verdict: string;
}

/** The contest an id, a number, a URL or a free name means. */
export function parseContest(text: string, site?: string): ContestSpec {
  throw new Error(`todo ${text} ${site ?? ""}`);
}

export function openContest(db: Kysely<Database>): Promise<OpenContest | null> {
  void db;
  throw new Error("todo");
}

export function startContest(
  db: Kysely<Database>,
  spec: ContestSpec,
  mode: ContestMode,
  clock: Clock,
): Promise<{ contest: OpenContest; reopened: boolean }> {
  void db;
  throw new Error(`todo ${spec.id} ${mode} ${clock.now()}`);
}

export function stopContest(
  db: Kysely<Database>,
  clock: Clock,
): Promise<{ contest: OpenContest; attempts: ContestAttempt[] }> {
  void db;
  throw new Error(`todo ${clock.now()}`);
}

/** Letter (uppercase) → problem id, for the problems of a contest in the database. */
export function contestProblems(
  db: Kysely<Database>,
  contestId: string,
): Promise<Map<string, string>> {
  void db;
  throw new Error(`todo ${contestId}`);
}
