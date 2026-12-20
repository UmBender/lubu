import { afterEach, describe, expect, it } from "vitest";
import { fixedClock } from "../core/clock.ts";
import { recordRecall } from "../review/recalls.ts";
import { migrateToLatest, openDatabase } from "../store/db.ts";
import { loadTaxonomy } from "../taxonomy/load.ts";
import { generatePlan } from "./plan.ts";
import { DEFAULT_PLAN_SETTINGS } from "./types.ts";

const TAXONOMY = loadTaxonomy();
const dbs: ReturnType<typeof openDatabase>[] = [];
afterEach(async () => {
  for (const db of dbs.splice(0)) await db.destroy();
});

async function seededDb() {
  const db = openDatabase(":memory:");
  dbs.push(db);
  await migrateToLatest(db);
  const now = "2026-11-01T10:00:00.000Z";
  await db
    .insertInto("contest")
    .values({
      id: "cf:2000",
      site: "cf",
      name: "Round 2000",
      starts_at: "2026-11-10T14:35:00.000Z",
      created_at: now,
      updated_at: now,
    })
    .execute();
  await db
    .insertInto("participation")
    .values({
      contest_id: "cf:2000",
      mode: "live",
      started_at: "2026-11-10T14:35:00.000Z",
      source: "cf-api",
      created_at: now,
    })
    .execute();
  await db
    .insertInto("problem")
    .values({
      id: "cf:2000A",
      site: "cf",
      code: "2000A",
      contest_id: "cf:2000",
      idx: "A",
      name: "Solved A",
      difficulty: 1800,
      difficulty_scale: "cf-rating",
      metadata_source: "codeforces",
      created_at: now,
      updated_at: now,
    })
    .execute();
  await db
    .insertInto("attempt")
    .values([
      {
        problem_id: "cf:2000A",
        origin: "cf-api",
        verdict: "WA",
        submitted_at: "2026-11-10T14:50:00.000Z",
        submitted_at_precision: "exact",
        created_at: now,
      },
      {
        problem_id: "cf:2000A",
        origin: "cf-api",
        verdict: "AC",
        submitted_at: "2026-11-10T15:00:00.000Z",
        submitted_at_precision: "exact",
        created_at: now,
      },
    ])
    .execute();
  await db
    .insertInto("catalog_problem")
    .values([
      {
        site: "cf",
        code: "2000A",
        contest_id: "cf:2000",
        idx: "A",
        name: "Solved A",
        rating: 1800,
        solved_count: 8000,
        category: null,
        tags_json: JSON.stringify(["greedy"]),
        updated_at: now,
      },
      {
        site: "cf",
        code: "2000B",
        contest_id: "cf:2000",
        idx: "B",
        name: "Missed B",
        rating: 1700,
        solved_count: 5000,
        category: null,
        tags_json: JSON.stringify(["dp"]),
        updated_at: now,
      },
      {
        site: "cf",
        code: "2050C",
        contest_id: "cf:2050",
        idx: "C",
        name: "Fresh C",
        rating: 1700,
        solved_count: 3000,
        category: null,
        tags_json: JSON.stringify(["graphs"]),
        updated_at: now,
      },
      {
        site: "cses",
        code: "1639",
        contest_id: null,
        idx: null,
        name: "Edit Distance",
        rating: null,
        solved_count: 40000,
        category: "Dynamic Programming",
        tags_json: "[]",
        updated_at: now,
      },
    ])
    .execute();
  const ac = await db
    .selectFrom("attempt")
    .select("id")
    .where("problem_id", "=", "cf:2000A")
    .where("verdict", "=", "AC")
    .executeTakeFirstOrThrow();
  await db
    .insertInto("plan_item")
    .values({
      kind: "review",
      problem_id: "cf:2000A",
      node_id: null,
      reason: "earlier review",
      priority: 1,
      due_at: "2026-11-05T00:00:00.000Z",
      status: "done",
      generator_version: 1,
      created_at: "2026-11-05T00:00:00.000Z",
      completed_at: "2026-11-10T15:00:00.000Z",
      completed_by_attempt_id: ac.id,
    })
    .execute();
  return db;
}

