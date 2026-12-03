import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { CF_SITE_URL } from "../judges/codeforces.ts";
import { formatReason } from "./reason.ts";
import type { PlanCandidate } from "./types.ts";

const candidateArb: fc.Arbitrary<PlanCandidate> = fc.oneof(
  fc
    .record({
      rating: fc.integer({ min: 800, max: 3500 }),
      contestEstimate: fc.integer({ min: 800, max: 3500 }),
      mode: fc.constantFrom("live" as const, "virtual" as const),
      participatedAt: fc.option(fc.constant("2026-11-20T14:35:00.000Z"), { nil: null }),
    })
    .map((r) => ({
      kind: "upsolve" as const,
      problemId: "cf:2000C",
      nodeId: null,
      name: "P",
      url: `${CF_SITE_URL}/contest/2000/problem/C`,
      contestId: "cf:2000",
      contestName: "Round 2000",
      idx: "C",
      mode: r.mode,
      participatedAt: r.participatedAt,
      rating: r.rating,
      contestEstimate: r.contestEstimate,
      seed: {
        id: "cf:2000C",
        site: "cf" as const,
        code: "2000C",
        contestId: "cf:2000",
        idx: "C",
        name: "P",
        url: `${CF_SITE_URL}/contest/2000/problem/C`,
        rating: r.rating,
        source: "codeforces" as const,
      },
    })),
  fc
    .record({
      nodeValue: fc.integer({ min: 800, max: 3000 }),
      nodeUncertainty: fc.integer({ min: 10, max: 300 }),
      parentId: fc.option(fc.constant("graphs"), { nil: null }),
      source: fc.constantFrom("codeforces" as const, "cses" as const),
    })
    .map((r) => ({
      kind: "weak-topic" as const,
      problemId: "cf:2000D",
      nodeId: "trees",
      name: "T",
      url: `${CF_SITE_URL}/contest/2000/problem/D`,
      source: r.source,
      rating: r.nodeValue + 100,
      target: r.nodeValue + 100,
      nodeValue: r.nodeValue,
      nodeUncertainty: r.nodeUncertainty,
      evidence: 15,
      parentId: r.parentId,
      parentValue: r.nodeValue + 2 * r.nodeUncertainty,
      sigmaBelow: 2,
      seed: {
        id: "cf:2000D",
        site: "cf" as const,
        code: "2000D",
        contestId: "cf:2000",
        idx: "D",
        name: "T",
        url: `${CF_SITE_URL}/contest/2000/problem/D`,
        rating: r.nodeValue + 100,
        source: "codeforces" as const,
      },
    })),
  fc
    .record({
      failuresBeforeAc: fc.integer({ min: 0, max: 5 }),
      slow: fc.option(fc.constant({ minutes: 52, thresholdMinutes: 31 }), { nil: null }),
      intervalDays: fc.constantFrom(7, 21, 60, 180),
      stage: fc.integer({ min: 0, max: 3 }),
    })
    .filter((r) => r.failuresBeforeAc > 0 || r.slow !== null)
    .map((r) => ({
      kind: "review" as const,
      problemId: "cf:1500B",
      nodeId: null,
      name: "R",
      url: `${CF_SITE_URL}/contest/1500/problem/B`,
      rating: 1900,
      practiceEstimate: 1800,
      failuresBeforeAc: r.failuresBeforeAc,
      slow: r.slow,
      stage: r.stage,
      intervalDays: r.intervalDays,
      lastAcAt: "2026-10-01T00:00:00.000Z",
      dueAt: "2026-10-08T00:00:00.000Z",
      seed: null,
    })),
  fc
    .record({
      nodeId: fc.option(fc.constant("dp"), { nil: null }),
      rating: fc.integer({ min: 800, max: 3500 }),
    })
    .map((r) => ({
      kind: "new-problem" as const,
      problemId: "cf:2100E",
      nodeId: r.nodeId,
      mappedNodes: r.nodeId === null ? [] : [r.nodeId],
      name: "N",
      url: `${CF_SITE_URL}/contest/2100/problem/E`,
      rating: r.rating,
      target: r.rating,
      practiceEstimate: 1800,
      seed: {
        id: "cf:2100E",
        site: "cf" as const,
        code: "2100E",
        contestId: "cf:2100",
        idx: "E",
        name: "N",
        url: `${CF_SITE_URL}/contest/2100/problem/E`,
        rating: r.rating,
        source: "codeforces" as const,
      },
    })),
);

describe("formatReason properties", () => {
  it("formatReason always returns a non-empty trimmed string", () => {
    fc.assert(
      fc.property(candidateArb, (candidate) => {
        const text = formatReason(candidate);
        expect(text.trim().length).toBeGreaterThan(0);
        expect(text).toBe(text.trim());
      }),
    );
  });
});
