import { sql } from "kysely";
import type { Migration } from "kysely/migration";

// The debrief (T12a, ADR-T12a-1): why an attempt failed or what fixed it, and
// whether I still remember a problem. Append-only: the newest cause counts.

const UP = [
  `CREATE TABLE attempt_cause (
    id INTEGER PRIMARY KEY,
    attempt_id INTEGER NOT NULL REFERENCES attempt (id),
    role TEXT NOT NULL CHECK (role IN ('failure', 'fix')),
    node_id TEXT CHECK (node_id GLOB 'pit-*'),
    code TEXT CHECK (code IN ('misread', 'wrong-idea', 'implementation', 'unknown')),
    note TEXT,
    created_at TEXT NOT NULL,
    CHECK ((node_id IS NULL) <> (code IS NULL))
  ) STRICT`,
  `CREATE INDEX attempt_cause_newest ON attempt_cause (attempt_id, role, created_at, id)`,
  `CREATE TABLE problem_recall (
    id INTEGER PRIMARY KEY,
    problem_id TEXT NOT NULL REFERENCES problem (id),
    plan_item_id INTEGER REFERENCES plan_item (id),
    result TEXT NOT NULL CHECK (result IN ('remembered', 'forgot')),
    note TEXT,
    created_at TEXT NOT NULL
  ) STRICT`,
  `CREATE INDEX problem_recall_problem ON problem_recall (problem_id, created_at, id)`,
];

const DOWN = [`DROP TABLE problem_recall`, `DROP TABLE attempt_cause`];

export const review: Migration = {
  async up(db) {
    for (const statement of UP) await sql.raw(statement).execute(db);
  },
  async down(db) {
    for (const statement of DOWN) await sql.raw(statement).execute(db);
  },
};
