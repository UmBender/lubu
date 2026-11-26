import { describe, expect, it } from "vitest";
import { loadTaxonomy, parseTaxonomy, readIdLock, TAXONOMY_PATH } from "./load.ts";
import { readFileSync } from "node:fs";

// The official tag list of Codeforces (problemset filter) and the 18
// categories of the CSES problem set.
const CODEFORCES_TAGS = [
  "*special",
  "2-sat",
  "binary search",
  "bitmasks",
  "brute force",
  "chinese remainder theorem",
  "combinatorics",
  "constructive algorithms",
  "data structures",
  "dfs and similar",
  "divide and conquer",
  "dp",
  "dsu",
  "expression parsing",
  "fft",
  "flows",
  "games",
  "geometry",
  "graph matchings",
  "graphs",
  "greedy",
  "hashing",
  "implementation",
  "interactive",
  "math",
  "matrices",
  "meet-in-the-middle",
  "number theory",
  "probabilities",
  "schedules",
  "shortest paths",
  "sortings",
  "string suffix structures",
  "strings",
  "ternary search",
  "trees",
  "two pointers",
];
const CSES_CATEGORIES = [
  "Introductory Problems",
  "Sorting and Searching",
  "Sliding Window Problems",
  "Dynamic Programming",
  "Graph Algorithms",
  "Range Queries",
  "Tree Algorithms",
  "Mathematics",
  "String Algorithms",
  "Geometry",
  "Advanced Techniques",
  "Interactive Problems",
  "Bitwise Operations",
  "Construction Problems",
  "Advanced Graph Problems",
  "Counting Problems",
  "Additional Problems I",
  "Additional Problems II",
];

describe("taxonomy file", () => {
  it("taxonomy file loads without errors", () => {
    // Act
    const result = parseTaxonomy(readFileSync(TAXONOMY_PATH, "utf8"));

    // Assert
    expect(result.ok ? [] : result.errors).toEqual([]);
  });

  it("taxonomy file has at least 150 nodes in three dimensions", () => {
    // Act
    const nodes = [...loadTaxonomy().nodes.values()];
    const levels = new Set(nodes.map((n) => n.level));

    // Assert
    expect(nodes.length).toBeGreaterThanOrEqual(150);
    expect(new Set(nodes.map((n) => n.dimension))).toEqual(new Set(["subject", "idea", "pitfall"]));
    expect(levels).toEqual(new Set(["area", "topic", "technique", "variation", null]));
  });

  it("every node has a name and a short description", () => {
    // Act
    const bad = [...loadTaxonomy().nodes.values()].filter(
      (n) => n.name.trim() === "" || n.description.trim() === "" || n.description.length > 200,
    );

    // Assert
    expect(bad.map((n) => n.id)).toEqual([]);
  });

  it("every codeforces tag is mapped", () => {
    // Act
    const mapped = loadTaxonomy().mappings.codeforces;
    const missing = CODEFORCES_TAGS.filter((tag) => !mapped.has(tag));

    // Assert
    expect(missing).toEqual([]);
  });

  it("every cses category is mapped", () => {
    // Act
    const mapped = loadTaxonomy().mappings.cses;
    const missing = CSES_CATEGORIES.filter((c) => !mapped.has(c.toLowerCase()));

    // Assert
    expect(missing).toEqual([]);
  });

  it("every id ever published still exists", () => {
    // Arrange
    const lock = readIdLock();
    const nodes = loadTaxonomy().nodes;

    // Act
    const gone = lock.filter((id) => !nodes.has(id));

    // Assert
    expect(lock.length).toBeGreaterThan(0);
    expect(new Set(lock).size).toBe(lock.length);
    expect(gone).toEqual([]);
  });

  it("every node is registered in the id lock", () => {
    // Arrange
    const lock = new Set(readIdLock());

    // Act
    const unregistered = [...loadTaxonomy().nodes.keys()].filter((id) => !lock.has(id));

    // Assert
    expect(unregistered).toEqual([]);
  });
});
