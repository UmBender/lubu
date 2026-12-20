import { describe, expect, it } from "vitest";
import { CF_SITE_URL } from "../judges/codeforces.ts";
import { CSES_SITE_URL } from "../judges/cses.ts";
import type { NodeSkill } from "../skills/model.ts";
import type { CatalogEntry } from "../skills/recommend.ts";
import { loadTaxonomy } from "../taxonomy/load.ts";
import {
  newProblemCandidates,
  reviewCandidates,
  upsolveCandidates,
  weakTopicCandidates,
  type CsesCatalogEntry,
  type ParticipationFact,
  type ReviewAttemptFact,
  type ReviewProblemFact,
  type ReviewRecallFact,
} from "./candidates.ts";

const TAXONOMY = loadTaxonomy();
const DAY_MS = 86_400_000;

function cfEntry(
  code: string,
  rating: number | null,
  tags: string[],
  solvedCount = 500,
): CatalogEntry {
  const contest = /^\d+/.exec(code)?.[0] ?? "";
  return {
    code,
    contestId: `cf:${contest}`,
    idx: code.slice(contest.length),
    name: `Problem ${code}`,
    rating,
    solvedCount,
    tags,
  };
}

function nodeSkill(
  nodeId: string,
  value: number,
  uncertainty: number,
  evidence: number,
): NodeSkill {
  return { nodeId, value, uncertainty, evidence, lastEvidenceAt: null, suggestions: [] };
}

describe("upsolve candidates", () => {
  it("upsolve candidates include only rated unsolved problems of participated CF contests up to contest estimate + 300", () => {
    // Arrange
    const participations: ParticipationFact[] = [
      {
        contestId: "cf:2000",
        contestName: "Codeforces Round 2000",
        contestStartsAt: "2026-11-10T14:35:00.000Z",
        mode: "live",
        startedAt: "2026-11-10T14:35:00.000Z",
      },
    ];
    const cfCatalog = [
      cfEntry("2000A", 1400, ["greedy"]),
      cfEntry("2000B", 1900, ["dp"]),
      cfEntry("2000C", 2000, ["graphs"]),
      cfEntry("2000D", 2100, ["trees"]),
      cfEntry("2000E", null, ["math"]),
      cfEntry("1999A", 1500, ["greedy"]),
    ];

    // Act: contest estimate 1700 => cap 2000; 2000A already solved.
    const candidates = upsolveCandidates({
      participations,
      cfCatalog,
      solvedProblems: new Set(["cf:2000A"]),
      contestEstimate: 1700,
    });

    // Assert
    expect(candidates.map((c) => c.problemId)).toEqual(["cf:2000B", "cf:2000C"]);
    expect(candidates[0]).toMatchObject({
      kind: "upsolve",
      contestId: "cf:2000",
      contestName: "Codeforces Round 2000",
      idx: "B",
      mode: "live",
      rating: 1900,
      contestEstimate: 1700,
      url: `${CF_SITE_URL}/contest/2000/problem/B`,
    });
  });

  it("upsolve candidates order by newest participation first then problem letter", () => {
    // Arrange: older contest 1800 was taken virtually more recently than live contest 1900.
    const participations: ParticipationFact[] = [
      {
        contestId: "cf:1900",
        contestName: "Round 1900",
        contestStartsAt: "2026-10-01T14:35:00.000Z",
        mode: "live",
        startedAt: "2026-10-01T14:35:00.000Z",
      },
      {
        contestId: "cf:1800",
        contestName: "Round 1800",
        contestStartsAt: "2024-05-01T14:35:00.000Z",
        mode: "virtual",
        startedAt: "2026-11-20T18:00:00.000Z",
      },
    ];
    const cfCatalog = [
      cfEntry("1900C", 1600, ["dp"]),
      cfEntry("1900B", 1500, ["greedy"]),
      cfEntry("1800C2", 1800, ["graphs"]),
      cfEntry("1800C1", 1700, ["graphs"]),
    ];

    // Act
    const candidates = upsolveCandidates({
      participations,
      cfCatalog,
      solvedProblems: new Set(),
      contestEstimate: 1600,
    });

    // Assert
    expect(candidates.map((c) => c.problemId)).toEqual([
      "cf:1800C1",
      "cf:1800C2",
      "cf:1900B",
      "cf:1900C",
    ]);
    expect(candidates[0]?.mode).toBe("virtual");
  });

  it("upsolve candidates exclude practice participations and solved problems", () => {
    // Arrange
    const participations: ParticipationFact[] = [
      {
        contestId: "cf:2010",
        contestName: "Practice Contest",
        contestStartsAt: "2026-11-15T14:35:00.000Z",
        mode: "practice",
        startedAt: "2026-11-15T14:35:00.000Z",
      },
      {
        contestId: "atcoder:abc300",
        contestName: "ABC 300",
        contestStartsAt: "2026-11-16T12:00:00.000Z",
        mode: "live",
        startedAt: "2026-11-16T12:00:00.000Z",
      },
    ];
    const cfCatalog = [cfEntry("2010A", 1200, ["greedy"])];

    // Act
    const candidates = upsolveCandidates({
      participations,
      cfCatalog,
      solvedProblems: new Set(),
      contestEstimate: 1600,
    });

    // Assert
    expect(candidates).toEqual([]);
  });
});

