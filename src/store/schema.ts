import type { Generated } from "kysely";
import { z } from "zod";

// Row types of the SQLite database (ADR-T03-2, docs/architecture/Modelo de
// dados.md). Domain columns are plain strings here: the database checks the
// stable domains, and code validates input with the zod enums below.

export const VERDICTS = ["AC", "WA", "TLE", "MLE", "RE", "CE", "PE", "UNKNOWN"] as const;
export const Verdict = z.enum(VERDICTS);
export type Verdict = z.infer<typeof Verdict>;

export const ATTEMPT_ORIGINS = [
  "comp",
  "commit",
  "submit",
  "cf-api",
  "atcoder-api",
  "gempro",
  "manual",
] as const;
export const AttemptOrigin = z.enum(ATTEMPT_ORIGINS);
export type AttemptOrigin = z.infer<typeof AttemptOrigin>;

export const TIME_PRECISIONS = ["exact", "day", "upper-bound"] as const;
export const IDENTITY_CONFIDENCES = ["exact", "heuristic", "unknown"] as const;
export const LABEL_ROLES = ["primary", "secondary"] as const;
export const LABEL_SOURCES = ["judge-tag", "manual", "agent"] as const;
export const AGENTS = ["claude", "agy"] as const;
export const AGENT_RUN_STATUSES = ["ok", "invalid-output", "failed"] as const;
export const PARTICIPATION_MODES = ["live", "virtual", "practice"] as const;
export const CONTEST_KINDS = ["contest", "list", "training"] as const;
export const PLAN_KINDS = ["upsolve", "weak-topic", "review", "new-problem"] as const;
export const PLAN_STATUSES = ["pending", "done", "skipped", "expired"] as const;

/** What a cause explains: why an attempt failed, or what fixed it (ADR-T12a-1). */
export const CAUSE_ROLES = ["failure", "fix"] as const;
export type CauseRole = (typeof CAUSE_ROLES)[number];
/** Causes that are not a pitfall of the taxonomy; agents never see them. */
export const CAUSE_CODES = ["misread", "wrong-idea", "implementation", "unknown"] as const;
export const CauseCode = z.enum(CAUSE_CODES);
export type CauseCode = z.infer<typeof CauseCode>;
export const RECALL_RESULTS = ["remembered", "forgot"] as const;
export const RecallResult = z.enum(RECALL_RESULTS);
export type RecallResult = z.infer<typeof RecallResult>;

/** Rating bands for aggregated contest peer benchmarks (migration 0008, ADR-T30-1). */
export const PEER_BENCHMARK_BANDS = ["peer", "higher"] as const;
export const PeerBenchmarkBand = z.enum(PEER_BENCHMARK_BANDS);
export type PeerBenchmarkBand = z.infer<typeof PeerBenchmarkBand>;

/** How a provisional problem is to be resolved (ADR-T02-2); grows with the resolvers. */
export const LOOKUP_METHODS = [
  "cf-round",
  "cses-name",
  "codechef-contest",
  "problem-name",
  "contest-name",
  "gempro",
  "manual",
] as const;
export const LookupMethod = z.enum(LOOKUP_METHODS);
export type LookupMethod = z.infer<typeof LookupMethod>;

export interface ContestTable {
  id: string;
  site: string;
  name: string;
  url: string | null;
  kind: Generated<string>;
  starts_at: string | null;
  duration_s: number | null;
  metadata_source: string | null;
  created_at: string;
  updated_at: string;
}

export interface ProblemTable {
  id: string;
  site: string;
  code: string;
  contest_id: string | null;
  idx: string | null;
  name: string | null;
  url: string | null;
  difficulty: number | null;
  difficulty_scale: string | null;
  summary: string | null;
  metadata_source: string | null;
  created_at: string;
  updated_at: string;
}

export interface ParticipationTable {
  id: Generated<number>;
  contest_id: string;
  mode: string;
  started_at: string | null;
  rank: number | null;
  score: number | null;
  penalty: number | null;
  rating_before: number | null;
  rating_after: number | null;
  source: string;
  external_id: string | null;
  created_at: string;
  /** Set by `lubu contest start` (migration 0006, ADR-T06-1). */
  captured_start_at: string | null;
  /** Null while the contest is open. */
  captured_end_at: string | null;
}

