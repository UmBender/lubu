import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { computePilotMetrics, type PilotSample } from "./pilot.ts";

const sampleArb = fc.record({
  problemId: fc.string({ minLength: 1, maxLength: 10 }),
  site: fc.constantFrom("cf", "atcoder"),
  actual: fc.integer({ min: 800, max: 3500 }),
  predicted: fc.integer({ min: 8, max: 35 }).map((k) => k * 100),
  confidence: fc.double({ min: 0.1, max: 1, noNaN: true }),
  reason: fc.constant("ok"),
});

describe("computePilotMetrics properties", () => {
  it("satisfies |bias| <= mae, mae >= 0 and correlation in [-1, 1]", () => {
    fc.assert(
      fc.property(
        fc.array(sampleArb, { minLength: 1, maxLength: 50 }),
        (samples: PilotSample[]) => {
          // Act
          const m = computePilotMetrics(samples);

          // Assert
          expect(m.n).toBe(samples.length);
          expect(m.mae).toBeGreaterThanOrEqual(0);
          expect(Math.abs(m.bias)).toBeLessThanOrEqual(m.mae + 1e-9);
          if (m.correlation !== null) {
            expect(m.correlation).toBeGreaterThanOrEqual(-1 - 1e-9);
            expect(m.correlation).toBeLessThanOrEqual(1 + 1e-9);
          }
        },
      ),
    );
  });

  it("constant offset yields exact mae, bias and unit correlation", () => {
    fc.assert(
      fc.property(
        fc.uniqueArray(fc.integer({ min: 800, max: 3000 }), { minLength: 2, maxLength: 20 }),
        fc.integer({ min: -500, max: 500 }),
        (actuals, shift) => {
          // Arrange
          const samples: PilotSample[] = actuals.map((actual, i) => ({
            problemId: `cf:${i}A`,
            site: "cf",
            actual,
            predicted: actual + shift,
            confidence: 0.8,
            reason: "ok",
          }));

          // Act
          const m = computePilotMetrics(samples);

          // Assert
          expect(m.mae).toBeCloseTo(Math.abs(shift), 9);
          expect(m.bias).toBeCloseTo(shift, 9);
          expect(m.correlation).toBeCloseTo(1, 9);
        },
      ),
    );
  });
});
