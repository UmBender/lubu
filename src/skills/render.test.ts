import { describe, expect, it } from "vitest";
import { loadTaxonomy } from "../taxonomy/load.ts";
import type { NodeSkill, SkillReport } from "./model.ts";
import { renderSkills } from "./render.ts";

const TAXONOMY = loadTaxonomy();

function nodeSkill(
  nodeId: string,
  value: number,
  evidence: number,
  extra: Partial<NodeSkill> = {},
): NodeSkill {
  return {
    nodeId,
    value,
    uncertainty: 123.4,
    evidence,
    lastEvidenceAt: "2026-11-01T00:00:00.000Z",
    suggestions: [
      { target: 1400, problem: null },
      {
        target: 1600,
        problem: { id: "cf:100A", name: "P", rating: 1600, url: "https://example.org/100A" },
      },
      { target: 1800, problem: null },
    ],
    ...extra,
  };
}

const REPORT: SkillReport = {
  modelVersion: 1,
  computedAt: "2026-11-26T12:00:00.000Z",
  global: { value: 1612.6, uncertainty: 40.2, evidence: 6 },
  nodes: [
    nodeSkill("graphs", 1700.2, 2),
    nodeSkill("shortest-paths", 1750.6, 2),
    nodeSkill("dijkstra", 1801, 1),
    nodeSkill("idea-parity", 1500, 1),
  ],
  sites: [
    { site: "cf", rated: 4, unrated: 0 },
    { site: "gempro", rated: 0, unrated: 2 },
  ],
  csesFit: { a: 4012.3, b: -251.27, residualSd: 210.6, n: 34 },
  csesSections: [
    { category: "Introductory Problems", tasks: 2, median: 1050.4, shift: 0 },
    { category: "Sorting and Searching", tasks: 2, median: 1480, shift: -86.6 },
  ],
  missed: 3,
  saved: 4,
};

describe("render skills", () => {
  it("render prints the header, the global estimate and the subject tree with checks", () => {
    // Act
    const text = renderSkills(REPORT, TAXONOMY, {
      dimension: "subject",
      minEvidence: 1,
      report: false,
    });

    // Assert
    expect(text).toBe(
      [
        "skill model v1 · 2026-11-26 · 4 problems with difficulty, 2 without",
        "  cf 4/4 · gempro 0/2",
        "  3 untried problems of my contests count as misses",
        "global  1613 ± 40  (6)",
        "",
        "graphs  1700 ± 123  (2)",
        "  check: 1400 — · 1600 cf:100A https://example.org/100A · 1800 —",
        "  shortest-paths  1751 ± 123  (2)",
        "    check: 1400 — · 1600 cf:100A https://example.org/100A · 1800 —",
        "    dijkstra  1801 ± 123  (1)",
        "      check: 1400 — · 1600 cf:100A https://example.org/100A · 1800 —",
        "",
      ].join("\n"),
    );
  });

  it("render of the idea dimension prints only ideas, flat", () => {
    // Act
    const text = renderSkills(REPORT, TAXONOMY, {
      dimension: "idea",
      minEvidence: 1,
      report: false,
    });

    // Assert
    expect(text).toContain("\nidea-parity  1500 ± 123  (1)\n");
    expect(text).not.toContain("graphs");
  });

  it("render with a minimum evidence hides nodes with fewer problems", () => {
    // Act
    const text = renderSkills(REPORT, TAXONOMY, {
      dimension: "subject",
      minEvidence: 2,
      report: false,
    });

    // Assert
    expect(text).toContain("shortest-paths");
    expect(text).not.toContain("dijkstra");
  });

  it("render with report adds the cses fit and the sections", () => {
    // Act
    const text = renderSkills(REPORT, TAXONOMY, {
      dimension: "subject",
      minEvidence: 1,
      report: true,
    });

    // Assert
    expect(text).toContain("\ncses fit: a=4012 b=-251.3 residual sd=211 n=34\n");
    expect(text).toContain("  Introductory Problems  median 1050  shift 0  (2 tasks)\n");
    expect(text).toContain("  Sorting and Searching  median 1480  shift -87  (2 tasks)\n");
  });

  it("render without estimates or a cses fit says so", () => {
    // Arrange
    const empty: SkillReport = {
      ...REPORT,
      nodes: [],
      sites: [],
      csesFit: null,
      csesSections: [],
      missed: 0,
    };

    // Act
    const text = renderSkills(empty, TAXONOMY, {
      dimension: "subject",
      minEvidence: 1,
      report: true,
    });

    // Assert
    expect(text).toContain("no estimates yet: run lubu classify and lubu sync judges first\n");
    expect(text).toContain("cses fit: not enough rated codeforces catalog problems\n");
    expect(text).not.toContain("untried problems");
  });

  it("render given notes adds a note line after the node lines", () => {
    // Arrange
    const notes = new Map([
      ["graphs", ["Notas/Grafos.md"]],
      ["dijkstra", ["Notas/Técnicas/Dijkstra.md", "Notas/Técnicas/Heap.md"]],
      ["mst", ["Notas/MST.md"]],
    ]);

    // Act
    const text = renderSkills(REPORT, TAXONOMY, {
      dimension: "subject",
      minEvidence: 1,
      report: false,
      notes,
    });

    // Assert
    expect(text).toContain(
      [
        "graphs  1700 ± 123  (2)",
        "  check: 1400 — · 1600 cf:100A https://example.org/100A · 1800 —",
        "  nota: Notas/Grafos.md",
        "  shortest-paths  1751 ± 123  (2)",
        "    check: 1400 — · 1600 cf:100A https://example.org/100A · 1800 —",
        "    dijkstra  1801 ± 123  (1)",
        "      check: 1400 — · 1600 cf:100A https://example.org/100A · 1800 —",
        "      notas: Notas/Técnicas/Dijkstra.md · Notas/Técnicas/Heap.md",
        "",
      ].join("\n"),
    );
    expect(text).not.toContain("MST");
  });

  it("render without notes keeps the output unchanged", () => {
    // Arrange
    const options = { dimension: "subject", minEvidence: 1, report: true } as const;

    // Act
    const without = renderSkills(REPORT, TAXONOMY, options);
    const empty = renderSkills(REPORT, TAXONOMY, { ...options, notes: new Map() });

    // Assert
    expect(empty).toBe(without);
    expect(without).not.toContain("nota");
  });
});
