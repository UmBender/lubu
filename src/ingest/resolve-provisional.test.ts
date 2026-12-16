import { sql, type Kysely } from "kysely";
import { afterEach, describe, expect, it } from "vitest";
import {
  attemptRows,
  cleanup,
  memoryDb,
  SEED_STAMP,
  seedAgentRun,
  seedAttempt,
  seedCause,
  seedCompletedItem,
  seedEvaluation,
  seedProblem,
  seedRecall,
} from "../../tests/fixtures/capture.ts";
import { currentCauses } from "../review/causes.ts";
import { TABLE_COLUMNS, type Database } from "../store/schema.ts";
import {
  ATTEMPT_REFERENCES,
  replaceAttempt,
  resolveProvisional,
  type ResolveOptions,
} from "./resolve-provisional.ts";

afterEach(cleanup);

const LOCAL = "local:cf-round-1-a";
const TARGET = "cf:1A";
const NOW = "2026-12-16T12:00:00.000Z";
const SHA_A = "a".repeat(64);
const SHA_B = "b".repeat(64);

const resolve = (db: Kysely<Database>, options: Partial<ResolveOptions> = {}) =>
  db.transaction().execute((trx) =>
    resolveProvisional(trx, LOCAL, TARGET, {
      aliasSource: "sync-judges",
      raiseToExact: false,
      now: NOW,
      ...options,
    }),
  );

/** A database with the provisional problem, its lookup and the real problem. */
async function provisionalDb(): Promise<Kysely<Database>> {
  const db = await memoryDb();
  await seedProblem(db, LOCAL);
  await seedProblem(db, TARGET);
  await db
    .insertInto("problem_lookup")
    .values({
      problem_id: LOCAL,
      source: "comp",
      site: "cf",
      method: "cf-round",
      created_at: SEED_STAMP,
    })
    .execute();
  return db;
}

async function seedLabel(db: Kysely<Database>, problem: string, node: string): Promise<void> {
  await db
    .insertInto("problem_label")
    .values({
      problem_id: problem,
      node_id: node,
      role: "primary",
      confidence: 1,
      source: "manual",
      taxonomy_version: 1,
      created_at: SEED_STAMP,
    })
    .execute();
}

const evaluations = (db: Kysely<Database>) =>
  db.selectFrom("evaluation").select(["id", "attempt_id", "agent_run_id"]).orderBy("id").execute();
const completions = (db: Kysely<Database>) =>
  db.selectFrom("plan_item").select(["id", "completed_by_attempt_id"]).orderBy("id").execute();
const brokenReferences = async (db: Kysely<Database>) =>
  (await sql`select * from pragma_foreign_key_check`.execute(db)).rows;

describe("resolveProvisional", () => {
  it.each(["sync-judges", "lubu-fix"] as const)(
    "resolveProvisional records the alias with the given source (%s)",
    async (aliasSource) => {
      const db = await provisionalDb();

      await resolve(db, { aliasSource });

      expect(await db.selectFrom("problem_alias").selectAll().execute()).toEqual([
        { alias: LOCAL, problem_id: TARGET, source: aliasSource, created_at: NOW },
      ]);
    },
  );

  it("resolveProvisional moves attempts, labels, plan items and old aliases", async () => {
    // Arrange
    const db = await provisionalDb();
    const attempt = await seedAttempt(db, { problem: LOCAL, origin: "comp", sha: SHA_A });
    const item = await seedCompletedItem(db, LOCAL, attempt);
    await seedLabel(db, TARGET, "graphs");
    await seedLabel(db, LOCAL, "graphs");
    await seedLabel(db, LOCAL, "dp");
    await db
      .insertInto("problem_alias")
      .values({ alias: "local:older", problem_id: LOCAL, source: "comp", created_at: SEED_STAMP })
      .execute();

    // Act
    await resolve(db);

    // Assert
    expect((await attemptRows(db)).map((a) => [a.id, a.problem_id])).toEqual([[attempt, TARGET]]);
    expect(
      await db
        .selectFrom("plan_item")
        .select(["id", "problem_id", "completed_by_attempt_id"])
        .execute(),
    ).toEqual([{ id: item, problem_id: TARGET, completed_by_attempt_id: attempt }]);
    expect(
      await db
        .selectFrom("problem_label")
        .select(["problem_id", "node_id"])
        .orderBy("node_id")
        .execute(),
    ).toEqual([
      { problem_id: TARGET, node_id: "dp" },
      { problem_id: TARGET, node_id: "graphs" },
    ]);
    expect(
      await db
        .selectFrom("problem_alias")
        .select(["alias", "problem_id", "source"])
        .orderBy("alias")
        .execute(),
    ).toEqual([
      { alias: LOCAL, problem_id: TARGET, source: "sync-judges" },
      { alias: "local:older", problem_id: TARGET, source: "comp" },
    ]);
    expect(await db.selectFrom("problem_lookup").selectAll().execute()).toEqual([]);
    expect(await db.selectFrom("problem").select("id").execute()).toEqual([{ id: TARGET }]);
  });

  it.each([
    [true, "exact"],
    [false, "heuristic"],
  ])(
    "resolveProvisional raises the confidence only when asked (%s)",
    async (raiseToExact, confidence) => {
      const db = await provisionalDb();
      await seedAttempt(db, { problem: LOCAL, origin: "comp", sha: SHA_A });
      await db.updateTable("attempt").set({ identity_confidence: "heuristic" }).execute();

      await resolve(db, { raiseToExact });

      expect((await attemptRows(db)).map((a) => a.identity_confidence)).toEqual([confidence]);
    },
  );

  it("resolveProvisional given several originals keeps the references on the lowest id", async () => {
    // Arrange
    const db = await provisionalDb();
    // Neither a wrong submission nor other code makes the copy a duplicate.
    await seedAttempt(db, { problem: TARGET, verdict: "WA", sha: SHA_A, at: "2026-01-01" });
    await seedAttempt(db, { problem: TARGET, origin: "comp", sha: SHA_B });
    const first = await seedAttempt(db, { problem: TARGET, sha: SHA_A, at: "2026-03-01" });
    await seedAttempt(db, { problem: TARGET, sha: SHA_A, at: "2026-02-01" });
    await seedAttempt(db, { problem: TARGET, origin: "comp", sha: SHA_A });
    const copy = await seedAttempt(db, { problem: LOCAL, origin: "commit", sha: SHA_A });
    const run = await seedAgentRun(db);
    const evaluation = await seedEvaluation(db, copy, run);
    const item = await seedCompletedItem(db, LOCAL, copy);

    // Act
    await resolve(db);

    // Assert
    expect((await attemptRows(db)).map((a) => a.id)).not.toContain(copy);
    expect(await evaluations(db)).toEqual([
      { id: evaluation, attempt_id: first, agent_run_id: run },
    ]);
    expect(await completions(db)).toEqual([{ id: item, completed_by_attempt_id: first }]);
  });

  it("resolveProvisional moves the recalls", async () => {
    // Arrange
    const db = await provisionalDb();
    const attempt = await seedAttempt(db, { problem: LOCAL, origin: "comp", sha: SHA_A });
    const item = await seedCompletedItem(db, LOCAL, attempt);
    const own = await seedRecall(db, TARGET, { result: "forgot" });
    const moved = await seedRecall(db, LOCAL, { item });

    // Act
    await resolve(db);

    // Assert
    expect(
      await db
        .selectFrom("problem_recall")
        .select(["id", "problem_id", "plan_item_id", "result"])
        .orderBy("id")
        .execute(),
    ).toEqual([
      { id: own, problem_id: TARGET, plan_item_id: null, result: "forgot" },
      { id: moved, problem_id: TARGET, plan_item_id: item, result: "remembered" },
    ]);
    expect(await brokenReferences(db)).toEqual([]);
  });
});

