import { sql } from "kysely";
import type { Migration } from "kysely/migration";

// Agent-estimated difficulty on the Codeforces rating scale (ADR-T13-1).
// Append-only; problem.difficulty stays reserved for judge ratings.
// ON DELETE CASCADE avoids breaking provisional local problem resolution (T04).

const UP = [
  `CREATE TABLE difficulty_estimate (
    id INTEGER PRIMARY KEY,
    problem_id TEXT NOT NULL REFERENCES problem (id) ON DELETE CASCADE,
    rating INTEGER NOT NULL CHECK (rating >= 800 AND rating <= 3500 AND rating % 100 = 0),
    confidence REAL NOT NULL CHECK (confidence > 0 AND confidence <= 1),
    agent_run_id INTEGER NOT NULL REFERENCES agent_run (id),
    created_at TEXT NOT NULL
  ) STRICT`,
  `CREATE INDEX difficulty_estimate_problem ON difficulty_estimate (problem_id, created_at, id)`,
];

export const difficultyEstimate: Migration = {
  async up(db) {
    for (const statement of UP) await sql.raw(statement).execute(db);
  },
  async down(db) {
    await sql.raw("DROP TABLE difficulty_estimate").execute(db);
  },
};
