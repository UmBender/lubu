import { sql } from "kysely";
import type { Migration } from "kysely/migration";

// Local capture (T06, ADR-T06-1 and ADR-T06-2): what I write about an
// attempt, what the judge confirms, and the contest I am doing.

const UP = [
  `ALTER TABLE attempt ADD COLUMN note TEXT`,
  `ALTER TABLE attempt ADD COLUMN claimed_verdict TEXT CHECK (claimed_verdict IS NULL
    OR claimed_verdict IN ('AC', 'WA', 'TLE', 'MLE', 'RE', 'CE', 'PE', 'UNKNOWN'))`,
  `ALTER TABLE attempt ADD COLUMN verified_at TEXT`,
  `ALTER TABLE attempt ADD COLUMN uncaptured INTEGER NOT NULL DEFAULT 0
    CHECK (uncaptured IN (0, 1))`,
  `ALTER TABLE attempt ADD COLUMN commit_sha TEXT`,
  `ALTER TABLE participation ADD COLUMN captured_start_at TEXT`,
  `ALTER TABLE participation ADD COLUMN captured_end_at TEXT`,
  // At most one contest is open at a time.
  `CREATE UNIQUE INDEX participation_open ON participation (ifnull(captured_end_at, ''))
    WHERE captured_start_at IS NOT NULL AND captured_end_at IS NULL`,
];

const DOWN = [
  `DROP INDEX participation_open`,
  `ALTER TABLE participation DROP COLUMN captured_end_at`,
  `ALTER TABLE participation DROP COLUMN captured_start_at`,
  `ALTER TABLE attempt DROP COLUMN commit_sha`,
  `ALTER TABLE attempt DROP COLUMN uncaptured`,
  `ALTER TABLE attempt DROP COLUMN verified_at`,
  `ALTER TABLE attempt DROP COLUMN claimed_verdict`,
  `ALTER TABLE attempt DROP COLUMN note`,
];

export const capture: Migration = {
  async up(db) {
    for (const statement of UP) await sql.raw(statement).execute(db);
  },
  async down(db) {
    for (const statement of DOWN) await sql.raw(statement).execute(db);
  },
};
