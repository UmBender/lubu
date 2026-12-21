import { sql } from "kysely";
import type { Migration } from "kysely/migration";

// Aggregated contest peer benchmarks per (problem, contest, rating band) (T30, ADR-T30-1).
// Stores only aggregated quantiles and counts; never third-party handles or submissions.

const UP = [
  `CREATE TABLE contest_peer_benchmark (
    problem_id TEXT NOT NULL REFERENCES problem (id) ON DELETE CASCADE,
    contest_id TEXT NOT NULL REFERENCES contest (id) ON DELETE CASCADE,
    band TEXT NOT NULL CHECK (band IN ('peer', 'higher')),
    median_minutes REAL NOT NULL CHECK (median_minutes >= 0),
    p25_minutes REAL NOT NULL CHECK (p25_minutes >= 0),
    p75_minutes REAL NOT NULL CHECK (p75_minutes >= 0),
    sample_size INTEGER NOT NULL CHECK (sample_size > 0),
    rating_low INTEGER NOT NULL,
    rating_high INTEGER NOT NULL CHECK (rating_high >= rating_low),
    source TEXT NOT NULL,
    fetched_at TEXT NOT NULL,
    PRIMARY KEY (problem_id, contest_id, band),
    CHECK (p25_minutes <= median_minutes AND median_minutes <= p75_minutes)
  ) STRICT`,
  `CREATE INDEX contest_peer_benchmark_contest ON contest_peer_benchmark (contest_id)`,
];

const DOWN = [`DROP TABLE contest_peer_benchmark`];

export const peerBenchmark: Migration = {
  async up(db) {
    for (const statement of UP) await sql.raw(statement).execute(db);
  },
  async down(db) {
    for (const statement of DOWN) await sql.raw(statement).execute(db);
  },
};
