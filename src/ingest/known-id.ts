import { existsSync } from "node:fs";
import type { Kysely } from "kysely";
import { sameTitle } from "../judges/names.ts";
import { openDatabaseReadOnly } from "../store/db.ts";
import type { Database } from "../store/schema.ts";
import { followAlias } from "./problem-rows.ts";

// The judge id the database already knows for a gempro list item, so that
// `lubu commit` does not write the provisional one (ADR-T15-1). Reads only.

export interface ListItem {
  /** The provisional `local:` id the path and title give. */
  id: string;
  /** The list as the title names it. */
  list: string | null;
  /** The item folder. */
  item: string | null;
}

/** The only problem numbered `item` in the only gempro list titled `list`. */
async function inList(db: Kysely<Database>, wanted: ListItem): Promise<string | null> {
  const { list, item } = wanted;
  if (list === null || item === null || !/^\d+$/.test(item)) return null;
  const parents = await db
    .selectFrom("contest")
    .select(["id", "name", "kind"])
    .where("site", "=", "gempro")
    .execute();
  // A contest of the same title makes the list as uncertain as a second list.
  const [only, other] = parents.filter((p) => sameTitle(list, p.name));
  if (only?.kind !== "list" || other !== undefined) return null;
  const [problem, second] = await db
    .selectFrom("problem")
    .select("id")
    .where("contest_id", "=", only.id)
    .where("idx", "=", String(Number(item)))
    .execute();
  return second === undefined ? (problem?.id ?? null) : null;
}

/** The known id of a list item, or null when there is none or several. */
export async function knownGemproId(
  db: Kysely<Database>,
  wanted: ListItem,
): Promise<string | null> {
  const aliased = await followAlias(db, wanted.id);
  return aliased === wanted.id ? inList(db, wanted) : aliased;
}

/** `knownGemproId` over a database file opened read-only; null without one. */
export async function lookupGemproId(file: string, wanted: ListItem): Promise<string | null> {
  if (!existsSync(file)) return null;
  const db = openDatabaseReadOnly(file);
  try {
    return await knownGemproId(db, wanted);
  } finally {
    await db.destroy();
  }
}
