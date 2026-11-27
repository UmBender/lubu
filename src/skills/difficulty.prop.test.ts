import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { atcoderToCf, csesRatings, fitLogSolves } from "./difficulty.ts";

describe("difficulty properties", () => {
  it("atcoder conversion is monotonic", () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 5000 }), fc.integer({ min: 0, max: 5000 }), (x, y) => {
        // Arrange
        const [lo, hi] = x <= y ? [x, y] : [y, x];

        // Act and Assert
        expect(atcoderToCf(lo)).toBeLessThanOrEqual(atcoderToCf(hi));
      }),
    );
  });

  it("atcoder conversion has no jump between neighbours", () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 5000 }), (x) => {
        // Act and Assert: the steepest piece rises 0.75 per point, plus rounding.
        expect(Math.abs(atcoderToCf(x + 1) - atcoderToCf(x))).toBeLessThanOrEqual(1);
      }),
    );
  });

  it("log fit recovers an exact line", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1000, max: 5000 }),
        fc.integer({ min: -400, max: -50 }),
        fc.uniqueArray(fc.integer({ min: 1, max: 200_000 }), { minLength: 2, maxLength: 20 }),
        (a, b, solves) => {
          // Arrange
          const points = solves.map((solved) => ({ solved, rating: a + b * Math.log(solved) }));

          // Act
          const fit = fitLogSolves(points);

          // Assert
          expect(fit?.a).toBeCloseTo(a, 3);
          expect(fit?.b).toBeCloseTo(b, 3);
        },
      ),
    );
  });

  it("cses rating never rises with more solvers inside a section", () => {
    fc.assert(
      fc.property(
        fc.uniqueArray(fc.integer({ min: 1, max: 200_000 }), { minLength: 2, maxLength: 20 }),
        (solves) => {
          // Arrange
          const tasks = solves.map((solved, i) => ({ code: String(i), category: "S", solved }));
          const ratings = csesRatings(tasks, { a: 4000, b: -250, residualSd: 0, n: 2 });

          // Act and Assert
          for (const x of tasks) {
            for (const y of tasks) {
              if (x.solved < y.solved) {
                expect(ratings.get(x.code)).toBeGreaterThanOrEqual(ratings.get(y.code) ?? 0);
              }
            }
          }
        },
      ),
    );
  });
});