export interface AttemptTable {
  id: Generated<number>;
  problem_id: string;
  participation_id: number | null;
  origin: string;
  verdict: string;
  verdict_presumed: Generated<number>;
  submitted_at: string | null;
  submitted_at_precision: string | null;
  language: string | null;
  code_sha256: string | null;
  code_path: string | null;
  failed_test: number | null;
  time_ms: number | null;
  memory_kb: number | null;
  message: string | null;
  external_id: string | null;
  source_ref: string | null;
  identity_confidence: Generated<string>;
  created_at: string;
  /** My free line about the attempt (migration 0006, ADR-T06-1). */
  note: string | null;
  /** What I said, kept once the judge's verdict replaces it (ADR-T06-2). */
  claimed_verdict: string | null;
  /** When the judge confirmed a local attempt. */
  verified_at: string | null;
  /** 1 for a judge submission after `capture_since` with no local record. */
  uncaptured: Generated<number>;
  /** The comp commit that holds the code. */
  commit_sha: string | null;
}

export interface AgentRunTable {
  id: Generated<number>;
  agent: string;
  model: string;
  prompt_id: string;
  prompt_version: number;
  input_sha256: string;
  status: string;
  output_json: string | null;
  raw_output: string | null;
  error: string | null;
  started_at: string;
  finished_at: string | null;
}

export interface ProblemLabelTable {
  id: Generated<number>;
  problem_id: string;
  node_id: string;
  role: string;
  confidence: number;
  source: string;
  source_detail: string | null;
  agent_run_id: number | null;
  taxonomy_version: number;
  created_at: string;
}

export interface EvaluationTable {
  id: Generated<number>;
  attempt_id: number;
  agent_run_id: number;
  schema_id: string;
  schema_version: number;
  result_json: string;
  created_at: string;
}

export interface SkillEstimateTable {
  id: Generated<number>;
  node_id: string;
  model_version: number;
  computed_at: string;
  value: number;
  uncertainty: number | null;
  evidence_count: number;
  last_evidence_at: string | null;
  taxonomy_version: number;
}

export interface PlanItemTable {
  id: Generated<number>;
  kind: string;
  problem_id: string | null;
  node_id: string | null;
  reason: string;
  priority: Generated<number>;
  due_at: string | null;
  status: Generated<string>;
  generator_version: number;
  created_at: string;
  completed_at: string | null;
  completed_by_attempt_id: number | null;
}

/** What a provisional `local:` problem waits for (migration 0002, ADR-T02-2). */
export interface ProblemLookupTable {
  problem_id: string;
  source: string;
  site: string | null;
  method: string;
  contest_name: string | null;
  division: string | null;
  idx: string | null;
  name: string | null;
  created_at: string;
}

/** One problem of a batched agent call (migration 0003, ADR-T08-1). */
export interface AgentRunItemTable {
  agent_run_id: number;
  problem_id: string;
  input_sha256: string;
  status: string;
  error: string | null;
}

/** Public metadata of a judge problem, tried or not (migration 0004, ADR-T09-1). */
export interface CatalogProblemTable {
  site: string;
  code: string;
  contest_id: string | null;
  idx: string | null;
  name: string | null;
  rating: number | null;
  solved_count: number | null;
  category: string | null;
  tags_json: Generated<string>;
  updated_at: string;
}

/** An old problem id (usually a provisional one) and the problem it became. */
export interface ProblemAliasTable {
  alias: string;
  problem_id: string;
  source: string;
  created_at: string;
}

/** Agent-estimated difficulty on the Codeforces rating scale (migration 0005, ADR-T13-1). */
export interface DifficultyEstimateTable {
  id: Generated<number>;
  problem_id: string;
  rating: number;
  confidence: number;
  agent_run_id: number;
  created_at: string;
}

/** A cause I gave for an attempt, append-only (migration 0007, ADR-T12a-1). */
export interface AttemptCauseTable {
  id: Generated<number>;
  attempt_id: number;
  role: string;
  /** A `pit-*` node of the taxonomy, or null when `code` is set. */
  node_id: string | null;
  code: string | null;
  note: string | null;
  created_at: string;
}

/** Whether I still remembered a problem, append-only (migration 0007, ADR-T12a-1). */
export interface ProblemRecallTable {
  id: Generated<number>;
  problem_id: string;
  plan_item_id: number | null;
  result: string;
  note: string | null;
  created_at: string;
}

/** Aggregated solve-time quantiles by rating band in a contest (migration 0008, ADR-T30-1). */
export interface ContestPeerBenchmarkTable {
  problem_id: string;
  contest_id: string;
  band: string;
  median_minutes: number;
  p25_minutes: number;
  p75_minutes: number;
  sample_size: number;
  rating_low: number;
  rating_high: number;
  source: string;
  fetched_at: string;
}

export interface Database {
  contest: ContestTable;
  problem: ProblemTable;
  participation: ParticipationTable;
  attempt: AttemptTable;
  agent_run: AgentRunTable;
  problem_label: ProblemLabelTable;
  evaluation: EvaluationTable;
  skill_estimate: SkillEstimateTable;
  plan_item: PlanItemTable;
  problem_lookup: ProblemLookupTable;
  problem_alias: ProblemAliasTable;
  agent_run_item: AgentRunItemTable;
  catalog_problem: CatalogProblemTable;
  difficulty_estimate: DifficultyEstimateTable;
  attempt_cause: AttemptCauseTable;
  problem_recall: ProblemRecallTable;
  contest_peer_benchmark: ContestPeerBenchmarkTable;
}

