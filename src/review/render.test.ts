import { describe, expect, it } from "vitest";
import { renderLog, type LoggedAttempt } from "../ingest/attempt-log.ts";
import type { PendingAttempt, ReviewScope } from "./pending.ts";
import { renderReview } from "./render.ts";

const attempt: LoggedAttempt = {
  id: 7,
  at: "2026-12-01T12:00:00.000Z",
  precision: "day",
  verdict: "WA",
  claimedVerdict: "AC",
  problemId: "cf:2154B",
  origin: "submit",
  contestId: "cf:2154",
  mode: "live",
  failedTest: 2,
  timeMs: 46,
  memoryKb: 256,
  message: null,
  note: null,
  externalId: null,
  uncaptured: false,
};

const latest: ReviewScope = {
  kind: "latest",
  contestId: "cf:2154",
  mode: "live",
  startedAt: "2026-12-01T12:00:00.000Z",
  participationId: 1,
};

describe("review render", () => {
  it("review render given pending attempts prints the log line and the reasons", () => {
    const pending: PendingAttempt[] = [{ attempt, reasons: ["failure", "diverged"] }];
    const logLine = renderLog([attempt], null).trimEnd();

    const text = renderReview(latest, pending);

    expect(text).toBe(
      [
        "latest contest cf:2154 (live, 2026-12-01)",
        `${logLine}  [pending: failure without cause, verdict differs]`,
        "1 attempt to review",
        "",
      ].join("\n"),
    );
  });

  it("review render given several pending attempts counts them", () => {
    const pending: PendingAttempt[] = [
      { attempt, reasons: ["uncaptured"] },
      { attempt: { ...attempt, id: 8 }, reasons: ["failure"] },
    ];

    const text = renderReview({ kind: "problem", problemId: "cf:2154B" }, pending);

    expect(text).toContain("problem cf:2154B\n");
    expect(text).toContain("[pending: not captured]");
    expect(text).toContain("2 attempts to review\n");
  });

  it("review render given nothing pending names the scope and how to ask for another", () => {
    expect(renderReview(latest, [])).toBe(
      "nothing to review in latest contest cf:2154 (live, 2026-12-01)\n" +
        "for another: lubu review <contest|problem> --list\n",
    );
    expect(renderReview({ ...latest, startedAt: null }, [])).toContain(
      "nothing to review in latest contest cf:2154 (live)\n",
    );
    expect(renderReview({ kind: "problem", problemId: "cf:2154B" }, [])).toContain(
      "nothing to review in problem cf:2154B\n",
    );
    expect(
      renderReview({ kind: "contest", contestId: "cf:2154", participationIds: [1] }, []),
    ).toContain("nothing to review in contest cf:2154\n");
  });

  it("review render given a contest without participation says so", () => {
    const text = renderReview({ kind: "contest", contestId: "cf:2154", participationIds: [] }, []);

    expect(text).toContain("contest cf:2154: I have no participation in it\n");
    expect(text).toContain("lubu review <contest|problem> --list");
  });

  it("review render given no participation explains how to give a target", () => {
    const text = renderReview(null, []);

    expect(text).toContain("no live or virtual contest of mine yet");
    expect(text).toContain("lubu review cf:2154 --list");
    expect(text).toContain("lubu review cf:2154B --list");
  });

  it("review render given a fix pending attempt prints the fix reason", () => {
    const pending: PendingAttempt[] = [
      { attempt: { ...attempt, verdict: "AC" }, reasons: ["fix"] },
    ];

    const text = renderReview(latest, pending);

    expect(text).toContain("[pending: AC without fix]");
  });
});
