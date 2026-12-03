import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { validateEstimate } from "./validate.ts";

const REFS = new Set(["cf:1A", "cf:2A", "cf:3A", "cf:4A"]);

describe("validateEstimate properties", () => {
  it("accepts every valid rating, confidence in (0, 1], subset of references and non-empty reason", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 8, max: 35 }).map((k) => k * 100),
        fc.double({ min: 1e-6, max: 1, noNaN: true, noDefaultInfinity: true }),
        fc.subarray([...REFS]),
        fc.string({ minLength: 1, maxLength: 40 }).filter((s) => s.trim().length > 0),
        (rating, confidence, comparable, reason) => {
          // Act
          const reasons = validateEstimate({ rating, confidence, comparable, reason }, REFS);

          // Assert
          expect(reasons).toEqual([]);
        },
      ),
    );
  });

  it("rejects any rating that is out of bounds or not a multiple of 100", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: -1000, max: 5000 }).filter((r) => r < 800 || r > 3500 || r % 100 !== 0),
        (rating) => {
          // Act
          const reasons = validateEstimate(
            { rating, confidence: 0.8, comparable: ["cf:1A"], reason: "ok" },
            REFS,
          );

          // Assert
          expect(reasons.length).toBeGreaterThan(0);
        },
      ),
    );
  });
});
