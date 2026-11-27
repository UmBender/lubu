import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { problemOutcomes, type AttemptFact } from "./outcomes.ts";

const attemptArb: fc.Arbitrary<AttemptFact> = fc.record({
  problemId: fc.constantFrom("cf:1A", "cf:1B", "cses:1068"),
  verdict: fc.constantFrom("AC", "WA", "TLE", "MLE", "RE", "PE", "CE", "UNKNOWN"),
  submittedAt: fc.option(
    fc
      .integer({ min: 0, max: 400 })
      .map((d) => new Date(Date.UTC(2026, 0, 1) + d * 86_400_000).toISOString()),
    { nil: null },
  ),
  precision: fc.constantFrom("exact", "day", "upper-bound"),
});

describe("problem outcomes properties", () => {
  it("outcome of a problem does not depend on attempt order", () => {
    fc.assert(
      fc.property(fc.array(attemptArb, { maxLength: 12 }), fc.nat(), (attempts, seed) => {
        // Arrange: a deterministic shuffle driven by the seed.
        const shuffled = attempts
          .map((a, i) => ({ a, key: (i * 7919 + seed) % 1009 }))
          .sort((x, y) => x.key - y.key)
          .map((x) => x.a);

        // Act and Assert
        expect(problemOutcomes(shuffled)).toEqual(problemOutcomes(attempts));
      }),
    );
  });

  it("outcome exists exactly for problems with a counted verdict", () => {
    fc.assert(
      fc.property(fc.array(attemptArb, { maxLength: 12 }), (attempts) => {
        // Act
        const ids = problemOutcomes(attempts).map((o) => o.problemId);

        // Assert
        const counted = new Set(
          attempts
            .filter((a) => a.verdict !== "CE" && a.verdict !== "UNKNOWN")
            .map((a) => a.problemId),
        );
        expect(ids).toEqual([...counted].sort());
      }),
    );
  });
});
