// `lubu sync judges` failed the whole Codeforces source with "FOREIGN KEY
// constraint failed" when a provisional problem's attempt was a copy of one
// the real problem already had and an evaluation or a plan item pointed at it;
// it should move both references to the attempt that stays and go on.
import { afterEach, describe, expect, it } from "vitest";
import { fixedClock } from "../../src/core/clock.ts";
import { syncJudges } from "../../src/judges/sync.ts";
import { loadTaxonomy } from "../../src/taxonomy/load.ts";
import {
  attemptRows,
  cleanup,
  memoryDb,
  SEED_STAMP,
  seedAgentRun,
  seedAttempt,
  seedCompletedItem,
  seedEvaluation,
} from "../fixtures/capture.ts";
import { fixtureHttp } from "../fixtures/judges.ts";

afterEach(cleanup);

const LOCAL = "local:cf-round-1065-div-3-a";
const SHA = "a".repeat(64);

describe("regression T19a duplicate-attempt-references", () => {
  it("sync resolving a provisional moves the references of the duplicate attempt", async () => {
    // Arrange
    const db = await memoryDb();
    const kept = await seedAttempt(db, { problem: "cf:2171A", origin: "comp", sha: SHA });
    const copy = await seedAttempt(db, { problem: LOCAL, origin: "comp", sha: SHA });
    await db
      .insertInto("problem_lookup")
      .values({
        problem_id: LOCAL,
        source: "comp",
        site: "cf",
        method: "cf-round",
        contest_name: "codeforces round 1065 div.3",
        division: "3",
        idx: "A",
        created_at: SEED_STAMP,
      })
      .execute();
    const evaluation = await seedEvaluation(db, copy, await seedAgentRun(db));
    const item = await seedCompletedItem(db, LOCAL, copy);

    // Act
    const report = await syncJudges({
      db,
      http: fixtureHttp(),
      clock: fixedClock(Date.parse(SEED_STAMP)),
      taxonomy: loadTaxonomy(),
      handles: {},
      gempro: null,
      sources: ["codeforces"],
    });

    // Assert
    expect(report.sources).toMatchObject([{ status: "ok", error: null }]);
    expect((await attemptRows(db)).map((a) => [a.id, a.problem_id])).toEqual([[kept, "cf:2171A"]]);
    expect(await db.selectFrom("evaluation").select(["id", "attempt_id"]).execute()).toEqual([
      { id: evaluation, attempt_id: kept },
    ]);
    expect(
      await db
        .selectFrom("plan_item")
        .select(["id", "problem_id", "completed_by_attempt_id"])
        .execute(),
    ).toEqual([{ id: item, problem_id: "cf:2171A", completed_by_attempt_id: kept }]);
  });
});
