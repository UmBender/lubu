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
import { listRecalls, recordRecall } from "./recalls.ts";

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
});
