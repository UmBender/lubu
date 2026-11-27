// The skill estimate's Newton steps bounced between the two ends of the
// bracket, which then shrank too slowly to converge in 200 iterations, so
// a solve or a failure could leave the estimate stuck far from the root
// (fast-check counterexamples, seeds 1329698745 and later); the estimate
// should land on the root of the log-posterior's derivative.
import { describe, expect, it } from "vitest";
import { estimateSkill, solveProbability, type Observation } from "../../src/skills/estimate.ts";

const PRIOR = { mean: 1500, sd: 300 };
const SCALE = 400 / Math.LN10;

/** Derivative of the log-posterior at s; zero at the estimate. */
function slope(obs: readonly Observation[], s: number): number {
  let g = -(s - PRIOR.mean) / PRIOR.sd ** 2;
  for (const o of obs) g += (o.weight * (o.outcome - solveProbability(s, o.difficulty))) / SCALE;
  return g;
}

describe("regression T09 newton-stall", () => {
  it("skill estimate given three solves lands on the root and above two of them", () => {
    // Arrange
    const two: Observation[] = [
      { difficulty: 2215, outcome: 1, weight: 1.1370710185683304 },
      { difficulty: 2256, outcome: 1, weight: 1.3067481698307977 },
    ];
    const three: Observation[] = [
      ...two,
      { difficulty: 2299, outcome: 1, weight: 1.7698974235584122 },
    ];

    // Act
    const before = estimateSkill(two, PRIOR);
    const after = estimateSkill(three, PRIOR);

    // Assert
    expect(Math.abs(slope(two, before.value))).toBeLessThan(1e-9);
    expect(Math.abs(slope(three, after.value))).toBeLessThan(1e-9);
    expect(after.value).toBeGreaterThan(before.value + 50);
  });

  it("skill estimate given a far failure lands on the root just below", () => {
    // Arrange
    const base: Observation[] = [
      { difficulty: 2171, outcome: 1, weight: 0.5388037951456789 },
      { difficulty: 2118, outcome: 0, weight: 0.05806182291170989 },
      { difficulty: 2364, outcome: 1, weight: 2.541659144213999 },
      { difficulty: 2365, outcome: 1, weight: 0.9188618775817121 },
    ];
    const more: Observation[] = [...base, { difficulty: 2908, outcome: 0, weight: 0.01 }];

    // Act
    const before = estimateSkill(base, PRIOR);
    const after = estimateSkill(more, PRIOR);

    // Assert
    expect(Math.abs(slope(base, before.value))).toBeLessThan(1e-9);
    expect(Math.abs(slope(more, after.value))).toBeLessThan(1e-9);
    expect(after.value).toBeLessThan(before.value);
  });
});
