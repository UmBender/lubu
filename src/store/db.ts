import type { Kysely } from "kysely";
import type { Migrator } from "kysely/migration";
import type { Database } from "./schema.ts";

/** Opens (or creates) a database file, or ":memory:", with foreign keys on. */
export function openDatabase(file: string): Kysely<Database> {
  void file;
  throw new Error("todo");
}

/** A migrator over the migrations registered in ./migrations/index.ts. */
export function createMigrator(db: Kysely<Database>): Migrator {
  void db;
  throw new Error("todo");
}

/** Applies every pending migration; returns their names, throws on failure. */
export async function migrateToLatest(db: Kysely<Database>): Promise<string[]> {
  void db;
  return Promise.reject(new Error("todo"));
}
