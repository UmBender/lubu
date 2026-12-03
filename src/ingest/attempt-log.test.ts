import { afterEach, describe, expect, it } from "vitest";
import { cleanup, memoryDb, seedAttempt, SEED_STAMP } from "../../tests/fixtures/capture.ts";
import { localDate, manualClock } from "../core/clock.ts";
import { recentAttempts, renderLog } from "./attempt-log.ts";
import { parseContest, startContest } from "./contest-session.ts";

afterEach(cleanup);

const at = (day: number) => `2026-11-${String(day).padStart(2, "0")}T12:00:00.000Z`;

describe("attempt log", () => {
  it("recent attempts come newest first up to the limit", async () => {
    const db = await memoryDb();
    await seedAttempt(db, { problem: "cf:1A", at: at(1) });
    await seedAttempt(db, { problem: "cf:2A", at: at(3) });
    await seedAttempt(db, { problem: "cf:3A", at: at(2) });

    const rows = await recentAttempts(db, { limit: 2 });

    expect(rows.map((r) => r.problemId)).toEqual(["cf:2A", "cf:3A"]);
  });

  it("recent attempts of one problem leave the others out", async () => {
    const db = await memoryDb();
    await seedAttempt(db, { problem: "cf:1A", at: at(1) });
    await seedAttempt(db, { problem: "cf:2A", at: at(3) });

    const rows = await recentAttempts(db, { limit: 10, problem: "cf:1A" });

    expect(rows.map((r) => r.problemId)).toEqual(["cf:1A"]);
  });

  it("log shows the contest details link divergence and uncaptured mark", async () => {
    const db = await memoryDb();
    const { contest } = await startContest(
      db,
      parseContest("cf:2154"),
      "virtual",
      manualClock(Date.parse(SEED_STAMP)),
    );
    const first = await seedAttempt(db, { problem: "cf:2154B", verdict: "TLE", externalId: "345" });
    await db
      .updateTable("attempt")
      .set({
        participation_id: contest.participationId,
        claimed_verdict: "WA",
        failed_test: 3,
        time_ms: 46,
        memory_kb: 256,
        message: "checker says no",
        note: "n=1 breaks",
      })
      .where("id", "=", first)
      .execute();
    await seedAttempt(db, {
      problem: "cf:4A",
      origin: "cf-api",
      verdict: "WA",
      at: at(1),
      externalId: "99",
      uncaptured: true,
    });
    await seedAttempt(db, { problem: "cf:5A", origin: "commit", precision: "day", at: at(2) });
    await seedAttempt(db, {
      problem: "cf:6A",
      origin: "comp",
      precision: "upper-bound",
      at: at(3),
    });

    const text = renderLog(await recentAttempts(db, { limit: 10 }), contest);

    const lines = text.split("\n");
    expect(lines[0]).toContain("open contest: cf:2154 (virtual)");
    expect(lines[1]).toContain(`#${first}`);
    expect(lines[1]).toContain(localDate(Date.parse(SEED_STAMP)));
    for (const part of [
      "TLE",
      "cf:2154B",
      "I said WA",
      "test 3",
      "46 ms",
      "256 KB",
      "contest cf:2154 (virtual)",
      "submission 345",
      "checker says no",
      "n=1 breaks",
    ]) {
      expect(lines[1]).toContain(part);
    }
    expect(text).toContain("not captured");
    expect(text).toContain(`≤${localDate(Date.parse(at(3)))}`);
    expect(text).toContain(localDate(Date.parse(at(2))));
  });

  it("log without attempts says so", () => {
    expect(renderLog([], null)).toBe("no attempts yet\n");
  });
});
