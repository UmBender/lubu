import type { Kysely } from "kysely";
import { afterEach, describe, expect, it } from "vitest";
import {
  cleanup,
  memoryDb,
  seedAttempt,
  seedProblem,
  SEED_STAMP,
} from "../../tests/fixtures/capture.ts";
import type { Database, LookupMethod } from "../store/schema.ts";
import { listPendingProblems, pendingTotals } from "./pending-problems.ts";

afterEach(cleanup);

interface Lookup {
  site?: string | null;
  method?: LookupMethod;
  contestName?: string | null;
  division?: string | null;
  idx?: string | null;
  name?: string | null;
}

/** A provisional problem and its `problem_lookup` row. */
async function seedPending(db: Kysely<Database>, id: string, lookup: Lookup = {}): Promise<void> {
  await seedProblem(db, id);
  await db
    .insertInto("problem_lookup")
    .values({
      problem_id: id,
      source: "comp",
      site: lookup.site === undefined ? "cf" : lookup.site,
      method: lookup.method ?? "cf-round",
      contest_name: lookup.contestName ?? null,
      division: lookup.division ?? null,
      idx: lookup.idx ?? null,
      name: lookup.name ?? null,
      created_at: SEED_STAMP,
    })
    .execute();
}

describe("listPendingProblems", () => {
  it("listPendingProblems given a lookup row returns its fields and the source refs of its attempts", async () => {
    // Arrange
    const db = await memoryDb();
    await seedPending(db, "local:round-189-b", {
      site: "cf",
      method: "cf-round",
      contestName: "Codeforces Round 189",
      division: "2",
      idx: "B",
      name: "Water",
    });
    await seedAttempt(db, { problem: "local:round-189-b", origin: "comp", sourceRef: "189/b.cpp" });

    // Act
    const pending = await listPendingProblems(db);

    // Assert
    expect(pending).toEqual([
      {
        problemId: "local:round-189-b",
        site: "cf",
        method: "cf-round",
        contestName: "Codeforces Round 189",
        division: "2",
        idx: "B",
        name: "Water",
        sourceRefs: ["189/b.cpp"],
      },
    ]);
  });

  it("listPendingProblems given a local problem without a lookup row leaves it out", async () => {
    // Arrange
    const db = await memoryDb();
    await seedProblem(db, "local:really-local");
    await seedPending(db, "local:waiting");

    // Act
    const pending = await listPendingProblems(db);

    // Assert
    expect(pending.map((p) => p.problemId)).toEqual(["local:waiting"]);
  });

  it("listPendingProblems given nullable fields keeps them null and an empty list of refs", async () => {
    // Arrange
    const db = await memoryDb();
    await seedPending(db, "local:bare", { site: null, method: "manual" });

    // Act
    const pending = await listPendingProblems(db);

    // Assert
    expect(pending).toEqual([
      {
        problemId: "local:bare",
        site: null,
        method: "manual",
        contestName: null,
        division: null,
        idx: null,
        name: null,
        sourceRefs: [],
      },
    ]);
  });

  it("listPendingProblems orders by site with null last, then method, then id", async () => {
    // Arrange
    const db = await memoryDb();
    await seedPending(db, "local:z", { site: null, method: "manual" });
    await seedPending(db, "local:d", { site: "cses", method: "cses-name" });
    await seedPending(db, "local:c", { site: "cf", method: "contest-name" });
    await seedPending(db, "local:b", { site: "cf", method: "cf-round" });
    await seedPending(db, "local:a", { site: "cf", method: "cf-round" });
    await seedPending(db, "local:y", { site: null, method: "gempro" });

    // Act
    const pending = await listPendingProblems(db);

    // Assert
    expect(pending.map((p) => p.problemId)).toEqual([
      "local:a",
      "local:b",
      "local:c",
      "local:d",
      "local:y",
      "local:z",
    ]);
  });

  it("listPendingProblems lists each source ref once, sorted, and skips attempts without one", async () => {
    // Arrange
    const db = await memoryDb();
    await seedPending(db, "local:p");
    await seedAttempt(db, { problem: "local:p", origin: "comp", sourceRef: "b/main.cpp" });
    await seedAttempt(db, { problem: "local:p", origin: "submit", sourceRef: "a/main.cpp" });
    await seedAttempt(db, { problem: "local:p", origin: "submit", sourceRef: "b/main.cpp" });
    await seedAttempt(db, { problem: "local:p", origin: "submit" });

    // Act
    const pending = await listPendingProblems(db);

    // Assert
    expect(pending[0]?.sourceRefs).toEqual(["a/main.cpp", "b/main.cpp"]);
  });

  it("listPendingProblems given a site filter keeps only that site", async () => {
    // Arrange
    const db = await memoryDb();
    await seedPending(db, "local:cf1", { site: "cf" });
    await seedPending(db, "local:cses1", { site: "cses", method: "cses-name" });
    await seedPending(db, "local:none", { site: null, method: "manual" });

    // Act
    const pending = await listPendingProblems(db, { site: "cses" });

    // Assert
    expect(pending.map((p) => p.problemId)).toEqual(["local:cses1"]);
  });

  it("listPendingProblems given a method filter keeps only that method", async () => {
    // Arrange
    const db = await memoryDb();
    await seedPending(db, "local:cf1", { site: "cf", method: "cf-round" });
    await seedPending(db, "local:cf2", { site: "cf", method: "contest-name" });
    await seedPending(db, "local:gp", { site: "gempro", method: "gempro" });

    // Act
    const pending = await listPendingProblems(db, { method: "contest-name" });
    const both = await listPendingProblems(db, { site: "gempro", method: "contest-name" });

    // Assert
    expect(pending.map((p) => p.problemId)).toEqual(["local:cf2"]);
    expect(both).toEqual([]);
  });

  it("listPendingProblems writes nothing to the database", async () => {
    // Arrange
    const db = await memoryDb();
    await seedPending(db, "local:p");
    await seedAttempt(db, { problem: "local:p", origin: "comp", sourceRef: "p.cpp" });
    const before = await db.selectFrom("problem_lookup").selectAll().execute();

    // Act
    await listPendingProblems(db, { site: "atcoder" });
    await listPendingProblems(db);

    // Assert
    expect(await db.selectFrom("problem_lookup").selectAll().execute()).toEqual(before);
    expect(await db.selectFrom("problem").select("id").execute()).toEqual([{ id: "local:p" }]);
    expect(await db.selectFrom("attempt").select("id").execute()).toHaveLength(1);
  });
});

describe("pendingTotals", () => {
  it("pendingTotals counts the problems of each site and method in list order", async () => {
    // Arrange
    const db = await memoryDb();
    await seedPending(db, "local:1", { site: "cf", method: "cf-round" });
    await seedPending(db, "local:2", { site: "cf", method: "cf-round" });
    await seedPending(db, "local:3", { site: "cf", method: "contest-name" });
    await seedPending(db, "local:4", { site: null, method: "manual" });
    const pending = await listPendingProblems(db);

    // Act
    const totals = pendingTotals(pending);

    // Assert
    expect(totals).toEqual([
      { site: "cf", method: "cf-round", count: 2 },
      { site: "cf", method: "contest-name", count: 1 },
      { site: null, method: "manual", count: 1 },
    ]);
  });

  it("pendingTotals given no problems returns no groups", () => {
    expect(pendingTotals([])).toEqual([]);
  });
});
