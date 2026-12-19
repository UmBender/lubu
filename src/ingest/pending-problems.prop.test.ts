import fc from "fast-check";
import type { Kysely } from "kysely";
import { afterAll, describe, expect, it } from "vitest";
import { seedProblem, SEED_STAMP } from "../../tests/fixtures/capture.ts";
import { migrateToLatest, openDatabase } from "../store/db.ts";
import { LOOKUP_METHODS, type Database } from "../store/schema.ts";
import { listPendingProblems, pendingTotals } from "./pending-problems.ts";

// better-sqlite3 frees the native memory of its prepared statements only when
// the database closes, so a database per case left open, or one database for
// the whole file, ran the worker out of memory under `pnpm test:fuzz`. One
// database is emptied before each list and reopened every REOPEN_EVERY lists.
const REOPEN_EVERY = 500;
let db: Kysely<Database> | undefined;
let uses = 0;

async function freshDb(): Promise<Kysely<Database>> {
  if (db !== undefined && uses < REOPEN_EVERY) {
    uses += 1;
    await db.deleteFrom("problem_lookup").execute();
    await db.deleteFrom("problem").execute();
    return db;
  }
  await db?.destroy();
  db = openDatabase(":memory:");
  await migrateToLatest(db);
  uses = 1;
  return db;
}

afterAll(async () => {
  await db?.destroy();
});

const SITES = ["cf", "atcoder", "cses", null] as const;

const pendings = fc.uniqueArray(
  fc.record({
    id: fc.stringMatching(/^local:[a-z0-9-]{1,8}$/),
    site: fc.constantFrom(...SITES),
    method: fc.constantFrom(...LOOKUP_METHODS),
  }),
  { selector: (p) => p.id, maxLength: 12 },
);

async function listed(
  rows: { id: string; site: string | null; method: (typeof LOOKUP_METHODS)[number] }[],
  filter: Parameters<typeof listPendingProblems>[1] = {},
) {
  const db = await freshDb();
  for (const row of rows) {
    await seedProblem(db, row.id);
    await db
      .insertInto("problem_lookup")
      .values({
        problem_id: row.id,
        source: "comp",
        site: row.site,
        method: row.method,
        created_at: SEED_STAMP,
      })
      .execute();
  }
  return listPendingProblems(db, filter);
}

describe("listPendingProblems properties", () => {
  it("listPendingProblems gives the same list whatever the insertion order", async () => {
    await fc.assert(
      fc.asyncProperty(
        pendings.chain((rows) =>
          fc.tuple(fc.constant(rows), fc.shuffledSubarray(rows, { minLength: rows.length })),
        ),
        async ([rows, shuffled]) => {
          // Act
          const a = await listed(rows);
          const b = await listed(shuffled);

          // Assert
          expect(b).toEqual(a);
        },
      ),
    );
  });

  it("listPendingProblems with a filter is the matching part of the full list, in order", async () => {
    await fc.assert(
      fc.asyncProperty(
        pendings,
        fc.constantFrom(...SITES),
        fc.constantFrom(...LOOKUP_METHODS),
        async (rows, site, method) => {
          // Act
          const all = await listed(rows);
          const bySite = await listed(rows, site === null ? {} : { site });
          const byMethod = await listed(rows, { method });

          // Assert
          expect(bySite).toEqual(all.filter((p) => site === null || p.site === site));
          expect(byMethod).toEqual(all.filter((p) => p.method === method));
        },
      ),
    );
  });

  it("pendingTotals adds up to the number of problems", async () => {
    await fc.assert(
      fc.asyncProperty(pendings, async (rows) => {
        // Act
        const problems = await listed(rows);
        const totals = pendingTotals(problems);

        // Assert
        expect(totals.reduce((sum, t) => sum + t.count, 0)).toBe(problems.length);
        expect(totals.every((t) => t.count > 0)).toBe(true);
        const keys = totals.map((t) => `${t.site ?? "-"}/${t.method}`);
        expect(new Set(keys).size).toBe(keys.length);
      }),
    );
  });
});
