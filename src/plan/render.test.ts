import { describe, expect, it } from "vitest";
import { CF_SITE_URL } from "../judges/codeforces.ts";
import type { PitfallStat } from "../skills/pitfalls.ts";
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

describe("plan render recurring pitfalls", () => {
  const pitfalls: PitfallStat[] = [
    { nodeId: "pit-overflow", count: 3, score: 2.4, lastAt: "2026-11-02T10:00:00.000Z" },
    { nodeId: "pit-precision", count: 2, score: 1, lastAt: null },
  ];
  const footer = "recurring pitfalls: pit-overflow ×3 (last 2026-11-02) · pit-precision ×2";
  const generation: PlanGeneration = {
    generatorVersion: 1,
    generatedAt: "2026-11-27T12:00:00.000Z",
    practiceEstimate: 1920,
    practiceUncertainty: 45,
    contestEstimate: 1800,
    contestOffset: 120,
    counts: { upsolve: 4, "weak-topic": 2, review: 1, "new-problem": 8 },
    items: [],
  };

  it("renderPendingPlan with recurring pitfalls appends the footer", () => {
    // Act
    const out = renderPendingPlan({
      completed: [],
      pending: [],
      counts: { upsolve: 1, "weak-topic": 1, review: 1, "new-problem": 1 },
      pitfalls,
    });

    // Assert: after the items, before the candidate counts
    const lines = out.trimEnd().split("\n");
    expect(lines).toEqual([
      "no pending plan items (run `lubu plan --new` to generate one)",
      footer,
      "candidates: upsolve 1 · weak-topic 1 · review 1 · new-problem 1",
    ]);
  });

  it("renderGeneratedPlan with recurring pitfalls appends the footer", () => {
    // Act
    const dry = renderGeneratedPlan({ generation, dryRun: true, report: true, pitfalls });
    const saved = renderGeneratedPlan({
      generation,
      savedItems: [],
      dryRun: false,
      report: false,
      pitfalls,
    });

    // Assert
    expect(dry.trimEnd().split("\n").slice(-3)).toEqual([
      footer,
      "candidates: upsolve 4 · weak-topic 2 · review 1 · new-problem 8",
      "dry run: nothing was written",
    ]);
    expect(saved.trimEnd().split("\n").at(-1)).toBe(footer);
  });

  it("renderPendingPlan without pitfalls is unchanged", () => {
    // Act
    const plain = renderPendingPlan({ completed: [], pending: [] });
    const none = renderPendingPlan({ completed: [], pending: [], pitfalls: [] });
    const generated = renderGeneratedPlan({ generation, dryRun: true, report: false });
    const generatedNone = renderGeneratedPlan({
      generation,
      dryRun: true,
      report: false,
      pitfalls: [],
    });

    // Assert
    expect(none).toBe(plain);
    expect(generatedNone).toBe(generated);
    expect(plain).not.toContain("recurring pitfalls");
    expect(generated).not.toContain("recurring pitfalls");
  });

  it("renderPendingPlan shows recall hint only when a review item is pending", () => {
    const upsolveOnly = renderPendingPlan({
      completed: [],
      pending: [
        {
          id: 1,
          kind: "upsolve",
          problemId: "cf:2000A",
          nodeId: null,
          name: "A",
          url: null,
          reason: "upsolve",
          priority: 1,
          dueAt: null,
          status: "pending",
          createdAt: "2026-11-27T10:00:00.000Z",
        },
      ],
    });
    const withReview = renderPendingPlan({
      completed: [],
      pending: [
        {
          id: 7,
          kind: "review",
          problemId: "cf:2000B",
          nodeId: null,
          name: "B",
          url: null,
          reason: "review 7d",
          priority: 1,
          dueAt: null,
          status: "pending",
          createdAt: "2026-11-27T10:00:00.000Z",
        },
      ],
    });

    expect(upsolveOnly).not.toContain("lubu review --recall");
    expect(withReview).toContain("to answer a review item: lubu review --recall <id>");
  });

  it("renderGeneratedPlan shows recall hint only for saved review items", () => {
    const reviewGen: PlanGeneration = {
      ...generation,
      items: [
        {
          candidate: {
            kind: "review",
            problemId: "cf:2000B",
            nodeId: null,
            name: "B",
            url: null,
            rating: 1500,
            practiceEstimate: 1600,
            failuresBeforeAc: 1,
            slow: null,
            stage: 0,
            intervalDays: 7,
            lastAcAt: "2026-11-01T00:00:00.000Z",
            lastRecall: null,
            dueAt: "2026-11-08T00:00:00.000Z",
            seed: null,
          },
          reason: "review 7d",
          priority: 1,
          dueAt: "2026-11-08T00:00:00.000Z",
        },
      ],
    };

    const dry = renderGeneratedPlan({ generation: reviewGen, dryRun: true, report: false });
    const saved = renderGeneratedPlan({
      generation: reviewGen,
      savedItems: [
        {
          id: 9,
          kind: "review",
          problemId: "cf:2000B",
          nodeId: null,
          name: "B",
          url: null,
          reason: "review 7d",
          priority: 1,
          dueAt: "2026-11-08T00:00:00.000Z",
          status: "pending",
          createdAt: "2026-11-27T12:00:00.000Z",
        },
      ],
      dryRun: false,
      report: false,
    });
    const savedNoReview = renderGeneratedPlan({
      generation,
      savedItems: [
        {
          id: 10,
          kind: "new-problem",
          problemId: "cf:2000C",
          nodeId: null,
          name: "C",
          url: null,
          reason: "new",
          priority: 1,
          dueAt: null,
          status: "pending",
          createdAt: "2026-11-27T12:00:00.000Z",
        },
      ],
      dryRun: false,
      report: false,
    });

    expect(dry).not.toContain("lubu review --recall");
    expect(saved).toContain("to answer a review item: lubu review --recall <id>");
    expect(savedNoReview).not.toContain("lubu review --recall");
  });
});