// Every column of every table, checked by the compiler against the
// interfaces above (a missing or extra key is a type error) and by
// src/store/migrations.test.ts against the real schema.
const SPEC: { [T in keyof Database]: Record<keyof Database[T], true> } = {
  contest: {
    id: true,
    site: true,
    name: true,
    url: true,
    kind: true,
    starts_at: true,
    duration_s: true,
    metadata_source: true,
    created_at: true,
    updated_at: true,
  },
  problem: {
    id: true,
    site: true,
    code: true,
    contest_id: true,
    idx: true,
    name: true,
    url: true,
    difficulty: true,
    difficulty_scale: true,
    summary: true,
    metadata_source: true,
    created_at: true,
    updated_at: true,
  },
  participation: {
    id: true,
    contest_id: true,
    mode: true,
    started_at: true,
    rank: true,
    score: true,
    penalty: true,
    rating_before: true,
    rating_after: true,
    source: true,
    external_id: true,
    created_at: true,
    captured_start_at: true,
    captured_end_at: true,
  },
  attempt: {
    id: true,
    problem_id: true,
    participation_id: true,
    origin: true,
    verdict: true,
    verdict_presumed: true,
    submitted_at: true,
    submitted_at_precision: true,
    language: true,
    code_sha256: true,
    code_path: true,
    failed_test: true,
    time_ms: true,
    memory_kb: true,
    message: true,
    external_id: true,
    source_ref: true,
    identity_confidence: true,
    created_at: true,
    note: true,
    claimed_verdict: true,
    verified_at: true,
    uncaptured: true,
    commit_sha: true,
  },
  agent_run: {
    id: true,
    agent: true,
    model: true,
    prompt_id: true,
    prompt_version: true,
    input_sha256: true,
    status: true,
    output_json: true,
    raw_output: true,
    error: true,
    started_at: true,
    finished_at: true,
  },
  problem_label: {
    id: true,
    problem_id: true,
    node_id: true,
    role: true,
    confidence: true,
    source: true,
    source_detail: true,
    agent_run_id: true,
    taxonomy_version: true,
    created_at: true,
  },
  evaluation: {
    id: true,
    attempt_id: true,
    agent_run_id: true,
    schema_id: true,
    schema_version: true,
    result_json: true,
    created_at: true,
  },
  skill_estimate: {
    id: true,
    node_id: true,
    model_version: true,
    computed_at: true,
    value: true,
    uncertainty: true,
    evidence_count: true,
    last_evidence_at: true,
    taxonomy_version: true,
  },
  plan_item: {
    id: true,
    kind: true,
    problem_id: true,
    node_id: true,
    reason: true,
    priority: true,
    due_at: true,
    status: true,
    generator_version: true,
    created_at: true,
    completed_at: true,
    completed_by_attempt_id: true,
  },
  problem_lookup: {
    problem_id: true,
    source: true,
    site: true,
    method: true,
    contest_name: true,
    division: true,
    idx: true,
    name: true,
    created_at: true,
  },
  problem_alias: {
    alias: true,
    problem_id: true,
    source: true,
    created_at: true,
  },
  agent_run_item: {
    agent_run_id: true,
    problem_id: true,
    input_sha256: true,
    status: true,
    error: true,
  },
  catalog_problem: {
    site: true,
    code: true,
    contest_id: true,
    idx: true,
    name: true,
    rating: true,
    solved_count: true,
    category: true,
    tags_json: true,
    updated_at: true,
  },
  difficulty_estimate: {
    id: true,
    problem_id: true,
    rating: true,
    confidence: true,
    agent_run_id: true,
    created_at: true,
  },
  attempt_cause: {
    id: true,
    attempt_id: true,
    role: true,
    node_id: true,
    code: true,
    note: true,
    created_at: true,
  },
  problem_recall: {
    id: true,
    problem_id: true,
    plan_item_id: true,
    result: true,
    note: true,
    created_at: true,
  },
  contest_peer_benchmark: {
    problem_id: true,
    contest_id: true,
    band: true,
    median_minutes: true,
    p25_minutes: true,
    p75_minutes: true,
    sample_size: true,
    rating_low: true,
    rating_high: true,
    source: true,
    fetched_at: true,
  },
};

export const TABLE_COLUMNS = Object.fromEntries(
  Object.entries(SPEC).map(([table, cols]) => [table, Object.keys(cols)]),
) as { [T in keyof Database]: string[] };