describe("generatePlan", () => {
  it("dry run generates the same plan twice without writing to the database", async () => {
    // Arrange
    const db = await seededDb();
    const clock = fixedClock(Date.parse("2026-11-27T12:00:00.000Z"));

    // Act
    const first = await generatePlan({
      db,
      taxonomy: TAXONOMY,
      clock,
      settings: DEFAULT_PLAN_SETTINGS,
    });
    const second = await generatePlan({
      db,
      taxonomy: TAXONOMY,
      clock,
      settings: DEFAULT_PLAN_SETTINGS,
    });

    // Assert
    expect(first).toEqual(second);
    expect(first.items.map((i) => i.candidate.kind)).toContain("upsolve");
    expect(first.items.map((i) => i.candidate.kind)).toContain("review");
    expect(first.generatorVersion).toBe(3);
    expect(first.items.map((i) => i.candidate.kind)).toContain("new-problem");
    expect(
      await db.selectFrom("plan_item").selectAll().where("status", "=", "pending").execute(),
    ).toEqual([]);
    expect(await db.selectFrom("skill_estimate").selectAll().execute()).toEqual([]);
    expect((await db.selectFrom("problem").select("id").execute()).map((p) => p.id)).toEqual([
      "cf:2000A",
    ]);
  });

  it("generate plan reviews a failed gempro problem using its latest agent estimate", async () => {
    // Arrange
    const db = await seededDb();
    const now = "2026-11-01T10:00:00.000Z";
    await db
      .insertInto("problem")
      .values({ id: "gempro:x", site: "gempro", code: "x", created_at: now, updated_at: now })
      .execute();
    await db
      .insertInto("attempt")
      .values(
        (["WA", "AC"] as const).map((verdict, i) => ({
          problem_id: "gempro:x",
          origin: "gempro",
          verdict,
          submitted_at: `2026-11-18T10:0${i}:00.000Z`,
          submitted_at_precision: "exact",
          created_at: now,
        })),
      )
      .execute();
    const run = await db
      .insertInto("agent_run")
      .values({
        agent: "agy",
        model: "m",
        prompt_id: "estimate-difficulty",
        prompt_version: 1,
        input_sha256: "0".repeat(64),
        status: "ok",
        output_json: "{}",
        started_at: now,
      })
      .returning("id")
      .executeTakeFirstOrThrow();
    await db
      .insertInto("difficulty_estimate")
      .values(
        [1200, 1500].map((rating, i) => ({
          problem_id: "gempro:x",
          rating,
          confidence: 0.8,
          agent_run_id: run.id,
          created_at: `2026-11-0${i + 2}T00:00:00.000Z`,
        })),
      )
      .execute();

    // Act
    const plan = await generatePlan({
      db,
      taxonomy: TAXONOMY,
      clock: fixedClock(Date.parse("2026-11-27T12:00:00.000Z")),
      settings: DEFAULT_PLAN_SETTINGS,
    });

    // Assert
    const review = plan.items.find((i) => i.candidate.problemId === "gempro:x");
    expect(review?.candidate).toMatchObject({ kind: "review", rating: 1500 });
  });

  it("generatePlan reads problem_recall entries and updates review schedule and reason", async () => {
    // Arrange
    const db = await seededDb();
    await recordRecall(
      { db, clock: fixedClock(Date.parse("2026-11-18T12:00:00.000Z")) },
      { problemId: "cf:2000A", planItemId: null, result: "remembered", note: null },
    );

    // Act & Assert: 9d after remembered (< 21d) -> not due yet.
    const notDue = await generatePlan({
      db,
      taxonomy: TAXONOMY,
      clock: fixedClock(Date.parse("2026-11-27T12:00:00.000Z")),
      settings: DEFAULT_PLAN_SETTINGS,
    });
    expect(notDue.items.find((i) => i.candidate.problemId === "cf:2000A")).toBeUndefined();

    // 22d after remembered (>= 21d) -> due at stage 1 (21d) and reason cites the recall.
    const afterRemembered = await generatePlan({
      db,
      taxonomy: TAXONOMY,
      clock: fixedClock(Date.parse("2026-12-10T12:00:00.000Z")),
      settings: DEFAULT_PLAN_SETTINGS,
    });
    const rev1 = afterRemembered.items.find((i) => i.candidate.problemId === "cf:2000A");
    expect(rev1?.candidate).toMatchObject({
      kind: "review",
      stage: 1,
      intervalDays: 21,
      lastRecall: { result: "remembered", at: "2026-11-18T12:00:00.000Z" },
    });
    expect(rev1?.reason).toContain("last recall: remembered on 2026-11-18");

    // Recording forgot resets to 7d from the forgot date.
    await recordRecall(
      { db, clock: fixedClock(Date.parse("2026-12-11T12:00:00.000Z")) },
      { problemId: "cf:2000A", planItemId: null, result: "forgot", note: "blanked on dp state" },
    );
    const afterForgot = await generatePlan({
      db,
      taxonomy: TAXONOMY,
      clock: fixedClock(Date.parse("2026-12-19T12:00:00.000Z")),
      settings: DEFAULT_PLAN_SETTINGS,
    });
    const rev2 = afterForgot.items.find((i) => i.candidate.problemId === "cf:2000A");
    expect(rev2?.candidate).toMatchObject({
      kind: "review",
      stage: 0,
      intervalDays: 7,
      lastRecall: { result: "forgot", at: "2026-12-11T12:00:00.000Z" },
    });
    expect(rev2?.reason).toContain("last recall: forgot on 2026-12-11");
  });
});