describe("weak topic candidates", () => {
  it("weak topic candidates require at least 10 problems and 1 uncertainty below parent or global", () => {
    // Arrange
    const nodes: NodeSkill[] = [
      nodeSkill("data-structures", 2000, 80, 40),
      // Weak: (2000 - 1800) / 100 = 2.0 sigma below data-structures, evidence 12.
      nodeSkill("dsu", 1800, 100, 12),
      // Not enough evidence (9 < 10).
      nodeSkill("graphs", 1700, 100, 9),
      // Area compared against global (2000): (2000 - 1850) / 100 = 1.5 sigma below global.
      nodeSkill("geometry", 1850, 100, 15),
      // Too close to global: (2000 - 1920) / 100 = 0.8 < 1.0.
      nodeSkill("strings", 1920, 100, 20),
    ];
    const cfCatalog = [
      cfEntry("2100C", 1900, ["dsu"]),
      cfEntry("2101C", 2000, ["geometry"]),
      cfEntry("2102C", 1800, ["graphs"]),
      cfEntry("2103C", 2000, ["strings"]),
    ];

    // Act
    const candidates = weakTopicCandidates({
      nodes,
      globalValue: 2000,
      taxonomy: TAXONOMY,
      cfCatalog,
      csesCatalog: [],
      csesRatings: new Map(),
      attemptedProblems: new Set(),
    });

    // Assert: dsu (2.0σ) before geometry (1.5σ); graphs (<10) and strings (<1σ) excluded.
    expect(candidates.map((c) => c.nodeId)).toEqual(["dsu", "geometry"]);
    expect(candidates[0]?.parentId).toBe("data-structures");
    expect(candidates[0]?.sigmaBelow).toBeCloseTo(2.0);
    expect(candidates[1]?.parentId).toBeNull();
    expect(candidates[1]?.parentValue).toBe(2000);
  });

  it("weak topic candidates pick unattempted CF problem near estimate + 100 using newest contest first", () => {
    // Arrange
    const nodes = [nodeSkill("data-structures", 2000, 80, 30), nodeSkill("dsu", 1800, 100, 15)];
    const cfCatalog = [
      cfEntry("1500C", 1900, ["dsu"], 9000),
      cfEntry("2100C", 1900, ["dsu"], 200),
      cfEntry("2200C", 1900, ["dsu"], 100), // attempted -> skipped
      cfEntry("2300C", 2000, ["dsu"], 100), // off target when exact 1900 exists
    ];

    // Act
    const candidates = weakTopicCandidates({
      nodes,
      globalValue: 2000,
      taxonomy: TAXONOMY,
      cfCatalog,
      csesCatalog: [],
      csesRatings: new Map(),
      attemptedProblems: new Set(["cf:2200C"]),
    });

    // Assert
    expect(candidates).toHaveLength(1);
    expect(candidates[0]?.problemId).toBe("cf:2100C");
    expect(candidates[0]?.source).toBe("codeforces");
    expect(candidates[0]?.target).toBe(1900);
  });

  it("weak topic candidates fall back to CSES only when no CF problem is in range", () => {
    // Arrange: dp is weak (1700 vs global 2000, u=100 => target 1800).
    // CF only has 2400 (out of ±100 range), CSES Dynamic Programming has 1820.
    const nodes = [nodeSkill("dp", 1700, 100, 20)];
    const cfCatalog = [cfEntry("2100F", 2400, ["dp"])];
    const csesCatalog: CsesCatalogEntry[] = [
      {
        code: "1635",
        name: "Coin Combinations I",
        category: "Dynamic Programming",
        solvedCount: 50000,
      },
      { code: "1638", name: "Grid Paths", category: "Dynamic Programming", solvedCount: 42000 },
      { code: "1639", name: "Edit Distance", category: "Dynamic Programming", solvedCount: 40000 },
      {
        code: "1640",
        name: "Array Description",
        category: "Dynamic Programming",
        solvedCount: 30000,
      },
      { code: "1158", name: "Book Shop", category: "Dynamic Programming", solvedCount: 45000 },
    ];
    const csesRatings = new Map([
      ["1635", 1300],
      ["1638", 1860],
      ["1639", 1820],
      ["1640", 1820],
      ["1158", 1820],
    ]);

    // Act
    const candidates = weakTopicCandidates({
      nodes,
      globalValue: 2000,
      taxonomy: TAXONOMY,
      cfCatalog,
      csesCatalog,
      csesRatings,
      attemptedProblems: new Set(["cses:1158"]),
    });

    // Assert
    expect(candidates).toHaveLength(1);
    expect(candidates[0]).toMatchObject({
      kind: "weak-topic",
      nodeId: "dp",
      problemId: "cses:1639",
      source: "cses",
      rating: 1820,
      url: `${CSES_SITE_URL}/problemset/task/1639`,
    });

    // When a CF problem IS in range, CF wins over CSES.
    const withCf = weakTopicCandidates({
      nodes,
      globalValue: 2000,
      taxonomy: TAXONOMY,
      cfCatalog: [cfEntry("2050D", 1800, ["dp"])],
      csesCatalog,
      csesRatings,
      attemptedProblems: new Set(["cses:1158"]),
    });
    expect(withCf[0]?.problemId).toBe("cf:2050D");
    expect(withCf[0]?.source).toBe("codeforces");
  });

  it("weak topic candidates never reuse the same problem across two weak nodes", () => {
    // Arrange: both dsu and data-structures are weak, and cf:2100D is tagged dsu (which rolls up to data-structures).
    const nodes = [nodeSkill("data-structures", 1800, 100, 25), nodeSkill("dsu", 1600, 80, 12)];
    const cfCatalog = [
      cfEntry("2100D", 1700, ["dsu"]),
      cfEntry("2090D", 1800, ["dsu"]),
      cfEntry("2080D", 1900, ["data structures"]),
    ];

    // Act
    const candidates = weakTopicCandidates({
      nodes,
      globalValue: 2000,
      taxonomy: TAXONOMY,
      cfCatalog,
      csesCatalog: [],
      csesRatings: new Map(),
      attemptedProblems: new Set(),
    });

    // Assert
    expect(candidates).toHaveLength(2);
    expect(new Set(candidates.map((c) => c.problemId)).size).toBe(2);
  });
});

