import { describe, expect, it } from "vitest";
import { loadTaxonomy } from "../taxonomy/load.ts";
import {
  effectiveLabels,
  missedLabels,
  nodeCredit,
  type EffectiveLabel,
  type LabelFact,
} from "./credit.ts";

const TAXONOMY = loadTaxonomy();

function label(nodeId: string, role: "primary" | "secondary", confidence: number): EffectiveLabel {
  return { nodeId, role, confidence };
}

function fact(fields: Partial<LabelFact> & { nodeId: string }): LabelFact {
  return {
    problemId: "cf:1A",
    role: "primary",
    confidence: 1,
    source: "agent",
    agentRunId: 1,
    ...fields,
  };
}

const entries = (map: ReadonlyMap<string, number>) =>
  Object.fromEntries([...map].map(([k, v]) => [k, Number(v.toFixed(6))]));

describe("node credit", () => {
  it("credit of a technique primary climbs at half weight and never goes down", () => {
    // Act
    const credit = nodeCredit([label("dijkstra", "primary", 0.8)], TAXONOMY);

    // Assert
    expect(entries(credit.success)).toEqual({ dijkstra: 0.8, "shortest-paths": 0.4, graphs: 0.2 });
    expect(entries(credit.failure)).toEqual({ dijkstra: 1, "shortest-paths": 0.5, graphs: 0.25 });
    expect(credit.success.has("dijkstra-state-graph")).toBe(false);
  });

  it("credit of a topic counts 0.6 and of an area 0.3", () => {
    // Act
    const topic = nodeCredit([label("implementation", "primary", 1)], TAXONOMY);
    const area = nodeCredit([label("math", "primary", 1)], TAXONOMY);

    // Assert
    expect(entries(topic.success)).toEqual({ implementation: 0.6, basics: 0.3 });
    expect(entries(area.success)).toEqual({ math: 0.3 });
    expect(entries(area.failure)).toEqual({ math: 0.3 });
  });

  it("credit of a secondary is 0.3 of its weight on success and nothing on failure", () => {
    // Act
    const credit = nodeCredit([label("graph-traversal", "secondary", 0.5)], TAXONOMY);

    // Assert
    expect(entries(credit.success)).toEqual({ "graph-traversal": 0.09, graphs: 0.045 });
    expect(credit.failure.size).toBe(0);
  });

  it("credit takes the largest success and sums the failure shares at a shared ancestor", () => {
    // Act
    const credit = nodeCredit(
      [label("dijkstra", "primary", 0.9), label("bfs", "primary", 0.6)],
      TAXONOMY,
    );

    // Assert
    expect(entries(credit.success)).toMatchObject({ dijkstra: 0.9, bfs: 0.6, graphs: 0.225 });
    expect(entries(credit.failure)).toEqual({
      dijkstra: 0.6,
      "shortest-paths": 0.3,
      bfs: 0.4,
      "graph-traversal": 0.2,
      graphs: 0.25,
    });
  });

  it("credit splits failure inside each dimension and ideas weigh 1", () => {
    // Act
    const credit = nodeCredit(
      [label("dijkstra", "primary", 1), label("idea-parity", "primary", 0.7)],
      TAXONOMY,
    );

    // Assert
    expect(credit.success.get("idea-parity")).toBeCloseTo(0.7);
    expect(credit.failure.get("idea-parity")).toBeCloseTo(1);
    expect(credit.failure.get("dijkstra")).toBeCloseTo(1);
  });

  it("credit ignores pitfalls and unknown nodes", () => {
    // Act
    const credit = nodeCredit(
      [label("pit-overflow", "primary", 1), label("no-such-node", "primary", 1)],
      TAXONOMY,
    );

    // Assert
    expect(credit.success.size).toBe(0);
    expect(credit.failure.size).toBe(0);
  });
});

describe("missed labels", () => {
  it("missed labels map codeforces tags to primaries", () => {
    // Act
    const labels = missedLabels(
      ["shortest paths", "implementation", "no such tag", "graphs"],
      TAXONOMY,
    );

    // Assert
    expect(labels).toEqual([
      label("graphs", "primary", 1),
      label("implementation", "primary", 1),
      label("shortest-paths", "primary", 1),
    ]);
  });
});

describe("effective labels", () => {
  it("effective labels let manual primaries demote agent primaries of the same dimension", () => {
    // Arrange
    const labels = [
      fact({ nodeId: "bfs", source: "manual", agentRunId: null }),
      fact({ nodeId: "dijkstra", confidence: 0.9 }),
      fact({ nodeId: "idea-parity", confidence: 0.7 }),
    ];

    // Act
    const effective = effectiveLabels(labels, TAXONOMY).get("cf:1A");

    // Assert
    expect(effective).toEqual([
      label("bfs", "primary", 1),
      label("dijkstra", "secondary", 0.9),
      label("idea-parity", "primary", 0.7),
    ]);
  });

  it("effective labels keep the higher source for a node and judge tags as secondaries", () => {
    // Arrange
    const labels = [
      fact({ nodeId: "graphs", source: "judge-tag", role: "secondary", agentRunId: null }),
      fact({ nodeId: "math", source: "judge-tag", role: "secondary", agentRunId: null }),
      fact({ nodeId: "graphs", role: "secondary", confidence: 0.4 }),
      fact({
        problemId: "cf:2B",
        nodeId: "dp",
        source: "judge-tag",
        role: "secondary",
        agentRunId: null,
      }),
    ];

    // Act
    const effective = effectiveLabels(labels, TAXONOMY);

    // Assert
    expect(effective.get("cf:1A")).toEqual([
      label("graphs", "secondary", 0.4),
      label("math", "secondary", 1),
    ]);
    expect(effective.get("cf:2B")).toEqual([label("dp", "secondary", 1)]);
  });

  it("effective labels use only the latest agent run of a problem", () => {
    // Arrange
    const labels = [
      fact({ nodeId: "bfs", agentRunId: 3 }),
      fact({ nodeId: "dijkstra", agentRunId: 7 }),
    ];

    // Act and Assert
    expect(effectiveLabels(labels, TAXONOMY).get("cf:1A")).toEqual([
      label("dijkstra", "primary", 1),
    ]);
  });
});
