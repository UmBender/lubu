import { describe, expect, it } from "vitest";
import { CF_SITE_URL } from "../judges/codeforces.ts";
import { CSES_SITE_URL } from "../judges/cses.ts";
import { formatReason } from "./reason.ts";
import type {
  NewProblemCandidate,
  ReviewCandidate,
  UpsolveCandidate,
  WeakTopicCandidate,
} from "./types.ts";

describe("formatReason", () => {
  it("reason for upsolve names contest mode date rating and contest estimate delta", () => {
    // Arrange
    const candidate: UpsolveCandidate = {
      kind: "upsolve",
      problemId: "cf:2000C",
      nodeId: null,
      name: "Problem C",
      url: `${CF_SITE_URL}/contest/2000/problem/C`,
      contestId: "cf:2000",
      contestName: "Codeforces Round 966",
      idx: "C",
      mode: "live",
      participatedAt: "2026-11-20T14:35:00.000Z",
      rating: 1900,
      contestEstimate: 1750,
      seed: {
        id: "cf:2000C",
        site: "cf",
        code: "2000C",
        contestId: "cf:2000",
        idx: "C",
        name: "Problem C",
        url: `${CF_SITE_URL}/contest/2000/problem/C`,
        rating: 1900,
        source: "codeforces",
      },
    };

    // Act
    const reason = formatReason(candidate);

    // Assert
    expect(reason).toContain("Codeforces Round 966");
    expect(reason).toContain("live");
    expect(reason).toContain("2026-11-20");
    expect(reason).toContain("1900");
    expect(reason).toContain("+150");
  });

  it("reason for weak topic names node estimate uncertainty sigma below parent and target", () => {
    // Arrange
    const cfWeak: WeakTopicCandidate = {
      kind: "weak-topic",
      problemId: "cf:2100D",
      nodeId: "dsu",
      name: "Union Find",
      url: `${CF_SITE_URL}/contest/2100/problem/D`,
      source: "codeforces",
      rating: 2000,
      target: 1950,
      nodeValue: 1850,
      nodeUncertainty: 120,
      evidence: 14,
      parentId: "data-structures",
      parentValue: 2042,
      sigmaBelow: 1.6,
      seed: {
        id: "cf:2100D",
        site: "cf",
        code: "2100D",
        contestId: "cf:2100",
        idx: "D",
        name: "Union Find",
        url: `${CF_SITE_URL}/contest/2100/problem/D`,
        rating: 2000,
        source: "codeforces",
      },
    };
    const csesWeak: WeakTopicCandidate = {
      ...cfWeak,
      problemId: "cses:1639",
      nodeId: "dp",
      parentId: null,
      parentValue: 2000,
      source: "cses",
      url: `${CSES_SITE_URL}/problemset/task/1639`,
      seed: {
        id: "cses:1639",
        site: "cses",
        code: "1639",
        contestId: null,
        idx: null,
        name: "Edit Distance",
        url: `${CSES_SITE_URL}/problemset/task/1639`,
        rating: null,
        source: "cses",
      },
    };

    // Act
    const r1 = formatReason(cfWeak);
    const r2 = formatReason(csesWeak);

    // Assert
    expect(r1).toContain("dsu");
    expect(r1).toContain("1850");
    expect(r1).toContain("120");
    expect(r1).toContain("1.6");
    expect(r1).toContain("data-structures");
    expect(r1).toContain("2000");
    expect(r2).toContain("global");
    expect(r2).toContain("CSES");
  });

  it("reason for review names interval solve date qualification cause and practice estimate", () => {
    // Arrange
    const both: ReviewCandidate = {
      kind: "review",
      problemId: "cf:1500E",
      nodeId: null,
      name: "Hard Task",
      url: `${CF_SITE_URL}/contest/1500/problem/E`,
      rating: 2100,
      practiceEstimate: 1900,
      failuresBeforeAc: 2,
      slow: { minutes: 52, thresholdMinutes: 31 },
      stage: 1,
      intervalDays: 21,
      lastAcAt: "2026-10-30T10:00:00.000Z",
      dueAt: "2026-11-20T10:00:00.000Z",
      seed: null,
    };
    const onlyFail: ReviewCandidate = {
      ...both,
      rating: 1700,
      failuresBeforeAc: 1,
      slow: null,
      stage: 0,
      intervalDays: 7,
    };
    const onlySlow: ReviewCandidate = {
      ...both,
      failuresBeforeAc: 0,
    };

    // Act and Assert
    expect(formatReason(both)).toContain("21d");
    expect(formatReason(both)).toContain("2026-10-30");
    expect(formatReason(both)).toContain("2 failures");
    expect(formatReason(both)).toContain("1900");
    expect(formatReason(onlyFail)).toContain("1 failure before AC");
    expect(formatReason(onlySlow)).toContain("slow solve (52 min, own p75 31 min)");
  });

  it("reason for review cites last recall when present and stays unchanged when absent", () => {
    // Arrange
    const base: ReviewCandidate = {
      kind: "review",
      problemId: "cf:1500E",
      nodeId: null,
      name: "Hard Task",
      url: `${CF_SITE_URL}/contest/1500/problem/E`,
      rating: 1700,
      practiceEstimate: 1900,
      failuresBeforeAc: 1,
      slow: null,
      stage: 1,
      intervalDays: 21,
      lastAcAt: "2026-10-30T10:00:00.000Z",
      dueAt: "2026-11-20T10:00:00.000Z",
      seed: null,
    };
    const withoutRecall = formatReason(base);
    const nullRecall = formatReason({ ...base, lastRecall: null });
    const remembered = formatReason({
      ...base,
      lastRecall: { result: "remembered", at: "2026-10-30T10:00:00.000Z" },
    });
    const forgot = formatReason({
      ...base,
      stage: 0,
      intervalDays: 7,
      lastAcAt: "2026-11-12T08:00:00.000Z",
      lastRecall: { result: "forgot", at: "2026-11-12T08:00:00.000Z" },
    });

    // Assert
    expect(nullRecall).toBe(withoutRecall);
    expect(withoutRecall).not.toContain("last recall");
    expect(remembered).toContain("last recall: remembered on 2026-10-30");
    expect(forgot).toContain("last recall: forgot on 2026-11-12");
  });

  it("reason for new problem names rating practice estimate and topic when present", () => {
    // Arrange
    const withNode: NewProblemCandidate = {
      kind: "new-problem",
      problemId: "cf:2150D",
      nodeId: "graphs",
      mappedNodes: ["graphs"],
      name: "Graph Tour",
      url: `${CF_SITE_URL}/contest/2150/problem/D`,
      rating: 2000,
      target: 2000,
      practiceEstimate: 1900,
      seed: {
        id: "cf:2150D",
        site: "cf",
        code: "2150D",
        contestId: "cf:2150",
        idx: "D",
        name: "Graph Tour",
        url: `${CF_SITE_URL}/contest/2150/problem/D`,
        rating: 2000,
        source: "codeforces",
      },
    };
    const withoutNode: NewProblemCandidate = { ...withNode, nodeId: null, mappedNodes: [] };

    // Act and Assert
    expect(formatReason(withNode)).toContain("2000");
    expect(formatReason(withNode)).toContain("1900");
    expect(formatReason(withNode)).toContain("graphs");
    expect(formatReason(withoutNode)).not.toContain("topic");
  });
});