describe("review candidates", () => {
  const NOW = Date.parse("2026-11-27T12:00:00.000Z");
  const daysAgo = (days: number) => new Date(NOW - days * DAY_MS).toISOString();

  it("review candidates include only solved problems with a failure before AC or a slow solve", () => {
    // Arrange
    const problems: ReviewProblemFact[] = [
      {
        id: "cf:100A",
        site: "cf",
        code: "100A",
        name: "Easy Clean",
        url: `${CF_SITE_URL}/contest/100/problem/A`,
        difficulty: 1400,
        difficultyScale: "cf-rating",
      },
      {
        id: "cf:100B",
        site: "cf",
        code: "100B",
        name: "Had WA",
        url: `${CF_SITE_URL}/contest/100/problem/B`,
        difficulty: 1400,
        difficultyScale: "cf-rating",
      },
      {
        id: "cf:100C",
        site: "cf",
        code: "100C",
        name: "Slow Solve",
        url: `${CF_SITE_URL}/contest/100/problem/C`,
        difficulty: 2000,
        difficultyScale: "cf-rating",
      },
      {
        id: "cf:100D",
        site: "cf",
        code: "100D",
        name: "Unsolved",
        url: `${CF_SITE_URL}/contest/100/problem/D`,
        difficulty: 2000,
        difficultyScale: "cf-rating",
      },
    ];
    const attempts: ReviewAttemptFact[] = [
      { id: 1, problemId: "cf:100A", verdict: "AC", submittedAt: daysAgo(10), precision: "exact" },
      { id: 2, problemId: "cf:100B", verdict: "WA", submittedAt: daysAgo(11), precision: "exact" },
      { id: 3, problemId: "cf:100B", verdict: "AC", submittedAt: daysAgo(10), precision: "exact" },
      { id: 4, problemId: "cf:100C", verdict: "AC", submittedAt: daysAgo(9), precision: "exact" },
      { id: 5, problemId: "cf:100D", verdict: "WA", submittedAt: daysAgo(9), precision: "exact" },
    ];

    // Act
    const candidates = reviewCandidates({
      problems,
      attempts,
      completedReviewAttemptIds: new Set(),
      csesRatings: new Map(),
      agentEstimates: new Map(),
      slowSolves: new Map([["cf:100C", { minutes: 50, thresholdMinutes: 20 }]]),
      practiceEstimate: 1800,
      nowMs: NOW,
    });

    // Assert: 100C (due 2d ago) before 100B (due 3d ago); 100A (clean) and 100D (unsolved) excluded.
    expect(candidates.map((c) => c.problemId)).toEqual(["cf:100C", "cf:100B"]);
    expect(candidates[0]?.slow).toEqual({ minutes: 50, thresholdMinutes: 20 });
    expect(candidates[0]?.failuresBeforeAc).toBe(0);
    expect(candidates[1]?.failuresBeforeAc).toBe(1);
    expect(candidates[1]?.intervalDays).toBe(7);
  });

  it("review candidates follow 7 21 60 and 180 day intervals after each AC and graduate after 180d", () => {
    // Arrange
    const problem = (code: string): ReviewProblemFact => ({
      id: `cf:${code}`,
      site: "cf",
      code,
      name: `P ${code}`,
      url: `${CF_SITE_URL}/contest/1/problem/${code}`,
      difficulty: 2100,
      difficultyScale: "cf-rating",
    });
    const problems = [problem("1A"), problem("1B"), problem("1C"), problem("1D"), problem("1E")];
    const attempts: ReviewAttemptFact[] = [
      // 1A: solved 6 days ago -> not due yet (< 7d).
      { id: 1, problemId: "cf:1A", verdict: "AC", submittedAt: daysAgo(6), precision: "exact" },
      // 1B: solved 30 days ago, reviewed 20 days ago -> stage 1 (21d), not due yet (20 < 21).
      { id: 2, problemId: "cf:1B", verdict: "AC", submittedAt: daysAgo(30), precision: "exact" },
      { id: 3, problemId: "cf:1B", verdict: "AC", submittedAt: daysAgo(20), precision: "exact" },
      // 1C: solved 35 days ago, reviewed 22 days ago -> stage 1 (21d), DUE!
      { id: 4, problemId: "cf:1C", verdict: "AC", submittedAt: daysAgo(35), precision: "exact" },
      { id: 5, problemId: "cf:1C", verdict: "AC", submittedAt: daysAgo(22), precision: "exact" },
      // 1D: reviewed after 7d and 21d, last AC 65 days ago -> stage 2 (60d), DUE!
      { id: 6, problemId: "cf:1D", verdict: "AC", submittedAt: daysAgo(100), precision: "exact" },
      { id: 7, problemId: "cf:1D", verdict: "AC", submittedAt: daysAgo(90), precision: "exact" },
      { id: 8, problemId: "cf:1D", verdict: "AC", submittedAt: daysAgo(65), precision: "exact" },
      // 1E: completed all 4 intervals (7, 21, 60, 180) -> graduated, never due again.
      { id: 9, problemId: "cf:1E", verdict: "AC", submittedAt: daysAgo(400), precision: "exact" },
      { id: 10, problemId: "cf:1E", verdict: "AC", submittedAt: daysAgo(390), precision: "exact" },
      { id: 11, problemId: "cf:1E", verdict: "AC", submittedAt: daysAgo(365), precision: "exact" },
      { id: 12, problemId: "cf:1E", verdict: "AC", submittedAt: daysAgo(300), precision: "exact" },
      { id: 13, problemId: "cf:1E", verdict: "AC", submittedAt: daysAgo(100), precision: "exact" },
    ];

    for (const [i, p] of problems.entries()) {
      attempts.push({
        id: 101 + i,
        problemId: p.id,
        verdict: "WA",
        submittedAt: daysAgo(401),
        precision: "exact",
      });
    }

    // Act
    const candidates = reviewCandidates({
      problems,
      attempts,
      completedReviewAttemptIds: new Set(),
      csesRatings: new Map(),
      agentEstimates: new Map(),
      slowSolves: new Map(),
      practiceEstimate: 1800,
      nowMs: NOW,
    });

    // Assert
    expect(candidates.map((c) => [c.problemId, c.intervalDays])).toEqual([
      ["cf:1C", 21],
      ["cf:1D", 60],
    ]);
  });

  it("review candidates use agent estimates and exclude unrated problems", () => {
    // Arrange
    const problems: ReviewProblemFact[] = [
      {
        id: "gempro:10",
        site: "gempro",
        code: "10",
        name: "Gempro Task",
        url: null,
        difficulty: null,
        difficultyScale: null,
      },
      {
        id: "local:foo",
        site: "local",
        code: "foo",
        name: "Local Task",
        url: null,
        difficulty: null,
        difficultyScale: null,
      },
      {
        id: "cf:500A",
        site: "cf",
        code: "500A",
        name: "Unrated CF",
        url: null,
        difficulty: null,
        difficultyScale: null,
      },
    ];
    const attempts: ReviewAttemptFact[] = [
      {
        id: 1,
        problemId: "gempro:10",
        verdict: "WA",
        submittedAt: daysAgo(20),
        precision: "exact",
      },
      {
        id: 2,
        problemId: "gempro:10",
        verdict: "AC",
        submittedAt: daysAgo(19),
        precision: "exact",
      },
      {
        id: 3,
        problemId: "local:foo",
        verdict: "WA",
        submittedAt: daysAgo(20),
        precision: "exact",
      },
      {
        id: 4,
        problemId: "local:foo",
        verdict: "AC",
        submittedAt: daysAgo(19),
        precision: "exact",
      },
      { id: 5, problemId: "cf:500A", verdict: "WA", submittedAt: daysAgo(20), precision: "exact" },
      { id: 6, problemId: "cf:500A", verdict: "AC", submittedAt: daysAgo(19), precision: "exact" },
    ];

    // Act
    const candidates = reviewCandidates({
      problems,
      attempts,
      completedReviewAttemptIds: new Set(),
      csesRatings: new Map(),
      agentEstimates: new Map([["gempro:10", 1600]]),
      slowSolves: new Map(),
      practiceEstimate: 1500,
      nowMs: NOW,
    });

    // Assert
    expect(candidates.map((c) => [c.problemId, c.rating])).toEqual([["gempro:10", 1600]]);
  });

  it("review candidates advance on remembered, reset to 7d on forgot, and graduate after 180d remembered", () => {
    // Arrange
    const problem = (code: string): ReviewProblemFact => ({
      id: `cf:${code}`,
      site: "cf",
      code,
      name: `P ${code}`,
      url: `${CF_SITE_URL}/contest/10/problem/${code}`,
      difficulty: 2000,
      difficultyScale: "cf-rating",
    });
    const problems = [
      problem("10A"),
      problem("10B"),
      problem("10C"),
      problem("10D"),
      problem("10E"),
      problem("10F"),
    ];
    const attempts: ReviewAttemptFact[] = [
      { id: 1, problemId: "cf:10A", verdict: "WA", submittedAt: daysAgo(31), precision: "exact" },
      { id: 2, problemId: "cf:10A", verdict: "AC", submittedAt: daysAgo(30), precision: "exact" },
      { id: 3, problemId: "cf:10B", verdict: "WA", submittedAt: daysAgo(36), precision: "exact" },
      { id: 4, problemId: "cf:10B", verdict: "AC", submittedAt: daysAgo(35), precision: "exact" },
      { id: 5, problemId: "cf:10C", verdict: "WA", submittedAt: daysAgo(121), precision: "exact" },
      { id: 6, problemId: "cf:10C", verdict: "AC", submittedAt: daysAgo(120), precision: "exact" },
      { id: 7, problemId: "cf:10D", verdict: "WA", submittedAt: daysAgo(121), precision: "exact" },
      { id: 8, problemId: "cf:10D", verdict: "AC", submittedAt: daysAgo(120), precision: "exact" },
      { id: 9, problemId: "cf:10E", verdict: "WA", submittedAt: daysAgo(401), precision: "exact" },
      { id: 10, problemId: "cf:10E", verdict: "AC", submittedAt: daysAgo(400), precision: "exact" },
      { id: 11, problemId: "cf:10F", verdict: "WA", submittedAt: daysAgo(401), precision: "exact" },
      { id: 12, problemId: "cf:10F", verdict: "AC", submittedAt: daysAgo(400), precision: "exact" },
    ];
    const recalls: ReviewRecallFact[] = [
      // 10A: remembered 20d ago -> stage 1 (21d), not due yet.
      { id: 1, problemId: "cf:10A", result: "remembered", createdAt: daysAgo(20) },
      // 10B: remembered 22d ago -> stage 1 (21d), due 1d ago.
      { id: 2, problemId: "cf:10B", result: "remembered", createdAt: daysAgo(22) },
      // 10C: two remembered then forgot 10d ago -> reset to stage 0 (7d), due 3d ago.
      { id: 3, problemId: "cf:10C", result: "remembered", createdAt: daysAgo(110) },
      { id: 4, problemId: "cf:10C", result: "remembered", createdAt: daysAgo(85) },
      { id: 5, problemId: "cf:10C", result: "forgot", createdAt: daysAgo(10) },
      // 10D: remembered then forgot 5d ago -> reset to stage 0 (7d), not due yet.
      { id: 6, problemId: "cf:10D", result: "remembered", createdAt: daysAgo(110) },
      { id: 7, problemId: "cf:10D", result: "forgot", createdAt: daysAgo(5) },
      // 10E: remembered through all 4 intervals (7, 21, 60, 180) + extra remembered -> graduated.
      { id: 8, problemId: "cf:10E", result: "remembered", createdAt: daysAgo(390) },
      { id: 9, problemId: "cf:10E", result: "remembered", createdAt: daysAgo(365) },
      { id: 10, problemId: "cf:10E", result: "remembered", createdAt: daysAgo(300) },
      { id: 11, problemId: "cf:10E", result: "remembered", createdAt: daysAgo(100) },
      { id: 12, problemId: "cf:10E", result: "remembered", createdAt: daysAgo(50) },
      // 10F: graduated on 4 remembered, then forgot 8d ago -> back at stage 0 (7d), due 1d ago.
      { id: 13, problemId: "cf:10F", result: "remembered", createdAt: daysAgo(390) },
      { id: 14, problemId: "cf:10F", result: "remembered", createdAt: daysAgo(365) },
      { id: 15, problemId: "cf:10F", result: "remembered", createdAt: daysAgo(300) },
      { id: 16, problemId: "cf:10F", result: "remembered", createdAt: daysAgo(100) },
      { id: 17, problemId: "cf:10F", result: "forgot", createdAt: daysAgo(8) },
    ];

    // Act
    const candidates = reviewCandidates({
      problems,
      attempts,
      completedReviewAttemptIds: new Set(),
      recalls,
      csesRatings: new Map(),
      agentEstimates: new Map(),
      slowSolves: new Map(),
      practiceEstimate: 1800,
      nowMs: NOW,
    });

    // Assert: due order (most recent due first, ties by problemId): 10B (1d), 10F (1d), 10C (3d).
    expect(candidates.map((c) => [c.problemId, c.stage, c.intervalDays])).toEqual([
      ["cf:10B", 1, 21],
      ["cf:10F", 0, 7],
      ["cf:10C", 0, 7],
    ]);
    expect(candidates[0]?.lastAcAt).toBe(daysAgo(22));
    expect(candidates[0]?.lastRecall).toEqual({ result: "remembered", at: daysAgo(22) });
    expect(candidates[1]?.lastAcAt).toBe(daysAgo(8));
    expect(candidates[1]?.lastRecall).toEqual({ result: "forgot", at: daysAgo(8) });
    expect(candidates[2]?.lastAcAt).toBe(daysAgo(10));
    expect(candidates[2]?.lastRecall).toEqual({ result: "forgot", at: daysAgo(10) });
  });

  it("review candidates merge ACs and recalls by time with AC before recall on ties, count early recalls, and ignore recalls before first AC", () => {
    // Arrange
    const problem = (code: string): ReviewProblemFact => ({
      id: `cf:${code}`,
      site: "cf",
      code,
      name: `P ${code}`,
      url: `${CF_SITE_URL}/contest/20/problem/${code}`,
      difficulty: 2000,
      difficultyScale: "cf-rating",
    });
    const problems = [
      problem("20A"),
      problem("20B"),
      problem("20C"),
      problem("20D"),
      problem("20E"),
    ];
    const attempts: ReviewAttemptFact[] = [
      // 20A: recall 15d ago is before first AC 10d ago -> ignored, stays stage 0 (7d).
      { id: 1, problemId: "cf:20A", verdict: "WA", submittedAt: daysAgo(20), precision: "exact" },
      { id: 2, problemId: "cf:20A", verdict: "AC", submittedAt: daysAgo(10), precision: "exact" },
      // 20B: early recall 2d after AC still counts -> stage 1 (21d), due 6d ago.
      { id: 3, problemId: "cf:20B", verdict: "WA", submittedAt: daysAgo(30), precision: "exact" },
      { id: 4, problemId: "cf:20B", verdict: "AC", submittedAt: daysAgo(29), precision: "exact" },
      // 20C: tie at 90d ago between due AC and remembered recall -> AC first (stage 1), then recall (stage 2, 60d).
      { id: 5, problemId: "cf:20C", verdict: "WA", submittedAt: daysAgo(100), precision: "exact" },
      { id: 6, problemId: "cf:20C", verdict: "AC", submittedAt: daysAgo(99), precision: "exact" },
      { id: 7, problemId: "cf:20C", verdict: "AC", submittedAt: daysAgo(90), precision: "exact" },
      // 20D: remembered at 110d (stage 1, 21d), then due AC at 80d (stage 2, 60d) -> anchor is 80d, lastRecall stays 110d.
      { id: 8, problemId: "cf:20D", verdict: "WA", submittedAt: daysAgo(120), precision: "exact" },
      { id: 9, problemId: "cf:20D", verdict: "AC", submittedAt: daysAgo(119), precision: "exact" },
      { id: 10, problemId: "cf:20D", verdict: "AC", submittedAt: daysAgo(80), precision: "exact" },
      // 20E: two recalls at same timestamp 10d ago -> id 1 (remembered) before id 2 (forgot) => stage 0 (7d).
      { id: 11, problemId: "cf:20E", verdict: "WA", submittedAt: daysAgo(50), precision: "exact" },
      { id: 12, problemId: "cf:20E", verdict: "AC", submittedAt: daysAgo(49), precision: "exact" },
    ];
    const recalls: ReviewRecallFact[] = [
      { id: 10, problemId: "cf:20A", result: "remembered", createdAt: daysAgo(15) },
      { id: 11, problemId: "cf:20A", result: "remembered", createdAt: "not-a-date" },
      { id: 12, problemId: "cf:20B", result: "remembered", createdAt: daysAgo(27) },
      { id: 13, problemId: "cf:20C", result: "remembered", createdAt: daysAgo(90) },
      { id: 14, problemId: "cf:20D", result: "remembered", createdAt: daysAgo(110) },
      // Out of id order on purpose to verify id tie-break.
      { id: 2, problemId: "cf:20E", result: "forgot", createdAt: daysAgo(10) },
      { id: 1, problemId: "cf:20E", result: "remembered", createdAt: daysAgo(10) },
    ];

    // Act
    const candidates = reviewCandidates({
      problems,
      attempts,
      completedReviewAttemptIds: new Set(),
      recalls,
      csesRatings: new Map(),
      agentEstimates: new Map(),
      slowSolves: new Map(),
      practiceEstimate: 1800,
      nowMs: NOW,
    });
    const byId = new Map(candidates.map((c) => [c.problemId, c]));

    // Assert
    expect(byId.get("cf:20A")).toMatchObject({
      stage: 0,
      intervalDays: 7,
      lastAcAt: daysAgo(10),
      lastRecall: null,
    });
    expect(byId.get("cf:20B")).toMatchObject({
      stage: 1,
      intervalDays: 21,
      lastAcAt: daysAgo(27),
      lastRecall: { result: "remembered", at: daysAgo(27) },
    });
    expect(byId.get("cf:20C")).toMatchObject({
      stage: 2,
      intervalDays: 60,
      lastAcAt: daysAgo(90),
      lastRecall: { result: "remembered", at: daysAgo(90) },
    });
    expect(byId.get("cf:20D")).toMatchObject({
      stage: 2,
      intervalDays: 60,
      lastAcAt: daysAgo(80),
      lastRecall: { result: "remembered", at: daysAgo(110) },
    });
    expect(byId.get("cf:20E")).toMatchObject({
      stage: 0,
      intervalDays: 7,
      lastAcAt: daysAgo(10),
      lastRecall: { result: "forgot", at: daysAgo(10) },
    });
  });

  it("review candidates with empty recalls match candidates without recalls", () => {
    // Arrange
    const base = {
      problems: [
        {
          id: "cf:30A",
          site: "cf",
          code: "30A",
          name: "Task A",
          url: `${CF_SITE_URL}/contest/30/problem/A`,
          difficulty: 1900,
          difficultyScale: "cf-rating",
        },
      ],
      attempts: [
        { id: 1, problemId: "cf:30A", verdict: "WA", submittedAt: daysAgo(12), precision: "exact" },
        { id: 2, problemId: "cf:30A", verdict: "AC", submittedAt: daysAgo(10), precision: "exact" },
      ],
      completedReviewAttemptIds: new Set<number>(),
      csesRatings: new Map<string, number>(),
      agentEstimates: new Map<string, number>(),
      slowSolves: new Map(),
      practiceEstimate: 1800,
      nowMs: NOW,
    };

    // Act
    const omitted = reviewCandidates(base);
    const empty = reviewCandidates({ ...base, recalls: [] });

    // Assert
    expect(empty).toEqual(omitted);
    expect(empty[0]?.lastRecall).toBeNull();
  });
});

