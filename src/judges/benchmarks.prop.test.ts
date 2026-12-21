import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { computePeerBenchmarks, type SolveSample } from "./benchmarks.ts";

const sampleArb: fc.Arbitrary<SolveSample> = fc.record({
  rating: fc.integer({ min: 800, max: 3000 }),
  solveMinutes: fc.double({ min: 0, max: 300, noNaN: true, noDefaultInfinity: true }),
});

describe("computePeerBenchmarks properties", () => {
  it("quantiles stay ordered within band bounds and respect minSampleSize", () => {
    fc.assert(
      fc.property(
        fc.array(sampleArb, { minLength: 0, maxLength: 60 }),
        fc.integer({ min: 1000, max: 2500 }),
        fc.integer({ min: 1, max: 12 }),
        (samples, userRating, minSampleSize) => {
          const bands = computePeerBenchmarks(samples, userRating, { minSampleSize });
          for (const b of bands) {
            expect(b.sampleSize).toBeGreaterThanOrEqual(minSampleSize);
            expect(b.ratingLow).toBeLessThanOrEqual(b.ratingHigh);
            expect(b.p25Minutes).toBeGreaterThanOrEqual(0);
            expect(b.p25Minutes).toBeLessThanOrEqual(b.medianMinutes);
            expect(b.medianMinutes).toBeLessThanOrEqual(b.p75Minutes);
            const inBand = samples
              .filter((s) => s.rating >= b.ratingLow && s.rating <= b.ratingHigh)
              .map((s) => s.solveMinutes);
            expect(b.sampleSize).toBe(inBand.length);
            expect(b.p25Minutes).toBeGreaterThanOrEqual(Math.min(...inBand));
            expect(b.p75Minutes).toBeLessThanOrEqual(Math.max(...inBand));
          }
        },
      ),
    );
  });

  it("benchmark aggregation is invariant to sample order", () => {
    fc.assert(
      fc.property(
        fc.array(sampleArb, { minLength: 0, maxLength: 40 }),
        fc.integer({ min: 1200, max: 2200 }),
        (samples, userRating) => {
          const reversed = [...samples].reverse();
          expect(computePeerBenchmarks(samples, userRating, { minSampleSize: 4 })).toEqual(
            computePeerBenchmarks(reversed, userRating, { minSampleSize: 4 }),
          );
        },
      ),
    );
  });

  it("benchmark quantiles are shift and scale equivariant", () => {
    fc.assert(
      fc.property(
        fc.array(
          fc.record({
            rating: fc.integer({ min: 1800, max: 2000 }),
            solveMinutes: fc.double({ min: 1, max: 120, noNaN: true, noDefaultInfinity: true }),
          }),
          { minLength: 8, maxLength: 30 },
        ),
        fc.double({ min: 0, max: 50, noNaN: true, noDefaultInfinity: true }),
        fc.double({ min: 0.5, max: 5, noNaN: true, noDefaultInfinity: true }),
        (samples, shift, scale) => {
          const base = computePeerBenchmarks(samples, 1900)[0];
          const shifted = computePeerBenchmarks(
            samples.map((s) => ({ ...s, solveMinutes: s.solveMinutes + shift })),
            1900,
          )[0];
          const scaled = computePeerBenchmarks(
            samples.map((s) => ({ ...s, solveMinutes: s.solveMinutes * scale })),
            1900,
          )[0];
          expect(base).toBeDefined();
          expect(shifted).toBeDefined();
          expect(scaled).toBeDefined();
          if (base && shifted && scaled) {
            expect(shifted.p25Minutes).toBeCloseTo(base.p25Minutes + shift, 8);
            expect(shifted.medianMinutes).toBeCloseTo(base.medianMinutes + shift, 8);
            expect(shifted.p75Minutes).toBeCloseTo(base.p75Minutes + shift, 8);
            expect(scaled.p25Minutes).toBeCloseTo(base.p25Minutes * scale, 8);
            expect(scaled.medianMinutes).toBeCloseTo(base.medianMinutes * scale, 8);
            expect(scaled.p75Minutes).toBeCloseTo(base.p75Minutes * scale, 8);
          }
        },
      ),
    );
  });
});
