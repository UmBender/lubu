import { describe, expect, it } from "vitest";
import { CF_SITE_URL } from "../judges/codeforces.ts";
import { renderGeneratedPlan, renderPendingPlan, renderSkippedItem } from "./render.ts";
import type { PlanGeneration } from "./plan.ts";
import type { PlanItemView } from "./types.ts";

describe("plan render", () => {
  it("renderPendingPlan prints completed notices pending items and optional counts", () => {
    // Arrange
    const pending: PlanItemView[] = [
      {
        id: 7,
        kind: "upsolve",
        problemId: "cf:2000C",
        nodeId: null,
        name: "Round C",
        url: `${CF_SITE_URL}/contest/2000/problem/C`,
        reason: "upsolve of Round 2000",
        priority: 10,
        dueAt: null,
        status: "pending",
        createdAt: "2026-11-27T10:00:00.000Z",
      },
    ];

    // Act
    const withItems = renderPendingPlan({
      completed: [
        {
          id: 3,
          kind: "review",
          problemId: "cf:1500B",
          attemptId: 42,
          completedAt: "2026-11-26T12:00:00.000Z",
        },
      ],
      pending,
      counts: { upsolve: 10, "weak-topic": 3, review: 5, "new-problem": 20 },
    });
    const empty = renderPendingPlan({ completed: [], pending: [] });

    // Assert
    expect(withItems).toContain("completed #3 cf:1500B");
    expect(withItems).toContain("#7 [upsolve] cf:2000C");
    expect(withItems).toContain("upsolve of Round 2000");
    expect(withItems).toContain(
      "candidates: upsolve 10 · weak-topic 3 · review 5 · new-problem 20",
    );
    expect(empty).toContain("no pending plan items");
  });

  it("renderGeneratedPlan prints header items report and dry-run footer", () => {
    // Arrange
    const generation: PlanGeneration = {
      generatorVersion: 1,
      generatedAt: "2026-11-27T12:00:00.000Z",
      practiceEstimate: 1920,
      practiceUncertainty: 45,
      contestEstimate: 1800,
      contestOffset: 120,
      counts: { upsolve: 4, "weak-topic": 2, review: 1, "new-problem": 8 },
      items: [
        {
          candidate: {
            kind: "new-problem",
            problemId: "cf:2100D",
            nodeId: "graphs",
            mappedNodes: ["graphs"],
            name: "Graph Task",
            url: `${CF_SITE_URL}/contest/2100/problem/D`,
            rating: 2000,
            target: 2000,
            practiceEstimate: 1920,
            seed: {
              id: "cf:2100D",
              site: "cf",
              code: "2100D",
              contestId: "cf:2100",
              idx: "D",
              name: "Graph Task",
              url: `${CF_SITE_URL}/contest/2100/problem/D`,
              rating: 2000,
              source: "codeforces",
            },
          },
          reason: "new problem at rating 2000",
          priority: 1,
          dueAt: null,
        },
      ],
    };

    // Act
    const dry = renderGeneratedPlan({ generation, dryRun: true, report: true });
    const saved = renderGeneratedPlan({
      generation,
      savedItems: [
        {
          id: 11,
          kind: "new-problem",
          problemId: "cf:2100D",
          nodeId: "graphs",
          name: "Graph Task",
          url: `${CF_SITE_URL}/contest/2100/problem/D`,
          reason: "new problem at rating 2000",
          priority: 1,
          dueAt: null,
          status: "pending",
          createdAt: "2026-11-27T12:00:00.000Z",
        },
      ],
      expired: 3,
      dryRun: false,
      report: false,
    });
    const skipped = renderSkippedItem({
      id: 11,
      kind: "new-problem",
      problemId: "cf:2100D",
      nodeId: "graphs",
      name: "Graph Task",
      url: null,
      reason: "new problem",
      priority: 1,
      dueAt: null,
      status: "skipped",
      createdAt: "2026-11-27T12:00:00.000Z",
    });

    // Assert
    expect(dry).toContain("study plan v1 · 2026-11-27 · practice 1920 ± 45 · contest 1800 (Δ 120)");
    expect(dry).toContain("candidates: upsolve 4 · weak-topic 2 · review 1 · new-problem 8");
    expect(dry).toContain("dry run: nothing was written");
    expect(saved).toContain("#11 [new-problem] cf:2100D");
    expect(saved).toContain("expired 3 previous pending items");
    expect(skipped).toContain("skipped #11");

    const emptyDry = renderGeneratedPlan({
      generation: { ...generation, items: [] },
      completed: [
        {
          id: 2,
          kind: "upsolve",
          problemId: "cf:1000A",
          attemptId: 9,
          completedAt: "2026-11-26T00:00:00.000Z",
        },
      ],
      dryRun: true,
      report: false,
    });
    const emptySaved = renderGeneratedPlan({
      generation: { ...generation, items: [] },
      savedItems: [],
      expired: 1,
      dryRun: false,
      report: false,
    });
    expect(emptyDry).toContain("completed #2 cf:1000A");
    expect(emptyDry).toContain("no candidates available");
    expect(emptySaved).toContain("expired 1 previous pending item");
    expect(emptySaved).toContain("no candidates available");
  });
});
