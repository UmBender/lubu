import { sql } from "kysely";
import { afterEach, describe, expect, it } from "vitest";
import {
  cleanup,
  memoryDb,
  seedAttempt,
  seedCompletedItem,
  seedProblem,
  seedRecall,
} from "../../tests/fixtures/capture.ts";
import { fixedClock } from "../core/clock.ts";
import {
  answerReviewRecall,
  formatReviewItem,
  listRecalls,
  loadReviewPlanItem,
  parseRecallAnswer,
  promptReviewRecall,
  recordRecall,
  type ReviewPlanItem,
} from "./recalls.ts";

afterEach(cleanup);

const NOW = Date.UTC(2026, 11, 16, 12);

describe("problem recalls", () => {
  it("recordRecall appends and listRecalls returns every recall by time and id", async () => {
    // Arrange: a recall stored with a later date than the ones written after it
    const db = await memoryDb();
    await seedProblem(db, "cf:1A");
    const attempt = await seedAttempt(db, { problem: "cf:2B" });
    const item = await seedCompletedItem(db, "cf:2B", attempt);
    const later = await seedRecall(db, "cf:1A", { at: "2026-12-20T00:00:00.000Z" });
    const deps = { db, clock: fixedClock(NOW) };

    // Act
    const forgot = await recordRecall(deps, {
      problemId: "cf:2B",
      planItemId: item,
      result: "forgot",
      note: "the invariant",
    });
    const again = await recordRecall(deps, {
      problemId: "cf:2B",
      planItemId: null,
      result: "remembered",
      note: null,
    });

    // Assert
    const createdAt = "2026-12-16T12:00:00.000Z";
    expect(await listRecalls(db)).toEqual([
      {
        id: forgot,
        problemId: "cf:2B",
        planItemId: item,
        result: "forgot",
        note: "the invariant",
        createdAt,
      },
      {
        id: again,
        problemId: "cf:2B",
        planItemId: null,
        result: "remembered",
        note: null,
        createdAt,
      },
      {
        id: later,
        problemId: "cf:1A",
        planItemId: null,
        result: "remembered",
        note: null,
        createdAt: "2026-12-20T00:00:00.000Z",
      },
    ]);
  });

  it("parseRecallAnswer maps y, s, n, blank and rejects unknown input", () => {
    expect(parseRecallAnswer("y")).toBe("remembered");
    expect(parseRecallAnswer(" Y ")).toBe("remembered");
    expect(parseRecallAnswer("s")).toBe("remembered");
    expect(parseRecallAnswer("S")).toBe("remembered");
    expect(parseRecallAnswer("n")).toBe("forgot");
    expect(parseRecallAnswer(" N ")).toBe("forgot");
    expect(parseRecallAnswer("")).toBe("cancel");
    expect(parseRecallAnswer("   ")).toBe("cancel");
    expect(parseRecallAnswer("yes")).toBeNull();
    expect(parseRecallAnswer("no")).toBeNull();
    expect(parseRecallAnswer("?")).toBeNull();
  });

  it("formatReviewItem prints problem id, optional name, url and reason", () => {
    const full: ReviewPlanItem = {
      id: 7,
      kind: "review",
      problemId: "cf:2000A",
      name: "Solved A",
      url: "https://codeforces.com/contest/2000/problem/A",
      reason: "review interval 7d",
      status: "pending",
    };
    const minimal: ReviewPlanItem = {
      id: 8,
      kind: "review",
      problemId: "cf:2000B",
      name: null,
      url: null,
      reason: "review interval 21d",
      status: "pending",
    };

    expect(formatReviewItem(full)).toBe(
      "#7 [review] cf:2000A — Solved A\n  https://codeforces.com/contest/2000/problem/A\n  review interval 7d\n",
    );
    expect(formatReviewItem(minimal)).toBe("#8 [review] cf:2000B\n  review interval 21d\n");
  });

  it("promptReviewRecall asks until valid answer and returns null on Enter", async () => {
    const item: ReviewPlanItem = {
      id: 7,
      kind: "review",
      problemId: "cf:2000A",
      name: "Solved A",
      url: null,
      reason: "review interval 7d",
      status: "pending",
    };

    const askSeq = (answers: string[]) => {
      const queue = [...answers];
      const questions: string[] = [];
      return {
        questions,
        ask: (q: string) => {
          questions.push(q);
          return Promise.resolve(queue.shift() ?? "");
        },
      };
    };

    let output = "";
    const accepted = askSeq(["maybe", "s", "  key dp state  "]);
    const ans1 = await promptReviewRecall(
      { ask: accepted.ask, out: (t) => (output += t) },
      item,
    );
    expect(ans1).toEqual({ result: "remembered", note: "key dp state" });
    expect(accepted.questions).toHaveLength(3);
    expect(output).toContain("#7 [review] cf:2000A — Solved A");
    expect(output).toContain("please answer y, s or n");

    let noNoteOut = "";
    const forgot = askSeq(["n", ""]);
    const ans2 = await promptReviewRecall(
      { ask: forgot.ask, out: (t) => (noNoteOut += t) },
      item,
    );
    expect(ans2).toEqual({ result: "forgot", note: null });

    let cancelOut = "";
    const cancel = askSeq([""]);
    const ans3 = await promptReviewRecall(
      { ask: cancel.ask, out: (t) => (cancelOut += t) },
      item,
    );
    expect(ans3).toBeNull();
    expect(cancel.questions).toHaveLength(1);
  });

  it("loadReviewPlanItem rejects missing, non-review, non-pending and problem-less items", async () => {
    const db = await memoryDb();
    await seedProblem(db, "cf:1A");
    const stamp = "2026-12-16T12:00:00.000Z";
    const insertItem = async (values: {
      kind: string;
      problem_id: string | null;
      status: string;
    }) => {
      const row = await db
        .insertInto("plan_item")
        .values({
          kind: values.kind,
          problem_id: values.problem_id,
          node_id: values.problem_id === null ? "greedy" : null,
          reason: "test",
          priority: 1,
          due_at: null,
          status: values.status,
          generator_version: 3,
          created_at: stamp,
          completed_at: values.status === "done" ? stamp : null,
          completed_by_attempt_id: null,
        })
        .returning("id")
        .executeTakeFirstOrThrow();
      return row.id;
    };

    const upsolve = await insertItem({ kind: "upsolve", problem_id: "cf:1A", status: "pending" });
    const done = await insertItem({ kind: "review", problem_id: "cf:1A", status: "done" });
    const skipped = await insertItem({ kind: "review", problem_id: "cf:1A", status: "skipped" });
    const noProblem = await insertItem({ kind: "review", problem_id: null, status: "pending" });
    const pending = await insertItem({ kind: "review", problem_id: "cf:1A", status: "pending" });

    await expect(loadReviewPlanItem(db, 9999)).rejects.toThrow("plan item #9999 not found");
    await expect(loadReviewPlanItem(db, upsolve)).rejects.toThrow(
      `plan item #${upsolve} is not a review item (upsolve)`,
    );
    await expect(loadReviewPlanItem(db, done)).rejects.toThrow(
      `plan item #${done} is already done`,
    );
    await expect(loadReviewPlanItem(db, skipped)).rejects.toThrow(
      `plan item #${skipped} is already skipped`,
    );
    await expect(loadReviewPlanItem(db, noProblem)).rejects.toThrow(
      `plan item #${noProblem} has no problem`,
    );
    await expect(loadReviewPlanItem(db, pending)).resolves.toMatchObject({
      id: pending,
      kind: "review",
      problemId: "cf:1A",
      status: "pending",
      reason: "test",
    });
  });

  it("answerReviewRecall records recall and completes review item atomically", async () => {
    const db = await memoryDb();
    await seedProblem(db, "cf:1A");
    const { id: itemId } = await db
      .insertInto("plan_item")
      .values({
        kind: "review",
        problem_id: "cf:1A",
        node_id: null,
        reason: "review 7d",
        priority: 1,
        due_at: "2026-12-10T00:00:00.000Z",
        status: "pending",
        generator_version: 3,
        created_at: "2026-12-01T00:00:00.000Z",
        completed_at: null,
        completed_by_attempt_id: null,
      })
      .returning("id")
      .executeTakeFirstOrThrow();

    const saved = await answerReviewRecall(
      { db, clock: fixedClock(NOW) },
      { planItemId: itemId, result: "remembered", note: "remembered invariant" },
    );

    const expectedNow = "2026-12-16T12:00:00.000Z";
    expect(saved).toEqual({
      recallId: expect.any(Number),
      problemId: "cf:1A",
      completedAt: expectedNow,
    });
    expect(await listRecalls(db)).toEqual([
      {
        id: saved.recallId,
        problemId: "cf:1A",
        planItemId: itemId,
        result: "remembered",
        note: "remembered invariant",
        createdAt: expectedNow,
      },
    ]);
    const row = await db
      .selectFrom("plan_item")
      .select(["status", "completed_at", "completed_by_attempt_id"])
      .where("id", "=", itemId)
      .executeTakeFirstOrThrow();
    expect(row).toEqual({
      status: "done",
      completed_at: expectedNow,
      completed_by_attempt_id: null,
    });
  });

  it("answerReviewRecall rolls back when updating plan item fails", async () => {
    const db = await memoryDb();
    await seedProblem(db, "cf:1A");
    const { id: itemId } = await db
      .insertInto("plan_item")
      .values({
        kind: "review",
        problem_id: "cf:1A",
        node_id: null,
        reason: "review 7d",
        priority: 1,
        due_at: "2026-12-10T00:00:00.000Z",
        status: "pending",
        generator_version: 3,
        created_at: "2026-12-01T00:00:00.000Z",
        completed_at: null,
        completed_by_attempt_id: null,
      })
      .returning("id")
      .executeTakeFirstOrThrow();
    await sql`
      CREATE TRIGGER fail_plan_done BEFORE UPDATE ON plan_item
      BEGIN
        SELECT RAISE(ABORT, 'simulated failure');
      END
    `.execute(db);

    await expect(
      answerReviewRecall(
        { db, clock: fixedClock(NOW) },
        { planItemId: itemId, result: "forgot", note: null },
      ),
    ).rejects.toThrow("simulated failure");

    expect(await listRecalls(db)).toEqual([]);
    const row = await db
      .selectFrom("plan_item")
      .select(["status", "completed_at"])
      .where("id", "=", itemId)
      .executeTakeFirstOrThrow();
    expect(row).toEqual({ status: "pending", completed_at: null });
  });
});
