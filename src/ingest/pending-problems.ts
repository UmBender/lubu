import type { Kysely } from "kysely";
import type { Database, LookupMethod } from "../store/schema.ts";

// The provisional problems still waiting for an identity: the `local:`
// problems with a `problem_lookup` row (ADR-T02-2). Read only.

export interface PendingProblem {
  problemId: string;
  /** The site the lookup aims at; null when the comp did not say. */
  site: string | null;
  method: LookupMethod;
  contestName: string | null;
  division: string | null;
  idx: string | null;
  name: string | null;
  /** The distinct `source_ref` of its attempts, sorted. */
  sourceRefs: string[];
}

export interface PendingFilter {
  site?: string;
  method?: LookupMethod;
}

export interface PendingTotal {
  site: string | null;
  method: LookupMethod;
  count: number;
}

/** The pending problems ordered by site (null last), method and id. */
export function listPendingProblems(
  _db: Kysely<Database>,
  _filter: PendingFilter = {},
): Promise<PendingProblem[]> {
  return Promise.reject(new Error("todo"));
}

/** How many problems wait for each site and method, in list order. */
export function pendingTotals(_problems: readonly PendingProblem[]): PendingTotal[] {
  throw new Error("todo");
}
