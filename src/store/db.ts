import BetterSqlite3 from "better-sqlite3";
import { Kysely, SqliteDialect } from "kysely";
import { Migrator, type Migration } from "kysely/migration";
import { MIGRATIONS } from "./migrations/index.ts";
import type { Database } from "./schema.ts";

/** Opens (or creates) a database file, or ":memory:", with foreign keys on. */
export function openDatabase(file: string): Kysely<Database> {
  const sqlite = new BetterSqlite3(file);
  sqlite.pragma("foreign_keys = ON");
  if (file !== ":memory:") sqlite.pragma("journal_mode = WAL");
  return new Kysely<Database>({ dialect: new SqliteDialect({ database: sqlite }) });
}

/** Opens an existing database file for reading: no migration, no write. */
export function openDatabaseReadOnly(file: string): Kysely<Database> {
  const sqlite = new BetterSqlite3(file, { readonly: true, fileMustExist: true });
  return new Kysely<Database>({ dialect: new SqliteDialect({ database: sqlite }) });
}

/** A migrator over the registered migrations (./migrations/index.ts). */
export function createMigrator(
  db: Kysely<Database>,
  migrations: Record<string, Migration> = MIGRATIONS,
): Migrator {
  return new Migrator({ db, provider: { getMigrations: () => Promise.resolve(migrations) } });
}

/** Applies every pending migration; returns their names, throws on failure. */
export async function migrateToLatest(
  db: Kysely<Database>,
  migrations: Record<string, Migration> = MIGRATIONS,
): Promise<string[]> {
  const { error, results = [] } = await createMigrator(db, migrations).migrateToLatest();
  if (error !== undefined) throw new Error("database migration failed", { cause: error });
  return results.filter((r) => r.status === "Success").map((r) => r.migrationName);
}
