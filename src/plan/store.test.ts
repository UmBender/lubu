import { afterEach, describe, expect, it } from "vitest";
import { fixedClock } from "../core/clock.ts";
import { CF_SITE_URL } from "../judges/codeforces.ts";
import { CSES_SITE_URL } from "../judges/cses.ts";
import { recordRecall } from "../review/recalls.ts";
import { migrateToLatest, openDatabase } from "../store/db.ts";
import { loadPendingPlan, reconcilePlanCompletions, saveNewPlan, skipPlanItem } from "./store.ts";
import type { SelectedPlanItem } from "./types.ts";

const dbs: ReturnType<typeof openDatabase>[] = [];
afterEach(async () => {
  for (const db of dbs.splice(0)) await db.destroy();
});

async function freshDb() {
  const db = openDatabase(":memory:");
  dbs.push(db);
  await migrateToLatest(db);
  return db;
}

describe("plan store", () => {
  it("saveNewPlan expires pending items creates missing catalog problems and saves new pending items", async () => {
    // Arrange
    const db = await freshDb();
    const clock1 = fixedClock(Date.parse("2026-11-20T10:00:00.000Z"));
    const clock2 = fixedClock(Date.parse("2026-11-27T10:00:00.000Z"));
    await db
      .insertInto("contest")
      .values({
        id: "cf:2000",
        site: "cf",
        name: "Round 2000",
        created_at: "2026-11-01T00:00:00.000Z",
        updated_at: "2026-11-01T00:00:00.000Z",
      })
      .execute();

    const firstItems: SelectedPlanItem[] = [
      {
        candidate: {
          kind: "upsolve",
          problemId: "cf:2000C",
          nodeId: null,
          name: "Old Upsolve",
          url: `${CF_SITE_URL}/contest/2000/problem/C`,
          contestId: "cf:2000",
          contestName: "Round 2000",
          idx: "C",
          mode: "live",
          participatedAt: "2026-11-10T14:35:00.000Z",
          rating: 1900,
          contestEstimate: 1750,
          seed: {
            id: "cf:2000C",
            site: "cf",
            code: "2000C",
            contestId: "cf:2000",
            idx: "C",
            name: "Old Upsolve",
            url: `${CF_SITE_URL}/contest/2000/problem/C`,
            rating: 1900,
            source: "codeforces",
          },
        },
        reason: "upsolve reason",
        priority: 2,
        dueAt: null,
      },
      {
        candidate: {
          kind: "weak-topic",
          problemId: "cses:1639",
          nodeId: "dp",
          name: "Edit Distance",
          url: `${CSES_SITE_URL}/problemset/task/1639`,
          source: "cses",
          rating: 1820,
          target: 1800,
          nodeValue: 1700,
          nodeUncertainty: 100,
          evidence: 15,
          parentId: null,
          parentValue: 2000,
          sigmaBelow: 3,
          seed: {
            id: "cses:1639",
            site: "cses",
            code: "1639",
            contestId: null,
            idx: null,
            name: "Edit Distance",
            url: `${CSES_SITE_URL}/problemset/task/1639`,
            rating: null,
            source: "cses",
          },
        },
        reason: "weak topic reason",
        priority: 1,
        dueAt: null,
      },
    ];

    const secondItems: SelectedPlanItem[] = [
      {
        candidate: {
          kind: "new-problem",
          problemId: "cf:2150D",
          nodeId: "graphs",
          mappedNodes: ["graphs"],
          name: "Unknown Contest Problem",
          url: `${CF_SITE_URL}/contest/2150/problem/D`,
          rating: 2000,
          target: 2000,
          practiceEstimate: 1900,
          seed: {
            id: "cf:2150D",
            site: "cf",
            code: "2150D",
            contestId: "cf:2150",
            idx: "D",
            name: "Unknown Contest Problem",
            url: `${CF_SITE_URL}/contest/2150/problem/D`,
            rating: 2000,
            source: "codeforces",
          },
        },
        reason: "new problem reason",
        priority: 1,
        dueAt: null,
      },
    ];

    // Act
    const saved1 = await saveNewPlan(db, firstItems, clock1);
    const saved2 = await saveNewPlan(db, secondItems, clock2);
    // Re-saving when problem rows already exist skips duplicate inserts.
    const saved3 = await saveNewPlan(db, secondItems, clock2);

    // Assert
    expect(saved1.expired).toBe(0);
    expect(saved1.items).toHaveLength(2);
    expect(saved2.expired).toBe(2);
    expect(saved2.items).toHaveLength(1);
    expect(saved3.expired).toBe(1);

    const problems = await db.selectFrom("problem").selectAll().orderBy("id").execute();
    expect(problems.map((p) => [p.id, p.contest_id, p.metadata_source, p.difficulty])).toEqual([
      ["cf:2000C", "cf:2000", "codeforces", 1900],
      ["cf:2150D", null, "codeforces", 2000],
      ["cses:1639", null, "cses", null],
    ]);

    const rows = await db.selectFrom("plan_item").selectAll().orderBy("id").execute();
    expect(rows.map((r) => [r.problem_id, r.status, r.generator_version])).toEqual([
      ["cf:2000C", "expired", 3],
      ["cses:1639", "expired", 3],
      ["cf:2150D", "expired", 3],
      ["cf:2150D", "pending", 3],
    ]);
  });

  it("reconcilePlanCompletions marks pending items done on the first AC after created_at", async () => {
    // Arrange
    const db = await freshDb();
    const clock = fixedClock(Date.parse("2026-11-20T10:00:00.000Z"));
    await db
      .insertInto("problem")
      .values({
        id: "cf:1500B",
        site: "cf",
        code: "1500B",
        name: "Review Target",
        created_at: "2026-10-01T00:00:00.000Z",
        updated_at: "2026-10-01T00:00:00.000Z",
      })
      .execute();
    // Old AC before plan creation must NOT complete the review item.
    await db
      .insertInto("attempt")
      .values({
        problem_id: "cf:1500B",
        origin: "cf-api",
        verdict: "AC",
        submitted_at: "2026-10-01T00:00:00.000Z",
        submitted_at_precision: "exact",
        created_at: "2026-11-21T00:00:00.000Z",
      })
      .execute();
    await saveNewPlan(
      db,
      [
        {
          candidate: {
            kind: "review",
            problemId: "cf:1500B",
            nodeId: null,
            name: "Review Target",
            url: null,
            rating: 1900,
            practiceEstimate: 1800,
            failuresBeforeAc: 1,
            slow: null,
            stage: 0,
            intervalDays: 7,
            lastAcAt: "2026-10-01T00:00:00.000Z",
            dueAt: "2026-10-08T00:00:00.000Z",
            seed: null,
          },
          reason: "review reason",
          priority: 1,
          dueAt: "2026-10-08T00:00:00.000Z",
        },
      ],
      clock,
    );

    // Still pending after only the historical AC and a new WA.
    await db
      .insertInto("attempt")
      .values({
        problem_id: "cf:1500B",
        origin: "cf-api",
        verdict: "WA",
        submitted_at: "2026-11-21T10:00:00.000Z",
        submitted_at_precision: "exact",
        created_at: "2026-11-21T10:00:00.000Z",
      })
      .execute();
    expect(await reconcilePlanCompletions(db)).toEqual([]);

    // Two ACs after created_at: the earliest one must be recorded.
    const firstAc = await db
      .insertInto("attempt")
      .values({
        problem_id: "cf:1500B",
        origin: "cf-api",
        verdict: "AC",
        submitted_at: "2026-11-22T12:00:00.000Z",
        submitted_at_precision: "exact",
        created_at: "2026-11-22T12:00:00.000Z",
      })
      .returning("id")
      .executeTakeFirstOrThrow();
    await db
      .insertInto("attempt")
      .values({
        problem_id: "cf:1500B",
        origin: "cf-api",
        verdict: "AC",
        submitted_at: "2026-11-23T12:00:00.000Z",
        submitted_at_precision: "exact",
        created_at: "2026-11-23T12:00:00.000Z",
      })
      .execute();

    // Act
    const completed = await reconcilePlanCompletions(db);

    // Assert
    expect(completed).toHaveLength(1);
    expect(completed[0]).toMatchObject({
      problemId: "cf:1500B",
      attemptId: firstAc.id,
      completedAt: "2026-11-22T12:00:00.000Z",
    });
    expect(await loadPendingPlan(db)).toEqual([]);
    const row = await db.selectFrom("plan_item").selectAll().executeTakeFirstOrThrow();
    expect(row.status).toBe("done");
    expect(row.completed_by_attempt_id).toBe(firstAc.id);
    expect(row.completed_at).toBe("2026-11-22T12:00:00.000Z");
  });

  it("reconcilePlanCompletions completes a pending review item on a new AC even when recalls exist", async () => {
    // Arrange
    const db = await freshDb();
    await db
      .insertInto("problem")
      .values({
        id: "cf:1600C",
        site: "cf",
        code: "1600C",
        name: "Recall Target",
        created_at: "2026-10-01T00:00:00.000Z",
        updated_at: "2026-10-01T00:00:00.000Z",
      })
      .execute();
    await recordRecall(
      { db, clock: fixedClock(Date.parse("2026-10-15T10:00:00.000Z")) },
      { problemId: "cf:1600C", planItemId: null, result: "remembered", note: null },
    );
    await saveNewPlan(
      db,
      [
        {
          candidate: {
            kind: "review",
            problemId: "cf:1600C",
            nodeId: null,
            name: "Recall Target",
            url: null,
            rating: 1900,
            practiceEstimate: 1800,
            failuresBeforeAc: 1,
            slow: null,
            stage: 1,
            intervalDays: 21,
            lastAcAt: "2026-10-15T10:00:00.000Z",
            lastRecall: { result: "remembered", at: "2026-10-15T10:00:00.000Z" },
            dueAt: "2026-11-05T10:00:00.000Z",
            seed: null,
          },
          reason: "review reason",
          priority: 1,
          dueAt: "2026-11-05T10:00:00.000Z",
        },
      ],
      fixedClock(Date.parse("2026-11-20T10:00:00.000Z")),
    );
    const newAc = await db
      .insertInto("attempt")
      .values({
        problem_id: "cf:1600C",
        origin: "cf-api",
        verdict: "AC",
        submitted_at: "2026-11-21T10:00:00.000Z",
        submitted_at_precision: "exact",
        created_at: "2026-11-21T10:00:00.000Z",
      })
      .returning("id")
      .executeTakeFirstOrThrow();

    // Act
    const completed = await reconcilePlanCompletions(db);

    // Assert
    expect(completed).toHaveLength(1);
    expect(completed[0]).toMatchObject({
      kind: "review",
      problemId: "cf:1600C",
      attemptId: newAc.id,
      completedAt: "2026-11-21T10:00:00.000Z",
    });
  });

  it("skipPlanItem marks a pending item skipped and rejects unknown or non-pending ids", async () => {
    // Arrange
    const db = await freshDb();
    const saved = await saveNewPlan(
      db,
      [
        {
          candidate: {
            kind: "new-problem",
            problemId: "cf:2100A",
            nodeId: "dp",
            mappedNodes: ["dp"],
            name: "DP Task",
            url: `${CF_SITE_URL}/contest/2100/problem/A`,
            rating: 1900,
            target: 1900,
            practiceEstimate: 1800,
            seed: {
              id: "cf:2100A",
              site: "cf",
              code: "2100A",
              contestId: "cf:2100",
              idx: "A",
              name: "DP Task",
              url: `${CF_SITE_URL}/contest/2100/problem/A`,
              rating: 1900,
              source: "codeforces",
            },
          },
          reason: "new problem reason",
          priority: 1,
          dueAt: null,
        },
      ],
      fixedClock(Date.parse("2026-11-27T10:00:00.000Z")),
    );
    const id = saved.items[0]!.id;

    // Act
    const skipped = await skipPlanItem(db, id);

    // Assert
    expect(skipped.id).toBe(id);
    expect(skipped.status).toBe("skipped");
    expect(await loadPendingPlan(db)).toEqual([]);
    await expect(skipPlanItem(db, id)).rejects.toThrow("already skipped");
    await expect(skipPlanItem(db, 9999)).rejects.toThrow("not found");
  });
});
