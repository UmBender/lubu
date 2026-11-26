import { describe, expect, it } from "vitest";
import type { RawTaxonomy } from "./schema.ts";
import { buildTaxonomy, mapTag, renderTree } from "./taxonomy.ts";

const raw: RawTaxonomy = {
  version: 3,
  subjects: [
    {
      id: "graphs",
      name: "Grafos",
      description: "Vértices e arestas.",
      children: [
        {
          id: "shortest-paths",
          name: "Caminhos mínimos",
          description: "Menor distância.",
          children: [{ id: "dijkstra", name: "Dijkstra", description: "Com heap." }],
        },
        { id: "mst", name: "Árvore geradora mínima", description: "Kruskal e Prim." },
      ],
    },
  ],
  ideas: [{ id: "idea-reverse", name: "Pensar ao contrário", description: "Do fim ao começo." }],
  pitfalls: [],
  mappings: {
    codeforces: { "shortest paths": ["shortest-paths", "dijkstra"], "*special": [] },
    cses: { "Graph Algorithms": ["graphs"] },
    atcoder: {},
  },
};

function taxonomy() {
  const result = buildTaxonomy(raw);
  if (!result.ok) throw new Error(result.errors.join("\n"));
  return result.taxonomy;
}

describe("taxonomy", () => {
  it("build given an invalid taxonomy returns the errors", () => {
    // Arrange
    const bad: RawTaxonomy = { ...raw, mappings: { ...raw.mappings, cses: { X: ["nope"] } } };

    // Act
    const result = buildTaxonomy(bad);

    // Assert
    expect(result).toEqual({
      ok: false,
      errors: ['mapping cses "X" points to "nope", which does not exist'],
    });
  });

  it("external tag maps to taxonomy nodes", () => {
    // Arrange
    const t = taxonomy();

    // Act and Assert: lookups ignore case and surrounding spaces
    expect(mapTag(t, "codeforces", "shortest paths")).toEqual(["shortest-paths", "dijkstra"]);
    expect(mapTag(t, "codeforces", " Shortest Paths")).toEqual(["shortest-paths", "dijkstra"]);
    expect(mapTag(t, "cses", "graph algorithms")).toEqual(["graphs"]);
    expect(mapTag(t, "codeforces", "*special")).toEqual([]);
    expect(mapTag(t, "codeforces", "brand new tag")).toBeUndefined();
  });

  it("render tree indents children under their parent", () => {
    // Act
    const subjects = renderTree(taxonomy(), "subject");
    const ideas = renderTree(taxonomy(), "idea");

    // Assert
    expect(subjects).toBe(
      [
        "graphs  Grafos",
        "  shortest-paths  Caminhos mínimos",
        "    dijkstra  Dijkstra",
        "  mst  Árvore geradora mínima",
        "",
      ].join("\n"),
    );
    expect(ideas).toBe("idea-reverse  Pensar ao contrário\n");
  });

  it("render tree marks deprecated nodes with their replacement", () => {
    // Arrange
    const result = buildTaxonomy({
      ...raw,
      ideas: [
        ...raw.ideas,
        {
          id: "idea-old",
          name: "Velha",
          description: "X.",
          deprecated: true,
          replaced_by: "idea-reverse",
        },
      ],
    });
    if (!result.ok) throw new Error(result.errors.join("\n"));

    // Act
    const ideas = renderTree(result.taxonomy, "idea");

    // Assert
    expect(ideas).toContain("idea-old  Velha (obsoleto, use idea-reverse)");
  });

  it("taxonomy keeps the file version and the nodes in file order", () => {
    // Act
    const t = taxonomy();

    // Assert
    expect(t.version).toBe(3);
    expect([...t.nodes.keys()]).toEqual([
      "graphs",
      "shortest-paths",
      "dijkstra",
      "mst",
      "idea-reverse",
    ]);
  });
});
