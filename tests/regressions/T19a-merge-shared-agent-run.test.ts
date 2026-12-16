// `lubu sync judges` failed the whole source with "UNIQUE constraint failed:
// evaluation.attempt_id, evaluation.agent_run_id" when it merged an uncaptured
// attempt into my own one and both had an evaluation of the same agent run; it
// should keep one evaluation per run and the plan item the copy completed.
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

/** The accepted submission of cf:1110C in the recorded answer. */
const SUBMISSION = "391710201";
const SUBMITTED_S = 1790110653;
const iso = (seconds: number) => new Date(seconds * 1000).toISOString();

describe("regression T19a merge-shared-agent-run", () => {
  it("sync merging an uncaptured attempt keeps the plan item and one evaluation per agent run", async () => {
    // Arrange
    const db = await memoryDb();
    const sync = () =>
      syncJudges({
        db,
        http: fixtureHttp(),
        clock: fixedClock(Date.parse(SEED_STAMP)),
        taxonomy: loadTaxonomy(),
        handles: { codeforces: "lubu-owner" },
        gempro: null,
        captureSince: iso(1_700_000_000),
        sources: ["codeforces"],
      });
    await seedAttempt(db, { problem: "cf:1110C", origin: "comp" });
    await sync();
    const copy = (await attemptRows(db)).find((a) => a.external_id === SUBMISSION);
    expect(copy).toMatchObject({ origin: "cf-api", uncaptured: 1, problem_id: "cf:1110C" });
    const copyId = copy?.id ?? 0;
    const mine = await seedAttempt(db, { problem: "cf:1110C", at: iso(SUBMITTED_S + 60) });
    const item = await seedCompletedItem(db, "cf:1110C", copyId);
    const shared = await seedAgentRun(db);
    const other = await seedAgentRun(db);
    const kept = await seedEvaluation(db, mine, shared);
    await seedEvaluation(db, copyId, shared);
    const moved = await seedEvaluation(db, copyId, other);

    // Act
    const report = await sync();

    // Assert
    expect(report.sources).toMatchObject([{ status: "ok", error: null, attemptsLinked: 1 }]);
    const rows = await attemptRows(db);
    expect(rows.map((a) => a.id)).not.toContain(copyId);
    expect(rows.find((a) => a.id === mine)).toMatchObject({ external_id: SUBMISSION });
    expect(
      await db.selectFrom("plan_item").select(["id", "completed_by_attempt_id"]).execute(),
    ).toEqual([{ id: item, completed_by_attempt_id: mine }]);
    expect(
      await db
        .selectFrom("evaluation")
        .select(["id", "attempt_id", "agent_run_id"])
        .orderBy("id")
        .execute(),
    ).toEqual([
      { id: kept, attempt_id: mine, agent_run_id: shared },
      { id: moved, attempt_id: mine, agent_run_id: other },
    ]);
  });
});
