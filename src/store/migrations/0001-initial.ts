import { sql } from "kysely";
import type { Migration } from "kysely/migration";

// Initial schema (ADR-T03-2, docs/architecture/Modelo de dados.md).
// Released migrations are never edited: a change is a new migration.

const SHA256 = (column: string) =>
  `(${column} IS NULL OR (length(${column}) = 64 AND ${column} NOT GLOB '*[^0-9a-f]*'))`;

const UP = [
  `CREATE TABLE contest (
    id TEXT PRIMARY KEY,
    site TEXT NOT NULL,
    name TEXT NOT NULL,
    url TEXT,
    kind TEXT NOT NULL DEFAULT 'contest' CHECK (kind IN ('contest', 'list', 'training')),
    starts_at TEXT,
    duration_s INTEGER CHECK (duration_s IS NULL OR duration_s > 0),
    metadata_source TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    CHECK (substr(id, 1, length(site) + 1) = site || ':')
  ) STRICT`,

  `CREATE TABLE problem (
    id TEXT PRIMARY KEY,
    site TEXT NOT NULL,
    code TEXT NOT NULL,
    contest_id TEXT REFERENCES contest (id),
    idx TEXT,
    name TEXT,
    url TEXT,
    difficulty INTEGER,
    difficulty_scale TEXT
      CHECK (difficulty_scale IN ('cf-rating', 'atcoder-difficulty', 'manual')),
    summary TEXT,
    metadata_source TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    UNIQUE (site, code),
    CHECK (id = site || ':' || code),
    CHECK ((difficulty IS NULL) = (difficulty_scale IS NULL))
  ) STRICT`,

  `CREATE TABLE participation (
    id INTEGER PRIMARY KEY,
    contest_id TEXT NOT NULL REFERENCES contest (id),
    mode TEXT NOT NULL CHECK (mode IN ('live', 'virtual', 'practice')),
    started_at TEXT,
    rank INTEGER CHECK (rank IS NULL OR rank > 0),
    score REAL,
    penalty INTEGER,
    rating_before INTEGER,
    rating_after INTEGER,
    source TEXT NOT NULL,
    external_id TEXT,
    created_at TEXT NOT NULL,
    UNIQUE (contest_id, mode, started_at)
  ) STRICT`,

  `CREATE TABLE attempt (
    id INTEGER PRIMARY KEY,
    problem_id TEXT NOT NULL REFERENCES problem (id),
    participation_id INTEGER REFERENCES participation (id),
    origin TEXT NOT NULL
      CHECK (origin IN ('comp', 'commit', 'submit', 'cf-api', 'atcoder-api', 'gempro', 'manual')),
    verdict TEXT NOT NULL
      CHECK (verdict IN ('AC', 'WA', 'TLE', 'MLE', 'RE', 'CE', 'PE', 'UNKNOWN')),
    verdict_presumed INTEGER NOT NULL DEFAULT 0 CHECK (verdict_presumed IN (0, 1)),
    submitted_at TEXT,
    submitted_at_precision TEXT
      CHECK (submitted_at_precision IN ('exact', 'day', 'upper-bound')),
    language TEXT,
    code_sha256 TEXT CHECK ${SHA256("code_sha256")},
    code_path TEXT,
    failed_test INTEGER CHECK (failed_test IS NULL OR failed_test > 0),
    time_ms INTEGER CHECK (time_ms IS NULL OR time_ms >= 0),
    memory_kb INTEGER CHECK (memory_kb IS NULL OR memory_kb >= 0),
    message TEXT,
    external_id TEXT,
    source_ref TEXT,
    identity_confidence TEXT NOT NULL DEFAULT 'exact'
      CHECK (identity_confidence IN ('exact', 'heuristic', 'unknown')),
    created_at TEXT NOT NULL,
    CHECK ((code_sha256 IS NULL) = (code_path IS NULL)),
    CHECK ((submitted_at IS NULL) = (submitted_at_precision IS NULL))
  ) STRICT`,
  `CREATE UNIQUE INDEX attempt_external ON attempt (origin, external_id)
    WHERE external_id IS NOT NULL`,
  `CREATE UNIQUE INDEX attempt_comp_code ON attempt (problem_id, code_sha256)
    WHERE origin IN ('comp', 'commit')`,
  `CREATE INDEX attempt_problem_time ON attempt (problem_id, submitted_at)`,

  `CREATE TABLE agent_run (
    id INTEGER PRIMARY KEY,
    agent TEXT NOT NULL CHECK (agent IN ('claude', 'agy')),
    model TEXT NOT NULL,
    prompt_id TEXT NOT NULL,
    prompt_version INTEGER NOT NULL CHECK (prompt_version >= 1),
    input_sha256 TEXT NOT NULL CHECK ${SHA256("input_sha256")},
    status TEXT NOT NULL CHECK (status IN ('ok', 'invalid-output', 'failed')),
    output_json TEXT CHECK (output_json IS NULL OR json_valid(output_json)),
    raw_output TEXT,
    error TEXT,
    started_at TEXT NOT NULL,
    finished_at TEXT,
    CHECK (status <> 'ok' OR output_json IS NOT NULL)
  ) STRICT`,
  `CREATE INDEX agent_run_cache ON agent_run (prompt_id, prompt_version, model, input_sha256)`,

  `CREATE TABLE problem_label (
    id INTEGER PRIMARY KEY,
    problem_id TEXT NOT NULL REFERENCES problem (id),
    node_id TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('primary', 'secondary')),
    confidence REAL NOT NULL CHECK (confidence > 0 AND confidence <= 1),
    source TEXT NOT NULL CHECK (source IN ('judge-tag', 'manual', 'agent')),
    source_detail TEXT,
    agent_run_id INTEGER REFERENCES agent_run (id),
    taxonomy_version INTEGER NOT NULL CHECK (taxonomy_version >= 1),
    created_at TEXT NOT NULL,
    CHECK ((source = 'agent') = (agent_run_id IS NOT NULL))
  ) STRICT`,
  `CREATE UNIQUE INDEX problem_label_unique
    ON problem_label (problem_id, node_id, source, ifnull(agent_run_id, 0))`,
  `CREATE INDEX problem_label_node ON problem_label (node_id)`,

  `CREATE TABLE evaluation (
    id INTEGER PRIMARY KEY,
    attempt_id INTEGER NOT NULL REFERENCES attempt (id),
    agent_run_id INTEGER NOT NULL REFERENCES agent_run (id),
    schema_id TEXT NOT NULL,
    schema_version INTEGER NOT NULL CHECK (schema_version >= 1),
    result_json TEXT NOT NULL CHECK (json_valid(result_json)),
    created_at TEXT NOT NULL,
    UNIQUE (attempt_id, agent_run_id)
  ) STRICT`,

  `CREATE TABLE skill_estimate (
    id INTEGER PRIMARY KEY,
    node_id TEXT NOT NULL,
    model_version INTEGER NOT NULL CHECK (model_version >= 1),
    computed_at TEXT NOT NULL,
    value REAL NOT NULL,
    uncertainty REAL CHECK (uncertainty IS NULL OR uncertainty >= 0),
    evidence_count INTEGER NOT NULL CHECK (evidence_count >= 0),
    last_evidence_at TEXT,
    taxonomy_version INTEGER NOT NULL CHECK (taxonomy_version >= 1),
    UNIQUE (node_id, model_version, computed_at)
  ) STRICT`,

  `CREATE TABLE plan_item (
    id INTEGER PRIMARY KEY,
    kind TEXT NOT NULL CHECK (kind IN ('upsolve', 'weak-topic', 'review', 'new-problem')),
    problem_id TEXT REFERENCES problem (id),
    node_id TEXT,
    reason TEXT NOT NULL CHECK (length(trim(reason)) > 0),
    priority REAL NOT NULL DEFAULT 0,
    due_at TEXT,
    status TEXT NOT NULL DEFAULT 'pending'
      CHECK (status IN ('pending', 'done', 'skipped', 'expired')),
    generator_version INTEGER NOT NULL CHECK (generator_version >= 1),
    created_at TEXT NOT NULL,
    completed_at TEXT,
    completed_by_attempt_id INTEGER REFERENCES attempt (id),
    CHECK (problem_id IS NOT NULL OR node_id IS NOT NULL),
    CHECK (status <> 'done' OR completed_at IS NOT NULL)
  ) STRICT`,
  `CREATE INDEX plan_item_status_due ON plan_item (status, due_at)`,
];

// Children before parents, so foreign keys never block a drop.
const TABLES = [
  "plan_item",
  "skill_estimate",
  "evaluation",
  "problem_label",
  "agent_run",
  "attempt",
  "participation",
  "problem",
  "contest",
];

export const initial: Migration = {
  async up(db) {
    for (const statement of UP) await sql.raw(statement).execute(db);
  },
  async down(db) {
    for (const table of TABLES) await sql.raw(`DROP TABLE ${table}`).execute(db);
  },
};
