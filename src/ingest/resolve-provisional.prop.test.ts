import fc from "fast-check";
import { sql } from "kysely";
import { afterEach, describe, expect, it } from "vitest";
import {
  attemptRows,
  cleanup,
  memoryDb,
  seedAgentRun,
  seedAttempt,
  seedCause,
  seedCompletedItem,
  seedEvaluation,
  seedProblem,
  seedRecall,
} from "../../tests/fixtures/capture.ts";
import { resolveProvisional } from "./resolve-provisional.ts";

afterEach(cleanup);

const LOCAL = "local:cf-round-1-a";
const TARGET = "cf:1A";

const seeds = fc.uniqueArray(
  fc.record({
    problem: fc.constantFrom(LOCAL, TARGET),
    origin: fc.constantFrom("comp", "commit", "submit", "submit", "cf-api"),
    verdict: fc.constantFrom("AC", "WA"),
    sha: fc.constantFrom("a".repeat(64), "b".repeat(64)),
    /** Which of the two agent runs evaluated it. */
    runs: fc.subarray([0, 1]),
    completesItem: fc.boolean(),
  }),
  {
    maxLength: 10,
    // The database holds one derived attempt per problem and code.
    selector: (a) => a,
    comparator: (a, b) =>
      [a, b].every((s) => s.origin === "comp" || s.origin === "commit") &&
      a.problem === b.problem &&
      a.sha === b.sha,
  },
);

describe("resolveProvisional properties", () => {
  it("resolveProvisional given any attempts leaves no broken reference and keeps every submit", async () => {
    await fc.assert(
      fc.asyncProperty(seeds, fc.boolean(), async (attempts, raiseToExact) => {
        // Arrange
        const db = await memoryDb();
        await seedProblem(db, LOCAL);
        await seedProblem(db, TARGET);
        const runs = [await seedAgentRun(db), await seedAgentRun(db)];
        const items: number[] = [];
        const evaluated = new Set<number>();
        for (const { problem, origin, verdict, sha, ...links } of attempts) {
          const id = await seedAttempt(db, { problem, origin, verdict, sha });
          for (const run of links.runs) {
            await seedEvaluation(db, id, runs[run] ?? 0);
            evaluated.add(run);
          }
          if (links.completesItem) items.push(await seedCompletedItem(db, problem, id));
        }
        const before = await attemptRows(db);

        // Act
        await db.transaction().execute((trx) =>
          resolveProvisional(trx, LOCAL, TARGET, {
            aliasSource: "lubu-fix",
            raiseToExact,
            now: "2026-12-16T12:00:00.000Z",
          }),
        );

        // Assert
        const broken = await sql`select * from pragma_foreign_key_check`.execute(db);
        expect(broken.rows).toEqual([]);
        const after = await attemptRows(db);
        const left = new Set(after.map((a) => a.id));
        expect(after.every((a) => a.problem_id === TARGET)).toBe(true);
        const lost = before.filter((a) => !left.has(a.id));
        expect(lost.filter((a) => a.origin !== "comp" && a.origin !== "commit")).toEqual([]);
        // What a dropped attempt had now belongs to one with the same code.
        for (const gone of lost) {
          expect(after.map((a) => a.code_sha256)).toContain(gone.code_sha256);
        }
        const done = await db.selectFrom("plan_item").selectAll().orderBy("id").execute();
        expect(done.map((i) => i.id)).toEqual(items);
        expect(done.every((i) => left.has(i.completed_by_attempt_id ?? 0))).toBe(true);
        const kept = await db.selectFrom("evaluation").select("agent_run_id").distinct().execute();
        expect(kept).toHaveLength(evaluated.size);
        await cleanup();
      }),
      { numRuns: 50 },
    );
  });

  it("resolveProvisional given causes and recalls loses none and leaves no broken reference", async () => {
    await fc.assert(
      fc.asyncProperty(
        seeds,
        fc.array(fc.nat({ max: 9 }), { maxLength: 8 }),
        fc.array(fc.constantFrom(LOCAL, TARGET), { maxLength: 5 }),
        async (attempts, causes, recalls) => {
          // Arrange
          const db = await memoryDb();
          await seedProblem(db, LOCAL);
          await seedProblem(db, TARGET);
          const ids: number[] = [];
          for (const { problem, origin, verdict, sha } of attempts) {
            ids.push(await seedAttempt(db, { problem, origin, verdict, sha }));
          }
          const causeIds: number[] = [];
          for (const index of causes) {
            const attempt = ids[index];
            if (attempt !== undefined) causeIds.push(await seedCause(db, attempt));
          }
          const recallIds: number[] = [];
          for (const problem of recalls) recallIds.push(await seedRecall(db, problem));

          // Act
          await db.transaction().execute((trx) =>
            resolveProvisional(trx, LOCAL, TARGET, {
              aliasSource: "lubu-fix",
              raiseToExact: true,
              now: "2026-12-16T12:00:00.000Z",
            }),
          );

          // Assert
          const broken = await sql`select * from pragma_foreign_key_check`.execute(db);
          expect(broken.rows).toEqual([]);
          const left = await db.selectFrom("attempt_cause").select("id").orderBy("id").execute();
          expect(left.map((c) => c.id)).toEqual(causeIds);
          const moved = await db
            .selectFrom("problem_recall")
            .select(["id", "problem_id"])
            .orderBy("id")
            .execute();
          expect(moved).toEqual(recallIds.map((id) => ({ id, problem_id: TARGET })));
          await cleanup();
        },
      ),
      { numRuns: 50 },
    );
  });
});
