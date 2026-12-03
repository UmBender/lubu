import type { Kysely } from "kysely";
import type { Database } from "../store/schema.ts";
import type { Identity } from "./identity.ts";

// The problem rows an attempt needs, written by the importer, `lubu submit`
// and `lubu commit`.

/** The problem an id points to, following `problem_alias` (T04). */
export function followAlias(db: Kysely<Database>, id: string): Promise<string> {
  void db;
  throw new Error(`todo ${id}`);
}

/**
 * Creates the contest, problem and lookup of an identity when missing, and
 * returns the problem its attempts point to.
 */
export function ensureProblemRows(
  db: Kysely<Database>,
  identity: Identity,
  source: "comp" | "lubu",
  now: string,
): Promise<string> {
  void db;
  throw new Error(`todo ${identity.problemId} ${source} ${now}`);
}
