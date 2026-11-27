import { describe, expect, it } from "vitest";
import { EstimateAnswer } from "./schema.ts";
import { validateEstimate } from "./validate.ts";

const REFS = new Set(["cf:100A", "cf:200B"]);

describe("estimate schema and validation", () => {
  it("accepts a valid estimate within scale and using sent references", () => {
    // Arrange
    const item = {
      rating: 1600,
      confidence: 0.75,
      comparable: ["cf:100A"],
      reason: "Similar greedy proof to cf:100A",
    };

    // Act and Assert
    expect(EstimateAnswer.safeParse({ results: [{ problem: "local:p", ...item }] }).success).toBe(
      true,
    );
    expect(validateEstimate(item, REFS)).toEqual([]);
  });

  it("rejects ratings outside [800, 3500] or not multiples of 100", () => {
    // Arrange
    const base = { confidence: 0.8, comparable: ["cf:100A"], reason: "ok" };

    // Act and Assert
    expect(validateEstimate({ ...base, rating: 700 }, REFS).length).toBeGreaterThan(0);
    expect(validateEstimate({ ...base, rating: 3600 }, REFS).length).toBeGreaterThan(0);
    expect(validateEstimate({ ...base, rating: 1550 }, REFS).length).toBeGreaterThan(0);
    expect(validateEstimate({ ...base, rating: 1500.5 }, REFS).length).toBeGreaterThan(0);
  });

  it("rejects confidence outside (0, 1]", () => {
    // Arrange
    const base = { rating: 1500, comparable: ["cf:100A"], reason: "ok" };

    // Act and Assert
    expect(validateEstimate({ ...base, confidence: 0 }, REFS).length).toBeGreaterThan(0);
    expect(validateEstimate({ ...base, confidence: -0.2 }, REFS).length).toBeGreaterThan(0);
    expect(validateEstimate({ ...base, confidence: 1.01 }, REFS).length).toBeGreaterThan(0);
    expect(validateEstimate({ ...base, confidence: Number.NaN }, REFS).length).toBeGreaterThan(0);
  });

  it("rejects comparable ids not in the references sent or empty reason", () => {
    // Arrange
    const base = { rating: 1500, confidence: 0.5 };

    // Act and Assert
    expect(
      validateEstimate({ ...base, comparable: ["cf:999Z"], reason: "ok" }, REFS).length,
    ).toBeGreaterThan(0);
    expect(
      validateEstimate({ ...base, comparable: ["cf:100A"], reason: "   " }, REFS).length,
    ).toBeGreaterThan(0);
  });
});
