import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Kysely } from "kysely";
import { migrateToLatest, openDatabase } from "../../src/store/db.ts";
import type { Database } from "../../src/store/schema.ts";

// Shared by the tests of the local capture (T06). Links live here: a test
// file never names a real URL. Ids in them are made up.

export const CF_PROBLEM_URL = "https://codeforces.com/contest/2154/problem/B";
export const CF_PROBLEMSET_URL = "https://codeforces.com/problemset/problem/4/A";
export const CF_CONTEST_URL = "https://codeforces.com/contest/2154";
export const CF_GYM_URL = "https://codeforces.com/gym/106796";
export const CF_SUBMISSION_URL = "https://codeforces.com/contest/2154/submission/345678901";
export const CF_PROBLEMSET_SUBMISSION_URL =
  "https://codeforces.com/problemset/submission/2154/345678902";
export const CF_MY_SUBMISSIONS_URL = "https://codeforces.com/submissions/me";
export const ATCODER_CONTEST_URL = "https://atcoder.jp/contests/abc485";
export const ATCODER_SUBMISSION_URL = "https://atcoder.jp/contests/abc485/submissions/61234567";
export const GEMPRO_CONTEST_URL = "https://judge.gempro.group/contests/pratica-3";
export const GEMPRO_SUBMISSION_URL =
  "https://judge.gempro.group/submissions/b93a943b-4e29-418a-a679-e39f6b368259";
export const OTHER_URL = "https://example.org/problem/1";

export interface Sandbox {
  db: Kysely<Database>;
  /** A temporary data folder. */
  dataDir: string;
}

const open: Kysely<Database>[] = [];
const dirs: string[] = [];

export function tempDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  dirs.push(dir);
  return dir;
}

export async function memoryDb(): Promise<Kysely<Database>> {
  const db = openDatabase(":memory:");
  open.push(db);
  await migrateToLatest(db);
  return db;
}

export async function sandbox(): Promise<Sandbox> {
  return { db: await memoryDb(), dataDir: tempDir("lubu-capture-") };
}

export async function cleanup(): Promise<void> {
  for (const db of open.splice(0)) await db.destroy();
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
}

export interface SeedAttempt {
  problem: string;
  origin?: "comp" | "commit" | "submit" | "cf-api" | "atcoder-api" | "gempro";
  verdict?: string;
  at?: string;
  precision?: "exact" | "day" | "upper-bound";
  externalId?: string | null;
  sha?: string;
  sourceRef?: string;
  uncaptured?: boolean;
}

export const SEED_STAMP = "2026-12-03T12:00:00.000Z";

/** A problem row (and nothing else) for `<site>:<code>`, if missing. */
export async function seedProblem(
  db: Kysely<Database>,
  id: string,
  fields: { contest?: string; idx?: string } = {},
): Promise<void> {
  const colon = id.indexOf(":");
  if (fields.contest !== undefined) {
    await db
      .insertInto("contest")
      .values({
        id: fields.contest,
        site: fields.contest.slice(0, fields.contest.indexOf(":")),
        name: fields.contest,
        created_at: SEED_STAMP,
        updated_at: SEED_STAMP,
      })
      .onConflict((oc) => oc.doNothing())
      .execute();
  }
  await db
    .insertInto("problem")
    .values({
      id,
      site: id.slice(0, colon),
      code: id.slice(colon + 1),
      contest_id: fields.contest ?? null,
      idx: fields.idx ?? null,
      created_at: SEED_STAMP,
      updated_at: SEED_STAMP,
    })
    .onConflict((oc) => oc.doNothing())
    .execute();
}

export async function seedAttempt(db: Kysely<Database>, seed: SeedAttempt): Promise<number> {
  await seedProblem(db, seed.problem);
  const row = await db
    .insertInto("attempt")
    .values({
      problem_id: seed.problem,
      origin: seed.origin ?? "submit",
      verdict: seed.verdict ?? "AC",
      submitted_at: seed.at ?? SEED_STAMP,
      submitted_at_precision: seed.precision ?? "exact",
      external_id: seed.externalId ?? null,
      code_sha256: seed.sha ?? null,
      code_path: seed.sha === undefined ? null : `code/${seed.sha.slice(0, 2)}/${seed.sha}.cpp`,
      source_ref: seed.sourceRef ?? null,
      uncaptured: seed.uncaptured === true ? 1 : 0,
      created_at: SEED_STAMP,
    })
    .returning("id")
    .executeTakeFirstOrThrow();
  return row.id;
}

/** A successful agent run; returns its id. */
export async function seedAgentRun(db: Kysely<Database>): Promise<number> {
  const row = await db
    .insertInto("agent_run")
    .values({
      agent: "agy",
      model: "fake",
      prompt_id: "eval-static",
      prompt_version: 1,
      input_sha256: "0".repeat(64),
      status: "ok",
      output_json: "{}",
      started_at: SEED_STAMP,
    })
    .returning("id")
    .executeTakeFirstOrThrow();
  return row.id;
}

/** An evaluation of an attempt by an agent run; returns its id. */
export async function seedEvaluation(
  db: Kysely<Database>,
  attempt: number,
  agentRun: number,
): Promise<number> {
  const row = await db
    .insertInto("evaluation")
    .values({
      attempt_id: attempt,
      agent_run_id: agentRun,
      schema_id: "attempt-eval",
      schema_version: 1,
      result_json: "{}",
      created_at: SEED_STAMP,
    })
    .returning("id")
    .executeTakeFirstOrThrow();
  return row.id;
}

/** A plan item of `problem` that `attempt` completed; returns its id. */
export async function seedCompletedItem(
  db: Kysely<Database>,
  problem: string,
  attempt: number,
): Promise<number> {
  const row = await db
    .insertInto("plan_item")
    .values({
      kind: "review",
      problem_id: problem,
      reason: "r",
      status: "done",
      generator_version: 1,
      created_at: SEED_STAMP,
      completed_at: SEED_STAMP,
      completed_by_attempt_id: attempt,
    })
    .returning("id")
    .executeTakeFirstOrThrow();
  return row.id;
}

/** A row of `attempt_cause` (a fixed code unless `node` is given); returns its id. */
export async function seedCause(
  db: Kysely<Database>,
  attempt: number,
  seed: { role?: string; node?: string; code?: string; note?: string; at?: string } = {},
): Promise<number> {
  const row = await db
    .insertInto("attempt_cause")
    .values({
      attempt_id: attempt,
      role: seed.role ?? "failure",
      node_id: seed.node ?? null,
      code: seed.node === undefined ? (seed.code ?? "misread") : null,
      note: seed.note ?? null,
      created_at: seed.at ?? SEED_STAMP,
    })
    .returning("id")
    .executeTakeFirstOrThrow();
  return row.id;
}

/** A row of `problem_recall`; returns its id. */
export async function seedRecall(
  db: Kysely<Database>,
  problem: string,
  seed: { item?: number; result?: string; at?: string } = {},
): Promise<number> {
  const row = await db
    .insertInto("problem_recall")
    .values({
      problem_id: problem,
      plan_item_id: seed.item ?? null,
      result: seed.result ?? "remembered",
      note: null,
      created_at: seed.at ?? SEED_STAMP,
    })
    .returning("id")
    .executeTakeFirstOrThrow();
  return row.id;
}

export const attemptRows =(db: Kysely<Database>) =>
  db.selectFrom("attempt").selectAll().orderBy("id").execute();
