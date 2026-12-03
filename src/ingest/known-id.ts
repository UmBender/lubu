import type { Kysely } from "kysely";
import type { Database } from "../store/schema.ts";

// The judge id the database already knows for a gempro list item, so that
// `lubu commit` does not write the provisional one (ADR-T15-1). Reads only.

export interface ListItem {
  /** The provisional `local:` id the path and title give. */
  id: string;
  /** The list as the title names it. */
  list: string;
  /** The item folder. */
  item: string;
}

/** The known id of a list item, or null when there is none or several. */
export function knownGemproId(db: Kysely<Database>, wanted: ListItem): Promise<string | null> {
  void db;
  void wanted;
  throw new Error("todo");
}

/** `knownGemproId` over a database file opened read-only; null without one. */
export function lookupGemproId(file: string, wanted: ListItem): Promise<string | null> {
  void file;
  void wanted;
  throw new Error("todo");
}
