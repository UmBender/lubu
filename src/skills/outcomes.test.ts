import { describe, expect, it } from "vitest";
import { problemOutcomes, type AttemptFact } from "./outcomes.ts";

function attempt(fields: Partial<AttemptFact>): AttemptFact {
  return {
    problemId: "cf:1A",
    verdict: "AC",
    submittedAt: "2026-05-01T00:00:00.000Z",
    precision: "exact",
    ...fields,
  };
}

describe("problem outcomes", () => {
  it("outcome given a presumed comp AC and a judge AC keeps one solve with the exact date", () => {
    // Arrange
    const attempts = [
      attempt({ submittedAt: "2026-06-01T00:00:00.000Z", precision: "upper-bound" }),
      attempt({ submittedAt: "2026-04-10T10:00:00.000Z", precision: "exact" }),
    ];

    // Act
    const outcomes = problemOutcomes(attempts);

    // Assert
    expect(outcomes).toEqual([
      { problemId: "cf:1A", solved: true, date: "2026-04-10T10:00:00.000Z", failures: 0 },
    ]);
  });

  it("outcome given two ACs of the same precision keeps the earliest", () => {
    // Arrange
    const attempts = [
      attempt({ submittedAt: "2026-04-12T00:00:00.000Z", precision: "day" }),
      attempt({ submittedAt: "2026-04-11T00:00:00.000Z", precision: "day" }),
      attempt({ submittedAt: "2026-04-01T00:00:00.000Z", precision: "upper-bound" }),
    ];

    // Act
    const [outcome] = problemOutcomes(attempts);

    // Assert
    expect(outcome?.date).toBe("2026-04-11T00:00:00.000Z");
  });

  it("outcome counts failures up to the AC and ignores CE, UNKNOWN and later failures", () => {
    // Arrange
    const attempts = [
      attempt({ verdict: "WA", submittedAt: "2026-04-01T00:00:00.000Z" }),
      attempt({ verdict: "TLE", submittedAt: "2026-04-02T00:00:00.000Z" }),
      attempt({ verdict: "PE", submittedAt: "2026-04-02T01:00:00.000Z" }),
      attempt({ verdict: "WA", submittedAt: null, precision: null }),
      attempt({ verdict: "CE", submittedAt: "2026-04-03T00:00:00.000Z" }),
      attempt({ verdict: "UNKNOWN", submittedAt: "2026-04-03T00:00:00.000Z" }),
      attempt({ verdict: "AC", submittedAt: "2026-04-05T00:00:00.000Z" }),
      attempt({ verdict: "RE", submittedAt: "2026-04-09T00:00:00.000Z" }),
    ];

    // Act
    const [outcome] = problemOutcomes(attempts);

    // Assert
    expect(outcome).toEqual({
      problemId: "cf:1A",
      solved: true,
      date: "2026-04-05T00:00:00.000Z",
      failures: 4,
    });
  });

  it("outcome given only failures is unsolved with the date of the last failure", () => {
    // Arrange
    const attempts = [
      attempt({ verdict: "WA", submittedAt: "2026-04-01T00:00:00.000Z" }),
      attempt({ verdict: "MLE", submittedAt: "2026-04-03T00:00:00.000Z" }),
      attempt({ verdict: "CE", submittedAt: "2026-04-09T00:00:00.000Z" }),
    ];

    // Act
    const outcomes = problemOutcomes(attempts);

    // Assert
    expect(outcomes).toEqual([
      { problemId: "cf:1A", solved: false, date: "2026-04-03T00:00:00.000Z", failures: 2 },
    ]);
  });

  it("outcome given only CE and UNKNOWN leaves the problem out", () => {
    // Arrange
    const attempts = [attempt({ verdict: "CE" }), attempt({ verdict: "UNKNOWN" })];

    // Act and Assert
    expect(problemOutcomes(attempts)).toEqual([]);
  });

  it("outcome given an undated AC has no date and outcomes come sorted by problem", () => {
    // Arrange
    const attempts = [
      attempt({ problemId: "cses:1072", submittedAt: null, precision: null }),
      attempt({ problemId: "atcoder:abc1_a" }),
    ];

    // Act
    const outcomes = problemOutcomes(attempts);

    // Assert
    expect(outcomes.map((o) => o.problemId)).toEqual(["atcoder:abc1_a", "cses:1072"]);
    expect(outcomes[1]).toEqual({ problemId: "cses:1072", solved: true, date: null, failures: 0 });
  });
});
