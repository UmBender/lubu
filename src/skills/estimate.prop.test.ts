import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { estimateSkill, type Observation } from "./estimate.ts";

const PRIOR = { mean: 1500, sd: 300 };

const obsArb: fc.Arbitrary<Observation> = fc.record({
  difficulty: fc.integer({ min: 800, max: 3500 }),
  outcome: fc.constantFrom(0 as const, 1 as const),
  weight: fc.double({ min: 0.01, max: 3, noNaN: true }),
});
const listArb = fc.array(obsArb, { maxLength: 40 });
const TOLERANCE = 1e-6;

describe("skill estimate properties", () => {
  it("one more solve never lowers the estimate", () => {
    fc.assert(
      fc.property(listArb, obsArb, (obs, extra) => {
        // Act
        const before = estimateSkill(obs, PRIOR).value;
        const after = estimateSkill([...obs, { ...extra, outcome: 1 }], PRIOR).value;

        // Assert
        expect(after).toBeGreaterThanOrEqual(before - TOLERANCE);
      }),
    );
  });

  it("one more failure never raises the estimate", () => {
    fc.assert(
      fc.property(listArb, obsArb, (obs, extra) => {
        // Act
        const before = estimateSkill(obs, PRIOR).value;
        const after = estimateSkill([...obs, { ...extra, outcome: 0 }], PRIOR).value;

        // Assert
        expect(after).toBeLessThanOrEqual(before + TOLERANCE);
      }),
    );
  });

  it("a harder solve never gives a lower estimate", () => {
    fc.assert(
      fc.property(listArb, obsArb, fc.integer({ min: 0, max: 1000 }), (obs, extra, delta) => {
        // Arrange
        const easy = { ...extra, outcome: 1 as const };
        const hard = { ...easy, difficulty: easy.difficulty + delta };

        // Act
        const withEasy = estimateSkill([...obs, easy], PRIOR).value;
        const withHard = estimateSkill([...obs, hard], PRIOR).value;

        // Assert
        expect(withHard).toBeGreaterThanOrEqual(withEasy - TOLERANCE);
      }),
    );
  });

  it("more evidence at the same estimate never raises the uncertainty", () => {
    fc.assert(
      fc.property(listArb, fc.double({ min: 0.01, max: 3, noNaN: true }), (obs, w) => {
        // Arrange: a balanced pair at the current estimate leaves it in place.
        const base = estimateSkill(obs, PRIOR);
        const d = base.value;
        const more: Observation[] = [
          ...obs,
          { difficulty: d, outcome: 1, weight: w },
          { difficulty: d, outcome: 0, weight: w },
        ];

        // Act
        const after = estimateSkill(more, PRIOR);

        // Assert
        expect(after.value).toBeCloseTo(base.value, 3);
        expect(after.uncertainty).toBeLessThanOrEqual(base.uncertainty + TOLERANCE);
      }),
    );
  });

  it("estimate is finite and the uncertainty is positive and at most the prior", () => {
    fc.assert(
      fc.property(listArb, (obs) => {
        // Act
        const estimate = estimateSkill(obs, PRIOR);

        // Assert
        expect(Number.isFinite(estimate.value)).toBe(true);
        expect(estimate.uncertainty).toBeGreaterThan(0);
        expect(estimate.uncertainty).toBeLessThanOrEqual(PRIOR.sd + TOLERANCE);
      }),
    );
  });
});
