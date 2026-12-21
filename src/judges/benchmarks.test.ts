import { describe, expect, it } from "vitest";
import {
  computePeerBenchmarks,
  DEFAULT_BENCHMARK_CONFIG,
  resolveBenchmarkConfig,
  type SolveSample,
} from "./benchmarks.ts";

describe("computePeerBenchmarks", () => {
  it("peer benchmark computes p25 median p75 for peer and higher rating bands", () => {
    // Arrange: 9 peers in [1800, 2000] with deltas 12..28, 9 higher in [2100, 2300] with deltas 6..14
    const samples: SolveSample[] = [
      ...[12, 14, 16, 18, 20, 22, 24, 26, 28].map((solveMinutes, i) => ({
        rating: 1820 + i * 20,
        solveMinutes,
      })),
      ...[6, 7, 8, 9, 10, 11, 12, 13, 14].map((solveMinutes, i) => ({
        rating: 2120 + i * 20,
        solveMinutes,
      })),
      // Out of both bands and invalid samples
      { rating: 1500, solveMinutes: 40 },
      { rating: 2050, solveMinutes: 15 },
      { rating: 1900, solveMinutes: -3 },
      { rating: 1900, solveMinutes: Number.NaN },
      { rating: Number.POSITIVE_INFINITY, solveMinutes: 10 },
    ];

    // Act
    const bands = computePeerBenchmarks(samples, 1900);

    // Assert
    expect(bands).toEqual([
      {
        band: "peer",
        p25Minutes: 16,
        medianMinutes: 20,
        p75Minutes: 24,
        sampleSize: 9,
        ratingLow: 1800,
        ratingHigh: 2000,
      },
      {
        band: "higher",
        p25Minutes: 8,
        medianMinutes: 10,
        p75Minutes: 12,
        sampleSize: 9,
        ratingLow: 2100,
        ratingHigh: 2300,
      },
    ]);
  });

  it("peer benchmark ignores bands below the minimum sample size", () => {
    // Arrange: 7 peers (< 8), 8 higher (= 8)
    const samples: SolveSample[] = [
      ...[10, 12, 14, 16, 18, 20, 22].map((solveMinutes) => ({ rating: 1900, solveMinutes })),
      ...[10, 20, 30, 40, 50, 60, 70, 80].map((solveMinutes) => ({ rating: 2200, solveMinutes })),
    ];

    // Act
    const bands = computePeerBenchmarks(samples, 1900);

    // Assert
    expect(bands).toEqual([
      {
        band: "higher",
        p25Minutes: 27.5,
        medianMinutes: 45,
        p75Minutes: 62.5,
        sampleSize: 8,
        ratingLow: 2100,
        ratingHigh: 2300,
      },
    ]);
  });

  it("peer benchmark supports custom band widths and minimum sample size", () => {
    // Arrange
    const samples: SolveSample[] = [
      { rating: 1460, solveMinutes: 10 },
      { rating: 1500, solveMinutes: 20 },
      { rating: 1540, solveMinutes: 30 },
      { rating: 1650, solveMinutes: 5 },
      { rating: 1700, solveMinutes: 7 },
      { rating: 1750, solveMinutes: 9 },
    ];

    // Act
    const bands = computePeerBenchmarks(samples, 1500, {
      peerHalfWidth: 50,
      higherLowOffset: 150,
      higherHighOffset: 250,
      minSampleSize: 3,
    });

    // Assert
    expect(bands).toEqual([
      {
        band: "peer",
        p25Minutes: 15,
        medianMinutes: 20,
        p75Minutes: 25,
        sampleSize: 3,
        ratingLow: 1450,
        ratingHigh: 1550,
      },
      {
        band: "higher",
        p25Minutes: 6,
        medianMinutes: 7,
        p75Minutes: 8,
        sampleSize: 3,
        ratingLow: 1650,
        ratingHigh: 1750,
      },
    ]);
  });

  it("peer benchmark returns empty array when userRating is not finite or higher band is inverted", () => {
    // Arrange
    const samples: SolveSample[] = Array.from({ length: 10 }, () => ({
      rating: 1900,
      solveMinutes: 15,
    }));

    // Act & Assert
    expect(computePeerBenchmarks(samples, Number.NaN)).toEqual([]);
    expect(
      computePeerBenchmarks(samples, 1900, { higherLowOffset: 400, higherHighOffset: 200 }),
    ).toEqual([
      {
        band: "peer",
        p25Minutes: 15,
        medianMinutes: 15,
        p75Minutes: 15,
        sampleSize: 10,
        ratingLow: 1800,
        ratingHigh: 2000,
      },
    ]);
  });

  it("resolveBenchmarkConfig fills defaults for missing fields", () => {
    // Act & Assert
    expect(resolveBenchmarkConfig()).toEqual(DEFAULT_BENCHMARK_CONFIG);
    expect(resolveBenchmarkConfig({ peerHalfWidth: 150, minSampleSize: 10 })).toEqual({
      peerHalfWidth: 150,
      higherLowOffset: 200,
      higherHighOffset: 400,
      minSampleSize: 10,
    });
  });
});