describe("plan render notes", () => {
  const notes = new Map([["dijkstra", ["Notas/Técnicas/Dijkstra.md"]]]);
  const view = (id: number, kind: PlanItemView["kind"], nodeId: string | null): PlanItemView => ({
    id,
    kind,
    problemId: `cf:${2000 + id}A`,
    nodeId,
    name: null,
    url: null,
    reason: `reason ${id}`,
    priority: 1,
    dueAt: null,
    status: "pending",
    createdAt: "2026-11-27T12:00:00.000Z",
  });
  const seed = {
    id: "cf:2100D",
    site: "cf",
    code: "2100D",
    contestId: "cf:2100",
    idx: "D",
    name: null,
    url: `${CF_SITE_URL}/contest/2100/problem/D`,
    rating: 1800,
    source: "codeforces",
  } as const;
  const generation: PlanGeneration = {
    generatorVersion: 2,
    generatedAt: "2026-11-27T12:00:00.000Z",
    practiceEstimate: 1920,
    practiceUncertainty: 45,
    contestEstimate: 1800,
    contestOffset: 120,
    counts: { upsolve: 0, "weak-topic": 1, review: 0, "new-problem": 1 },
    items: [
      {
        candidate: {
          kind: "weak-topic",
          problemId: "cf:2100D",
          nodeId: "dijkstra",
          name: null,
          url: seed.url,
          source: "codeforces",
          rating: 1800,
          target: 1800,
          nodeValue: 1600,
          nodeUncertainty: 100,
          evidence: 12,
          parentId: "shortest-paths",
          parentValue: 1800,
          sigmaBelow: 2,
          seed,
        },
        reason: "weak topic dijkstra",
        priority: 2,
        dueAt: null,
      },
      {
        candidate: {
          kind: "new-problem",
          problemId: "cf:2100D",
          nodeId: "dijkstra",
          mappedNodes: ["dijkstra"],
          name: null,
          url: seed.url,
          rating: 1800,
          target: 1800,
          practiceEstimate: 1920,
          seed,
        },
        reason: "new problem",
        priority: 1,
        dueAt: null,
      },
    ],
  };

  it("render pending plan given notes adds the note line only to weak-topic items", () => {
    // Arrange
    const pending = [view(1, "weak-topic", "dijkstra"), view(2, "new-problem", "dijkstra")];

    // Act
    const out = renderPendingPlan({ completed: [], pending, notes });
    const plain = renderPendingPlan({ completed: [], pending });

    // Assert
    expect(out.trimEnd().split("\n")).toEqual([
      "pending plan (2 items)",
      "#1 [weak-topic] cf:2001A",
      "  reason 1",
      "  nota: Notas/Técnicas/Dijkstra.md",
      "#2 [new-problem] cf:2002A",
      "  reason 2",
    ]);
    expect(plain).not.toContain("nota");
  });

  it("render generated plan given notes adds the note line only to weak-topic items", () => {
    // Act
    const dry = renderGeneratedPlan({ generation, dryRun: true, report: false, notes });
    const saved = renderGeneratedPlan({
      generation,
      savedItems: [view(5, "weak-topic", "dijkstra"), view(6, "weak-topic", "graphs")],
      dryRun: false,
      report: false,
      notes,
    });
    const plain = renderGeneratedPlan({ generation, dryRun: true, report: false });

    // Assert
    expect(dry.trimEnd().split("\n")).toEqual([
      "study plan v2 · 2026-11-27 · practice 1920 ± 45 · contest 1800 (Δ 120)",
      "#1 [weak-topic] cf:2100D",
      `  ${CF_SITE_URL}/contest/2100/problem/D`,
      "  weak topic dijkstra",
      "  nota: Notas/Técnicas/Dijkstra.md",
      "#2 [new-problem] cf:2100D",
      `  ${CF_SITE_URL}/contest/2100/problem/D`,
      "  new problem",
      "dry run: nothing was written",
    ]);
    expect(saved).toContain("  reason 5\n  nota: Notas/Técnicas/Dijkstra.md\n#6");
    expect(saved.match(/nota:/g)).toHaveLength(1);
    expect(plain).not.toContain("nota");
  });
});