describe("replaceAttempt", () => {
  it("replaceAttempt handles every foreign key to attempt of the real schema", async () => {
    const db = await memoryDb();
    const references: string[] = [];
    for (const table of Object.keys(TABLE_COLUMNS)) {
      const keys = await sql<{ table: string; from: string }>`
        select "table", "from" from pragma_foreign_key_list(${table})
      `.execute(db);
      for (const key of keys.rows) {
        if (key.table === "attempt") references.push(`${table}.${key.from}`);
      }
    }

    expect(references).not.toHaveLength(0);
    expect(Object.keys(ATTEMPT_REFERENCES).sort()).toEqual(references.sort());
  });

  it("replaceAttempt moves evaluations and plan items and deletes the attempt", async () => {
    const db = await memoryDb();
    const from = await seedAttempt(db, { problem: TARGET });
    const into = await seedAttempt(db, { problem: TARGET });
    const other = await seedAttempt(db, { problem: TARGET });
    const run = await seedAgentRun(db);
    const moved = await seedEvaluation(db, from, run);
    const untouched = await seedEvaluation(db, other, run);
    const movedItem = await seedCompletedItem(db, TARGET, from);
    const otherItem = await seedCompletedItem(db, TARGET, other);

    await replaceAttempt(db, from, into);

    expect((await attemptRows(db)).map((a) => a.id)).toEqual([into, other]);
    expect(await evaluations(db)).toEqual([
      { id: moved, attempt_id: into, agent_run_id: run },
      { id: untouched, attempt_id: other, agent_run_id: run },
    ]);
    expect(await completions(db)).toEqual([
      { id: movedItem, completed_by_attempt_id: into },
      { id: otherItem, completed_by_attempt_id: other },
    ]);
  });

  it("replaceAttempt moves the causes and the newest still counts", async () => {
    // Arrange
    const db = await memoryDb();
    const from = await seedAttempt(db, { problem: TARGET, verdict: "WA" });
    const into = await seedAttempt(db, { problem: TARGET, verdict: "WA" });
    const older = await seedCause(db, into, { code: "unknown", at: "2026-12-01T00:00:00.000Z" });
    const newer = await seedCause(db, from, { code: "misread", at: "2026-12-02T00:00:00.000Z" });
    const fix = await seedCause(db, from, { role: "fix", node: "pit-overflow" });

    // Act
    await replaceAttempt(db, from, into);

    // Assert
    expect(
      await db.selectFrom("attempt_cause").select(["id", "attempt_id"]).orderBy("id").execute(),
    ).toEqual([
      { id: older, attempt_id: into },
      { id: newer, attempt_id: into },
      { id: fix, attempt_id: into },
    ]);
    expect((await currentCauses(db, "failure")).get(into)?.id).toBe(newer);
    expect((await currentCauses(db, "fix")).get(into)?.id).toBe(fix);
    expect(await brokenReferences(db)).toEqual([]);
  });

  it("replaceAttempt given evaluations of the same agent run keeps the one that stays", async () => {
    const db = await memoryDb();
    const from = await seedAttempt(db, { problem: TARGET });
    const into = await seedAttempt(db, { problem: TARGET });
    const shared = await seedAgentRun(db);
    const own = await seedAgentRun(db);
    await seedEvaluation(db, from, shared);
    const moved = await seedEvaluation(db, from, own);
    const kept = await seedEvaluation(db, into, shared);

    await replaceAttempt(db, from, into);

    expect(await evaluations(db)).toEqual([
      { id: moved, attempt_id: into, agent_run_id: own },
      { id: kept, attempt_id: into, agent_run_id: shared },
    ]);
  });
});
