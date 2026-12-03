import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { CF_SITE_URL } from "../judges/codeforces.ts";
import { selectPlan } from "./select.ts";
import type {
  CandidatesByKind,
  NewProblemCandidate,
  PlanSettings,
  ReviewCandidate,
  UpsolveCandidate,
  WeakTopicCandidate,
} from "./types.ts";

const idArb = fc.integer({ min: 1, max: 30 }).map((n) => `${1000 + n}A`);

const upsolveArb = idArb.map((code): UpsolveCandidate => ({
  kind: "upsolve",
  problemId: `cf:${code}`,
  nodeId: null,
  name: code,
  url: `${CF_SITE_URL}/contest/1000/problem/A`,
  contestId: "cf:1000",
  contestName: "Round",
  idx: "A",
  mode: "live",
  participatedAt: "2026-11-20T00:00:00.000Z",
  rating: 1800,
  contestEstimate: 1700,
  seed: {
    id: `cf:${code}`,
    site: "cf",
    code,
    contestId: "cf:1000",
    idx: "A",
    name: code,
    url: `${CF_SITE_URL}/contest/1000/problem/A`,
    rating: 1800,
    source: "codeforces",
  },
}));

const weakArb = fc
  .tuple(idArb, fc.constantFrom("dsu", "dp", "graphs", "math"))
  .map(([code, nodeId]): WeakTopicCandidate => ({
    kind: "weak-topic",
    problemId: `cf:${code}`,
    nodeId,
    name: code,
    url: `${CF_SITE_URL}/contest/2000/problem/A`,
    source: "codeforces",
    rating: 1900,
    target: 1900,
    nodeValue: 1800,
    nodeUncertainty: 100,
    evidence: 12,
    parentId: null,
    parentValue: 2000,
    sigmaBelow: 2,
    seed: {
      id: `cf:${code}`,
      site: "cf",
      code,
      contestId: "cf:2000",
      idx: "A",
      name: code,
      url: `${CF_SITE_URL}/contest/2000/problem/A`,
      rating: 1900,
      source: "codeforces",
    },
  }));

const reviewArb = idArb.map((code): ReviewCandidate => ({
  kind: "review",
  problemId: `cf:${code}`,
  nodeId: null,
  name: code,
  url: `${CF_SITE_URL}/contest/1500/problem/A`,
  rating: 1900,
  practiceEstimate: 1800,
  failuresBeforeAc: 1,
  slow: null,
  stage: 0,
  intervalDays: 7,
  lastAcAt: "2026-11-01T00:00:00.000Z",
  dueAt: "2026-11-08T00:00:00.000Z",
  seed: null,
}));

const freshArb = fc
  .tuple(idArb, fc.constantFrom("dsu", "dp", "graphs", "math"))
  .map(([code, nodeId]): NewProblemCandidate => ({
    kind: "new-problem",
    problemId: `cf:${code}`,
    nodeId,
    mappedNodes: [nodeId],
    name: code,
    url: `${CF_SITE_URL}/contest/2100/problem/A`,
    rating: 1900,
    target: 1900,
    practiceEstimate: 1800,
    seed: {
      id: `cf:${code}`,
      site: "cf",
      code,
      contestId: "cf:2100",
      idx: "A",
      name: code,
      url: `${CF_SITE_URL}/contest/2100/problem/A`,
      rating: 1900,
      source: "codeforces",
    },
  }));

const candidatesArb: fc.Arbitrary<CandidatesByKind> = fc.record({
  upsolve: fc.array(upsolveArb, { maxLength: 10 }),
  "weak-topic": fc.array(weakArb, { maxLength: 10 }),
  review: fc.array(reviewArb, { maxLength: 10 }),
  "new-problem": fc.array(freshArb, { maxLength: 10 }),
});

const settingsArb: fc.Arbitrary<PlanSettings> = fc.record({
  size: fc.integer({ min: 0, max: 15 }),
  mix: fc.record({
    upsolve: fc.integer({ min: 0, max: 6 }),
    "weak-topic": fc.integer({ min: 0, max: 6 }),
    review: fc.integer({ min: 0, max: 6 }),
    "new-problem": fc.integer({ min: 0, max: 6 }),
  }),
  contestOffset: fc.constant(120),
});

describe("selectPlan properties", () => {
  it("selected plan has at most size items and no duplicate problems", () => {
    fc.assert(
      fc.property(candidatesArb, settingsArb, (candidates, settings) => {
        const picked = selectPlan(candidates, settings);
        const ids = picked.map((p) => p.candidate.problemId);
        expect(picked.length).toBeLessThanOrEqual(settings.size);
        expect(new Set(ids).size).toBe(ids.length);
      }),
    );
  });

  it("selected plan fills up to size whenever enough unique candidates exist", () => {
    fc.assert(
      fc.property(candidatesArb, settingsArb, (candidates, settings) => {
        const unique = new Set([
          ...candidates.upsolve.map((c) => c.problemId),
          ...candidates["weak-topic"].map((c) => c.problemId),
          ...candidates.review.map((c) => c.problemId),
          ...candidates["new-problem"].map((c) => c.problemId),
        ]);
        const picked = selectPlan(candidates, settings);
        expect(picked.length).toBe(Math.min(settings.size, unique.size));
      }),
    );
  });

  it("selected plan never exceeds another quota while unused new problems remain", () => {
    fc.assert(
      fc.property(candidatesArb, settingsArb, (candidates, settings) => {
        const news = candidates["new-problem"].map((c) => ({ ...c, problemId: `new:${c.name}` }));
        const picked = selectPlan({ ...candidates, "new-problem": news }, settings);
        const used = new Set(picked.map((p) => p.candidate.problemId));
        if (news.every((c) => used.has(c.problemId))) return;
        for (const kind of ["upsolve", "weak-topic", "review"] as const) {
          const count = picked.filter((p) => p.candidate.kind === kind).length;
          expect(count).toBeLessThanOrEqual(settings.mix[kind]);
        }
      }),
    );
  });
});