describe("new problem candidates", () => {
  it("new problem candidates pick unattempted CF problems near practice estimate + 100 newest first", () => {
    // Arrange
    const cfCatalog = [
      cfEntry("1800D", 1900, ["dp"], 5000),
      cfEntry("2100D", 1900, ["graphs"], 300),
      cfEntry("2150D", 1900, ["greedy"], 400), // attempted
      cfEntry("2200D", 2000, ["math"], 100), // within ±100 but not exact target 1900
      cfEntry("2300D", 2500, ["trees"], 100), // out of range
    ];

    // Act
    const candidates = newProblemCandidates({
      cfCatalog,
      taxonomy: TAXONOMY,
      attemptedProblems: new Set(["cf:2150D"]),
      practiceEstimate: 1800,
    });

    // Assert
    expect(candidates.map((c) => c.problemId)).toEqual(["cf:2100D", "cf:1800D", "cf:2200D"]);
    expect(candidates[0]?.target).toBe(1900);
    expect(candidates[0]?.nodeId).toBe("graphs");

    // Unmapped tags leave nodeId null.
    const unmapped = newProblemCandidates({
      cfCatalog: [cfEntry("2100E", 1900, ["*special"], 300)],
      taxonomy: TAXONOMY,
      attemptedProblems: new Set(),
      practiceEstimate: 1800,
    });
    expect(unmapped[0]?.nodeId).toBeNull();
  });
});
