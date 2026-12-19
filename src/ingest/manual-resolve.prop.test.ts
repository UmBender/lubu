import fc from "fast-check";
import type { Kysely } from "kysely";
import { afterEach, describe, expect, it } from "vitest";
import {
  attemptRows,
  cleanup,
  memoryDb,
  seedAttempt,
  seedCompletedItem,
  seedProblem,
  SEED_STAMP,
} from "../../tests/fixtures/capture.ts";
import type { Database } from "../store/schema.ts";
import { manualResolve } from "./manual-resolve.ts";

afterEach(cleanup);

const LOCAL = "local:cf-round-1-a";
const TARGET = "cf:1A";
const NOW = "2026-12-16T12:00:00.000Z";

const seeds = fc.uniqueArray(
  fc.record({
    problem: fc.constantFrom(LOCAL, TARGET),
    origin: fc.constantFrom("comp", "commit", "submit", "submit", "cf-api"),
    verdict: fc.constantFrom("AC", "WA"),
    sha: fc.constantFrom("a".repeat(64), "b".repeat(64)),
    completesItem: fc.boolean(),
  }),
  {
    maxLength: 8,
    selector: (a) => a,
    // The database holds one derived attempt per problem and code.
    comparator: (a, b) =>
      [a, b].every((s) => s.origin === "comp" || s.origin === "commit") &&
      a.problem === b.problem &&
      a.sha === b.sha,
  },
);

type Seeds = typeof seeds extends fc.Arbitrary<infer T> ? T : never;

async function seededDb(rows: Seeds): Promise<Kysely<Database>> {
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
  for (const row of rows) {
    const id = await seedAttempt(db, { ...row, sourceRef: `f/${row.sha.slice(0, 2)}.cpp` });
    if (row.completesItem) await seedCompletedItem(db, row.problem, id);
  }
  return db;
}

const state = async (db: Kysely<Database>) => ({
  attempts: await attemptRows(db),
  problems: await db.selectFrom("problem").select("id").orderBy("id").execute(),
  items: await db.selectFrom("plan_item").selectAll().orderBy("id").execute(),
  aliases: await db.selectFrom("problem_alias").selectAll().execute(),
});

describe("manualResolve properties", () => {
  it("manualResolve dry run equals the real report and leaves the database as it was", async () => {
    await fc.assert(
      fc.asyncProperty(seeds, async (rows) => {
        // Arrange
        const dry = await seededDb(rows);
        const real = await seededDb(rows);
        const before = await state(dry);

        // Act
        const planned = await manualResolve(dry, LOCAL, TARGET, { now: NOW, dryRun: true });
        const done = await manualResolve(real, LOCAL, TARGET, { now: NOW, dryRun: false });

        // Assert
        expect(planned).toEqual(done);
        expect(await state(dry)).toEqual(before);
        expect(done.attemptsMoved + done.attemptsMerged).toBe(
          rows.filter((r) => r.problem === LOCAL).length,
        );
        const gone = await real
          .selectFrom("problem")
          .select("id")
          .where("id", "=", LOCAL)
          .execute();
        expect(gone).toEqual([]);
      }),
      { numRuns: 30 },
    );
  });
});
