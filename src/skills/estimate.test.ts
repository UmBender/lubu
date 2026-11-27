import { describe, expect, it } from "vitest";
import { estimateSkill, recencyWeight, solveProbability, type Observation } from "./estimate.ts";

const DAY = 86_400_000;
const NOW = Date.UTC(2026, 10, 26);
const PRIOR = { mean: 1500, sd: 300 };

describe("skill estimate", () => {
  it("solve probability is one half at equal rating and 10 to 1 at 400 above", () => {
    // Act and Assert
    expect(solveProbability(1500, 1500)).toBeCloseTo(0.5);
    expect(solveProbability(1900, 1500)).toBeCloseTo(10 / 11);
  });

  it("estimate without evidence is the prior", () => {
    // Act
    const estimate = estimateSkill([], PRIOR);

    // Assert
    expect(estimate.value).toBeCloseTo(1500);
    expect(estimate.uncertainty).toBeCloseTo(300);
  });

  it("estimate given balanced results at one difficulty lands on it", () => {
    // Arrange
    const obs: Observation[] = [
      { difficulty: 1800, outcome: 1, weight: 5 },
      { difficulty: 1800, outcome: 0, weight: 5 },
    ];

    // Act
    const estimate = estimateSkill(obs, { mean: 1800, sd: 300 });

    // Assert
    expect(estimate.value).toBeCloseTo(1800, 3);
    expect(estimate.uncertainty).toBeLessThan(300);
  });

  it("estimate given only solves rises above the prior but stays finite", () => {
    // Arrange
    const obs: Observation[] = Array.from({ length: 30 }, () => ({
      difficulty: 1600,
      outcome: 1,
      weight: 1,
    }));

    // Act
    const estimate = estimateSkill(obs, PRIOR);

    // Assert
    expect(estimate.value).toBeGreaterThan(1600);
    expect(estimate.value).toBeLessThan(3500);
  });

  it("estimate ignores observations with zero weight", () => {
    // Arrange
    const obs: Observation[] = [{ difficulty: 3000, outcome: 1, weight: 0 }];

    // Act and Assert
    expect(estimateSkill(obs, PRIOR)).toEqual(estimateSkill([], PRIOR));
  });

  it("recency weight is 1 today, 0.5 after 182.5 days and 0.5 without a date", () => {
    // Act and Assert
    expect(recencyWeight(new Date(NOW).toISOString(), NOW)).toBe(1);
    expect(recencyWeight(new Date(NOW - 182.5 * DAY).toISOString(), NOW)).toBeCloseTo(0.5);
    expect(recencyWeight(new Date(NOW - 365 * DAY).toISOString(), NOW)).toBeCloseTo(0.25);
    expect(recencyWeight(null, NOW)).toBe(0.5);
  });

  it("recency weight of a date in the future is 1", () => {
    // Act and Assert
    expect(recencyWeight(new Date(NOW + 10 * DAY).toISOString(), NOW)).toBe(1);
  });
});
