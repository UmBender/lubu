import { describe, expect, it } from "vitest";
import type { RawTaxonomy } from "./schema.ts";
import { flatten, validateTaxonomy } from "./validate.ts";

/** A small valid taxonomy; tests break one thing at a time. */
function sample(): RawTaxonomy {
  return {
    version: 1,
    subjects: [
      {
        id: "graphs",
        name: "Grafos",
        description: "Vértices e arestas.",
        children: [
          {
            id: "shortest-paths",
            name: "Caminhos mínimos",
            description: "Menor distância entre vértices.",
            children: [
              {
                id: "dijkstra",
                name: "Dijkstra",
                description: "Pesos não negativos, com heap.",
                children: [
                  { id: "bfs-01", name: "0-1 BFS", description: "Pesos 0 e 1, com deque." },
                ],
              },
            ],
          },
        ],
      },
    ],
    ideas: [
      { id: "idea-exchange-argument", name: "Argumento de troca", description: "Trocar dois." },
    ],
    pitfalls: [{ id: "pit-overflow", name: "Overflow", description: "int estoura." }],
    mappings: {
      codeforces: { "shortest paths": ["shortest-paths"], "*special": [] },
      cses: {},
      atcoder: {},
    },
  };
}

describe("taxonomy validator", () => {
  it("validator given a well-formed taxonomy reports nothing", () => {
    expect(validateTaxonomy(sample())).toEqual([]);
  });

  it("flattened nodes record the parent and the level", () => {
    // Act
    const nodes = flatten(sample());

    // Assert
    expect(nodes.map((n) => [n.id, n.dimension, n.level, n.parent])).toEqual([
      ["graphs", "subject", "area", null],
      ["shortest-paths", "subject", "topic", "graphs"],
      ["dijkstra", "subject", "technique", "shortest-paths"],
      ["bfs-01", "subject", "variation", "dijkstra"],
      ["idea-exchange-argument", "idea", null, null],
      ["pit-overflow", "pitfall", null, null],
    ]);
  });

  it("validator given a duplicate id reports it", () => {
    // Arrange: the same id in two dimensions
    const raw = sample();
    raw.pitfalls.push({ id: "dijkstra", name: "X", description: "X." });

    // Act
    const errors = validateTaxonomy(raw);

    // Assert
    expect(errors).toContain('duplicate id "dijkstra"');
  });

  it("validator given a malformed or misprefixed id reports it", () => {
    // Arrange
    const raw = sample();
    raw.ideas.push({ id: "Fix_One_End", name: "X", description: "X." });
    raw.ideas.push({ id: "fix-one-end", name: "X", description: "X." });
    raw.pitfalls.push({ id: "multitest", name: "X", description: "X." });
    raw.subjects.push({ id: "idea-greedy", name: "X", description: "X." });

    // Act
    const errors = validateTaxonomy(raw);

    // Assert
    expect(errors).toEqual(
      expect.arrayContaining([
        'id "Fix_One_End" is not kebab-case ASCII',
        'idea id "fix-one-end" must start with "idea-"',
        'pitfall id "multitest" must start with "pit-"',
        'subject id "idea-greedy" must not use the prefix of another dimension',
      ]),
    );
  });

  it("validator given a hierarchy deeper than four levels reports it", () => {
    // Arrange: a fifth level under bfs-01
    const raw = sample();
    const variation = raw.subjects[0]?.children?.[0]?.children?.[0]?.children?.[0];
    if (variation === undefined) throw new Error("sample changed");
    variation.children = [{ id: "too-deep", name: "X", description: "X." }];

    // Act
    const errors = validateTaxonomy(raw);

    // Assert
    expect(errors).toContain('"too-deep" is at level 5; the deepest level is 4 (variation)');
  });

  it("validator given a reference to a missing node reports an orphan", () => {
    // Arrange
    const raw = sample();
    raw.ideas.push({
      id: "idea-old",
      name: "X",
      description: "X.",
      deprecated: true,
      replaced_by: "idea-gone",
    });

    // Act
    const errors = validateTaxonomy(raw);

    // Assert
    expect(errors).toContain('"idea-old" is replaced by "idea-gone", which does not exist');
  });

  it("validator given a deprecated node without a live replacement reports it", () => {
    // Arrange
    const raw = sample();
    raw.pitfalls.push({ id: "pit-a", name: "X", description: "X.", deprecated: true });
    raw.pitfalls.push({
      id: "pit-b",
      name: "X",
      description: "X.",
      deprecated: true,
      replaced_by: "pit-a",
    });
    raw.pitfalls.push({ id: "pit-c", name: "X", description: "X.", replaced_by: "pit-overflow" });

    // Act
    const errors = validateTaxonomy(raw);

    // Assert
    expect(errors).toEqual(
      expect.arrayContaining([
        '"pit-a" is deprecated but has no replaced_by',
        '"pit-b" is replaced by "pit-a", which is deprecated',
        '"pit-c" has replaced_by but is not deprecated',
      ]),
    );
  });

  it("validator given a mapping to a missing or deprecated node reports it", () => {
    // Arrange
    const raw = sample();
    raw.pitfalls.push({
      id: "pit-old",
      name: "X",
      description: "X.",
      deprecated: true,
      replaced_by: "pit-overflow",
    });
    raw.mappings.codeforces["dp"] = ["dp-missing"];
    raw.mappings.cses["Introductory Problems"] = ["pit-old"];

    // Act
    const errors = validateTaxonomy(raw);

    // Assert
    expect(errors).toEqual(
      expect.arrayContaining([
        'mapping codeforces "dp" points to "dp-missing", which does not exist',
        'mapping cses "Introductory Problems" points to "pit-old", which is deprecated',
      ]),
    );
  });

  it("validator given the same tag twice after normalization reports it", () => {
    // Arrange: lookups ignore case and surrounding spaces
    const raw = sample();
    raw.mappings.codeforces["Shortest Paths "] = ["dijkstra"];

    // Act
    const errors = validateTaxonomy(raw);

    // Assert
    expect(errors).toContain(
      'mapping codeforces has "Shortest Paths " twice (tags ignore case and spaces)',
    );
  });
});
