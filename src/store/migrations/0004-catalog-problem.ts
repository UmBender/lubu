import { sql } from "kysely";
import type { Migration } from "kysely/migration";

// Public metadata of every problem of the Codeforces problem set and the
// CSES list (ADR-T09-1): the base of the CSES difficulty fit and of the
// problems suggested to check a skill estimate. Not only problems I tried,
// so it has no foreign key to problem.

const UP = [
  `CREATE TABLE catalog_problem (
    site TEXT NOT NULL,
    code TEXT NOT NULL,
    contest_id TEXT,
    idx TEXT,
    name TEXT,
    rating INTEGER,
    solved_count INTEGER CHECK (solved_count IS NULL OR solved_count >= 0),
    category TEXT,
    tags_json TEXT NOT NULL DEFAULT '[]'
      CHECK (json_valid(tags_json) AND json_type(tags_json) = 'array'),
    updated_at TEXT NOT NULL,
    PRIMARY KEY (site, code)
  ) STRICT`,
  `CREATE INDEX catalog_problem_rating ON catalog_problem (site, rating)`,
];

export const catalogProblem: Migration = {
  async up(db) {
    for (const statement of UP) await sql.raw(statement).execute(db);
  },
  async down(db) {
    await sql.raw("DROP TABLE catalog_problem").execute(db);
  },
};
