import { sql } from "kysely";
import type { Migration } from "kysely/migration";

// Provisional problems of the comp import (ADR-T02-2): what each one waits
// for, and the alias from an old id to the real problem once resolved.

const UP = [
  `CREATE TABLE problem_lookup (
    problem_id TEXT PRIMARY KEY REFERENCES problem (id),
    source TEXT NOT NULL,
    site TEXT,
    method TEXT NOT NULL,
    contest_name TEXT,
    division TEXT,
    idx TEXT,
    name TEXT,
    created_at TEXT NOT NULL,
    CHECK (substr(problem_id, 1, 6) = 'local:')
  ) STRICT`,
  `CREATE INDEX problem_lookup_method ON problem_lookup (method)`,

  `CREATE TABLE problem_alias (
    alias TEXT PRIMARY KEY,
    problem_id TEXT NOT NULL REFERENCES problem (id),
    source TEXT NOT NULL,
    created_at TEXT NOT NULL,
    CHECK (alias <> problem_id)
  ) STRICT`,
];

export const problemLookup: Migration = {
  async up(db) {
    for (const statement of UP) await sql.raw(statement).execute(db);
  },
  async down(db) {
    for (const table of ["problem_alias", "problem_lookup"]) {
      await sql.raw(`DROP TABLE ${table}`).execute(db);
    }
  },
};
