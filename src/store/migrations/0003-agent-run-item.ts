import { sql } from "kysely";
import type { Migration } from "kysely/migration";

// One row per problem of a batched agent call (ADR-T08-1). problem_id has no
// foreign key: the call is history, and a provisional problem it named may
// later be resolved and deleted (ADR-T02-2).

const UP = [
  `CREATE TABLE agent_run_item (
    agent_run_id INTEGER NOT NULL REFERENCES agent_run (id),
    problem_id TEXT NOT NULL,
    input_sha256 TEXT NOT NULL
      CHECK (length(input_sha256) = 64 AND input_sha256 NOT GLOB '*[^0-9a-f]*'),
    status TEXT NOT NULL CHECK (status IN ('ok', 'invalid-output', 'missing', 'failed')),
    error TEXT,
    PRIMARY KEY (agent_run_id, problem_id)
  ) STRICT`,
  `CREATE INDEX agent_run_item_problem ON agent_run_item (problem_id, input_sha256)`,
];

export const agentRunItem: Migration = {
  async up(db) {
    for (const statement of UP) await sql.raw(statement).execute(db);
  },
  async down(db) {
    await sql.raw("DROP TABLE agent_run_item").execute(db);
  },
};
