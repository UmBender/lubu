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

function compare(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** Site (null last), then method, then id. */
function byGroupThenId(a: PendingProblem, b: PendingProblem): number {
  if (a.site !== b.site) {
    if (a.site === null) return 1;
    if (b.site === null) return -1;
    return compare(a.site, b.site);
  }
  return compare(a.method, b.method) || compare(a.problemId, b.problemId);
}

/** The pending problems ordered by site (null last), method and id. */
export async function listPendingProblems(
  db: Kysely<Database>,
  filter: PendingFilter = {},
): Promise<PendingProblem[]> {
  let query = db.selectFrom("problem_lookup").selectAll();
  if (filter.site !== undefined) query = query.where("site", "=", filter.site);
  if (filter.method !== undefined) query = query.where("method", "=", filter.method);
  const rows = await query.execute();

  const refs = new Map<string, Set<string>>();
  const attempts = await db
    .selectFrom("attempt")
    .select(["problem_id", "source_ref"])
    .where("source_ref", "is not", null)
    .where("problem_id", "in", (eb) => eb.selectFrom("problem_lookup").select("problem_id"))
    .execute();
  for (const { problem_id, source_ref } of attempts) {
    if (source_ref === null) continue;
    const set = refs.get(problem_id) ?? new Set<string>();
    set.add(source_ref);
    refs.set(problem_id, set);
  }

  return rows
    .map((row): PendingProblem => ({
      problemId: row.problem_id,
      site: row.site,
      method: row.method as LookupMethod,
      contestName: row.contest_name,
      division: row.division,
      idx: row.idx,
      name: row.name,
      sourceRefs: [...(refs.get(row.problem_id) ?? [])].sort(compare),
    }))
    .sort(byGroupThenId);
}

/** How many problems wait for each site and method, in list order. */
export function pendingTotals(problems: readonly PendingProblem[]): PendingTotal[] {
  const totals: PendingTotal[] = [];
  for (const { site, method } of problems) {
    const last = totals.at(-1);
    if (last !== undefined && last.site === site && last.method === method) last.count += 1;
    else totals.push({ site, method, count: 1 });
  }
  return totals;
}
