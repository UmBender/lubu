import { describe, expect, it } from "vitest";
import {
  slowSolves,
  solveTiming,
  type SlowAttemptFact,
  type SlowParticipationFact,
} from "./slow.ts";

const MINUTE = 60_000;
const START = Date.parse("2026-10-01T12:00:00.000Z");

/** One contest per entry: a single problem solved `minutes` after the start. */
function contests(minutes: readonly number[], mode = "live") {
  const participations: SlowParticipationFact[] = [];
  const attempts: SlowAttemptFact[] = [];
  const ratings = new Map<string, number>();
  minutes.forEach((m, i) => {
    participations.push({ id: i + 1, mode, startedAt: new Date(START).toISOString() });
    attempts.push({
      problemId: `cf:${i + 1}A`,
      participationId: i + 1,
      verdict: "AC",
      submittedAt: new Date(START + m * MINUTE).toISOString(),
      precision: "exact",
    });
    ratings.set(`cf:${i + 1}A`, 1400);
  });
  return { participations, attempts, ratings };
}

describe("slow solves", () => {
  it("slow solves given eight peers marks only the times above the 75th percentile", () => {
    // Arrange
    const input = contests([10, 11, 12, 13, 14, 15, 50, 60]);

    // Act
    const slow = slowSolves(input);

    // Assert
    expect([...slow.keys()].sort()).toEqual(["cf:7A", "cf:8A"]);
    expect(slow.get("cf:8A")).toEqual({ minutes: 60, thresholdMinutes: 15 });
  });

  it("slow solves given fewer than eight peers marks nothing", () => {
    expect(slowSolves(contests([10, 11, 12, 13, 14, 15, 90])).size).toBe(0);
  });

  it("slow solves given ratings more than 100 apart does not compare them", () => {
    // Arrange
    const input = contests([10, 11, 12, 13, 14, 15, 16, 90]);
    input.ratings.set("cf:8A", 1600);

    // Act and Assert
    expect(slowSolves(input).size).toBe(0);
  });

  it("slow solves measures each problem from the previous AC of the contest", () => {
    // Arrange: a ninth contest solves two problems at minutes 80 and 85.
    const input = contests([10, 11, 12, 13, 14, 15, 16, 17]);
    input.participations.push({ id: 9, mode: "virtual", startedAt: new Date(START).toISOString() });
    for (const [code, minute] of [
      ["9A", 80],
      ["9B", 85],
    ] as const) {
      input.attempts.push({
        problemId: `cf:${code}`,
        participationId: 9,
        verdict: "AC",
        submittedAt: new Date(START + minute * MINUTE).toISOString(),
        precision: "exact",
      });
      input.ratings.set(`cf:${code}`, 1400);
    }

    // Act
    const slow = slowSolves(input);

    // Assert
    expect(slow.get("cf:9A")?.minutes).toBe(80);
    expect(slow.has("cf:9B")).toBe(false);
  });

  it("slow solves ignores practice inexact dates and problems solved before the contest", () => {
    // Arrange
    const practice = contests([10, 11, 12, 13, 14, 15, 16, 90], "practice");
    const inexact = contests([10, 11, 12, 13, 14, 15, 16, 90]);
    inexact.attempts[7] = { ...inexact.attempts[7]!, precision: "upper-bound" };
    const earlier = contests([10, 11, 12, 13, 14, 15, 16, 17, 90]);
    earlier.attempts.push({
      problemId: "cf:9A",
      participationId: null,
      verdict: "AC",
      submittedAt: "2026-09-01T00:00:00.000Z",
      precision: "exact",
    });

    // Act and Assert
    expect(slowSolves(practice).size).toBe(0);
    expect(slowSolves(inexact).size).toBe(0);
    expect(slowSolves(earlier).has("cf:9A")).toBe(false);
  });

  it("solveTiming exposes the p75 threshold for both fast and slow solves", () => {
    // Arrange
    const input = contests([10, 11, 12, 13, 14, 15, 50, 60]);

    // Act
    const timing = solveTiming(input);

    // Assert
    expect(timing.size).toBe(8);
    expect(timing.get("cf:1A")).toEqual({ minutes: 10, thresholdMinutes: 15, slow: false });
    expect(timing.get("cf:6A")).toEqual({ minutes: 15, thresholdMinutes: 15, slow: false });
    expect(timing.get("cf:7A")).toEqual({ minutes: 50, thresholdMinutes: 15, slow: true });
    expect(timing.get("cf:8A")).toEqual({ minutes: 60, thresholdMinutes: 15, slow: true });
  });
});
