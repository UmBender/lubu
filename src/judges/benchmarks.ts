import type { PeerBenchmarkBand } from "../store/schema.ts";

// Cross-judge contest peer benchmarks (T30, ADR-T30-1): pure quantile
// aggregation over anonymous `(rating, solveMinutes)` samples and the
// judge-agnostic `PeerBenchmarkSource` interface.

export interface SolveSample {
  /** Competitor's rating entering the contest. */
  rating: number;
  /** Incremental solve time in minutes (from previous AC, or contest start for first AC). */
  solveMinutes: number;
}

export interface BenchmarkConfig {
  /** Half-width around `userRating` for the `peer` band (`userRating ± peerHalfWidth`). */
  peerHalfWidth: number;
  /** Lower rating offset above `userRating` for the `higher` band. */
  higherLowOffset: number;
  /** Upper rating offset above `userRating` for the `higher` band. */
  higherHighOffset: number;
  /** Minimum number of samples required to emit a band summary. */
  minSampleSize: number;
}

export const DEFAULT_BENCHMARK_CONFIG: BenchmarkConfig = {
  peerHalfWidth: 100,
  higherLowOffset: 200,
  higherHighOffset: 400,
  minSampleSize: 8,
};

export interface BandSummary {
  band: PeerBenchmarkBand;
  medianMinutes: number;
  p25Minutes: number;
  p75Minutes: number;
  sampleSize: number;
  ratingLow: number;
  ratingHigh: number;
}

export interface ContestBenchmarkRequest {
  /** Full contest id in lubu's DB, e.g. `cf:2183`. */
  contestId: string;
  /** Site key, e.g. `cf`, `atcoder`, `gempro`. */
  site: string;
  /** Site-local contest code, e.g. `2183`, `abc363`. */
  contestCode: string;
  /** User's rating entering the contest, or null when unknown. */
  userRating: number | null;
}

export type ContestSolveSamplesResult =
  | {
      status: "ok";
      /** Tag stored in `contest_peer_benchmark.source`, e.g. `cf-api`. */
      source: string;
      /** Full problem id -> anonymous `(rating, solveMinutes)` samples. */
      samplesByProblem: Map<string, SolveSample[]>;
    }
  | {
      status: "unavailable";
      reason: string;
    };

/** Judge-agnostic source of anonymous competitor solve samples for a contest. */
export interface PeerBenchmarkSource {
  readonly site: string;
  fetchContestSamples(request: ContestBenchmarkRequest): Promise<ContestSolveSamplesResult>;
}

export interface BenchmarkConfigOverrides {
  peerHalfWidth?: number | undefined;
  higherLowOffset?: number | undefined;
  higherHighOffset?: number | undefined;
  minSampleSize?: number | undefined;
}

export function resolveBenchmarkConfig(
  overrides: BenchmarkConfigOverrides = {},
): BenchmarkConfig {
  return {
    peerHalfWidth: overrides.peerHalfWidth ?? DEFAULT_BENCHMARK_CONFIG.peerHalfWidth,
    higherLowOffset: overrides.higherLowOffset ?? DEFAULT_BENCHMARK_CONFIG.higherLowOffset,
    higherHighOffset: overrides.higherHighOffset ?? DEFAULT_BENCHMARK_CONFIG.higherHighOffset,
    minSampleSize: overrides.minSampleSize ?? DEFAULT_BENCHMARK_CONFIG.minSampleSize,
  };
}

/** R-7 linear-interpolation quantile on a non-empty ascending array. */
function quantile(sorted: readonly number[], p: number): number {
  const index = p * (sorted.length - 1);
  const low = Math.floor(index);
  const high = Math.ceil(index);
  const loVal = sorted[low] as number;
  const hiVal = sorted[high] as number;
  return loVal + (hiVal - loVal) * (index - low);
}

/**
 * Computes `p25`, median and `p75` solve minutes for the `peer` and `higher`
 * rating bands around `userRating`. Bands with fewer than `minSampleSize`
 * valid samples are omitted.
 */
export function computePeerBenchmarks(
  samples: readonly SolveSample[],
  userRating: number,
  overrides: BenchmarkConfigOverrides = {},
): BandSummary[] {
  if (!Number.isFinite(userRating)) return [];
  const cfg = resolveBenchmarkConfig(overrides);
  const rating = Math.round(userRating);
  const defs: { band: PeerBenchmarkBand; low: number; high: number }[] = [
    { band: "peer", low: rating - cfg.peerHalfWidth, high: rating + cfg.peerHalfWidth },
    { band: "higher", low: rating + cfg.higherLowOffset, high: rating + cfg.higherHighOffset },
  ];

  const valid = samples.filter(
    (s) => Number.isFinite(s.rating) && Number.isFinite(s.solveMinutes) && s.solveMinutes >= 0,
  );

  const out: BandSummary[] = [];
  for (const def of defs) {
    if (def.high < def.low) continue;
    const times = valid
      .filter((s) => s.rating >= def.low && s.rating <= def.high)
      .map((s) => s.solveMinutes)
      .sort((a, b) => a - b);
    if (times.length < cfg.minSampleSize) continue;
    out.push({
      band: def.band,
      p25Minutes: quantile(times, 0.25),
      medianMinutes: quantile(times, 0.5),
      p75Minutes: quantile(times, 0.75),
      sampleSize: times.length,
      ratingLow: def.low,
      ratingHigh: def.high,
    });
  }
  return out;
}
