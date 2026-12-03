import type { Kysely } from "kysely";
import type { Database } from "../store/schema.ts";
import type { Identity } from "./identity.ts";

// The problem rows an attempt needs, written by the importer, `lubu submit`
// and `lubu commit`.

/** The problem an id points to, following `problem_alias` (T04). */
export async function followAlias(db: Kysely<Database>, id: string): Promise<string> {
  let current = id;
  for (let hop = 0; hop < 10; hop++) {
    const alias = await db
      .selectFrom("problem_alias")
      .select("problem_id")
      .where("alias", "=", current)
      .executeTakeFirst();
    if (alias === undefined) return current;
    current = alias.problem_id;
  }
  return current;
}

/**
 * Creates the contest, problem and lookup of an identity when missing, and
 * returns the problem its attempts point to.
 */
export async function ensureProblemRows(
  db: Kysely<Database>,
  identity: Identity,
  source: "comp" | "lubu",
  now: string,
): Promise<string> {
  const problemId = await followAlias(db, identity.problemId);
  // An alias points to a problem the sync already wrote.
  if (problemId !== identity.problemId) return problemId;
  if (identity.contest !== null) {
    await db
      .insertInto("contest")
      .values({
        id: identity.contest.id,
        site: identity.contest.site,
        name: identity.contest.name,
        metadata_source: source,
        created_at: now,
        updated_at: now,
      })
      .onConflict((oc) => oc.doNothing())
      .execute();
  }
  await db
    .insertInto("problem")
    .values({
      id: problemId,
      site: identity.site,
      code: identity.code,
      contest_id: identity.contest?.id ?? null,
      idx: identity.idx,
      name: identity.name,
      url: identity.url,
      metadata_source: source,
      created_at: now,
      updated_at: now,
    })
    .onConflict((oc) => oc.doNothing())
    .execute();
  if (identity.lookup !== null) {
    const { lookup } = identity;
    await db
      .insertInto("problem_lookup")
      .values({
        problem_id: problemId,
        source,
        site: lookup.site,
        method: lookup.method,
        contest_name: lookup.contestName,
        division: lookup.division,
        idx: lookup.idx,
        name: lookup.name,
        created_at: now,
      })
      .onConflict((oc) => oc.doNothing())
      .execute();
  }
  return problemId;
}
