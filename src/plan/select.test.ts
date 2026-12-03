import { describe, expect, it } from "vitest";
import { CF_SITE_URL } from "../judges/codeforces.ts";
import { selectPlan } from "./select.ts";
import {
  DEFAULT_PLAN_SETTINGS,
  type CandidatesByKind,
  type NewProblemCandidate,
  type ReviewCandidate,
  type UpsolveCandidate,
  type WeakTopicCandidate,
} from "./types.ts";

function upsolve(code: string): UpsolveCandidate {
  return {
    kind: "upsolve",
    problemId: `cf:${code}`,
    nodeId: null,
    name: `Upsolve ${code}`,
    url: `${CF_SITE_URL}/contest/1000/problem/${code}`,
    contestId: "cf:1000",
    contestName: "Round 1000",
    idx: code.slice(4),
    mode: "live",
    participatedAt: "2026-11-20T14:35:00.000Z",
    rating: 1900,
    contestEstimate: 1750,
    seed: {
      id: `cf:${code}`,
      site: "cf",
      code,
      contestId: "cf:1000",
      idx: code.slice(4),
      name: `Upsolve ${code}`,
      url: `${CF_SITE_URL}/contest/1000/problem/${code}`,
      rating: 1900,
      source: "codeforces",
    },
  };
}

function weak(code: string, nodeId: string): WeakTopicCandidate {
  return {
    kind: "weak-topic",
    problemId: `cf:${code}`,
    nodeId,
    name: `Weak ${code}`,
    url: `${CF_SITE_URL}/contest/2000/problem/${code}`,
    source: "codeforces",
    rating: 1900,
    target: 1900,
    nodeValue: 1800,
    nodeUncertainty: 100,
    evidence: 14,
    parentId: "data-structures",
    parentValue: 2000,
    sigmaBelow: 2,
    seed: {
      id: `cf:${code}`,
      site: "cf",
      code,
      contestId: "cf:2000",
      idx: code.slice(4),
      name: `Weak ${code}`,
      url: `${CF_SITE_URL}/contest/2000/problem/${code}`,
      rating: 1900,
      source: "codeforces",
    },
  };
}

function review(code: string): ReviewCandidate {
  return {
    kind: "review",
    problemId: `cf:${code}`,
    nodeId: null,
    name: `Review ${code}`,
    url: `${CF_SITE_URL}/contest/1500/problem/${code}`,
    rating: 2000,
    practiceEstimate: 1850,
    failuresBeforeAc: 2,
    slow: null,
    stage: 0,
    intervalDays: 7,
    lastAcAt: "2026-11-10T10:00:00.000Z",
    dueAt: "2026-11-17T10:00:00.000Z",
    seed: null,
  };
}

function fresh(code: string, nodeId: string, mappedNodes: string[]): NewProblemCandidate {
  return {
    kind: "new-problem",
    problemId: `cf:${code}`,
    nodeId,
    mappedNodes,
    name: `New ${code}`,
    url: `${CF_SITE_URL}/contest/2100/problem/${code}`,
    rating: 2000,
    target: 2000,
    practiceEstimate: 1900,
    seed: {
      id: `cf:${code}`,
      site: "cf",
      code,
      contestId: "cf:2100",
      idx: code.slice(4),
      name: `New ${code}`,
      url: `${CF_SITE_URL}/contest/2100/problem/${code}`,
      rating: 2000,
      source: "codeforces",
    },
  };
}

describe("selectPlan", () => {
  it("select plan respects configured size and mix order", () => {
    // Arrange
    const candidates: CandidatesByKind = {
      upsolve: [
        upsolve("1000A"),
        upsolve("1000B"),
        upsolve("1000C"),
        upsolve("1000D"),
        upsolve("1000E"),
      ],
      "weak-topic": [
        weak("2000A", "dsu"),
        weak("2000B", "geometry"),
        weak("2000C", "strings"),
        weak("2000D", "dp"),
      ],
      review: [review("1500A"), review("1500B"), review("1500C")],
      "new-problem": [fresh("2100A", "graphs", ["graphs"]), fresh("2100B", "math", ["math"])],
    };

    // Act
    const picked = selectPlan(candidates, DEFAULT_PLAN_SETTINGS);

    // Assert
    expect(picked).toHaveLength(10);
    expect(picked.map((p) => p.candidate.kind)).toEqual([
      "upsolve",
      "upsolve",
      "upsolve",
      "upsolve",
      "weak-topic",
      "weak-topic",
      "weak-topic",
      "review",
      "new-problem",
      "new-problem",
    ]);
    expect(picked[0]?.priority).toBeGreaterThan(picked[9]?.priority ?? 0);
  });

  it("select plan gives missing slots to new problems first and then to the other kinds", () => {
    // Arrange
    const upsolves = [upsolve("1000A"), upsolve("1000B"), upsolve("1000C")];
    const reviews = [review("1500A"), review("1500B")];
    const news = [fresh("2100A", "graphs", ["graphs"]), fresh("2100B", "math", ["math"])];
    const settings = {
      size: 4,
      mix: { upsolve: 1, "weak-topic": 2, review: 1, "new-problem": 0 },
      contestOffset: 120,
    };

    // Act
    const enough = selectPlan(
      { upsolve: upsolves, "weak-topic": [], review: reviews, "new-problem": news },
      settings,
    );
    const short = selectPlan(
      { upsolve: upsolves, "weak-topic": [], review: reviews, "new-problem": [] },
      settings,
    );

    // Assert
    expect(enough.map((p) => p.candidate.problemId)).toEqual([
      "cf:1000A",
      "cf:1500A",
      "cf:2100A",
      "cf:2100B",
    ]);
    expect(short.map((p) => p.candidate.problemId)).toEqual([
      "cf:1000A",
      "cf:1500A",
      "cf:1000B",
      "cf:1000C",
    ]);
  });

  it("select plan never repeats a problem across kinds", () => {
    // Arrange: cf:1000A appears in upsolve, weak-topic and new-problem.
    const candidates: CandidatesByKind = {
      upsolve: [upsolve("1000A")],
      "weak-topic": [weak("1000A", "dsu"), weak("2000B", "geometry")],
      review: [],
      "new-problem": [fresh("1000A", "graphs", ["graphs"]), fresh("2100B", "math", ["math"])],
    };

    // Act
    const picked = selectPlan(candidates, {
      size: 3,
      mix: { upsolve: 1, "weak-topic": 1, review: 0, "new-problem": 1 },
      contestOffset: 120,
    });

    // Assert
    expect(picked.map((p) => p.candidate.problemId)).toEqual(["cf:1000A", "cf:2000B", "cf:2100B"]);
  });

  it("select plan prefers new problems outside weak topic nodes", () => {
    // Arrange: weak-topic selects dsu; first new-problem is tagged dsu, second is tagged graphs.
    const candidates: CandidatesByKind = {
      upsolve: [],
      "weak-topic": [weak("2000A", "dsu")],
      review: [],
      "new-problem": [
        fresh("2100A", "dsu", ["dsu", "data-structures"]),
        fresh("2100B", "graphs", ["graphs"]),
      ],
    };

    // Act
    const picked = selectPlan(candidates, {
      size: 2,
      mix: { upsolve: 0, "weak-topic": 1, review: 0, "new-problem": 1 },
      contestOffset: 120,
    });

    // Assert: 2100B (graphs) beats 2100A (dsu) because dsu is already covered by weak-topic.
    expect(picked.map((p) => p.candidate.problemId)).toEqual(["cf:2000A", "cf:2100B"]);
  });
});
