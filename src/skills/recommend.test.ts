import { describe, expect, it } from "vitest";
import { CF_SITE_URL } from "../judges/codeforces.ts";
import { CSES_SITE_URL } from "../judges/cses.ts";
import { loadTaxonomy } from "../taxonomy/load.ts";
import {
  buildTagIndex,
  cfProblemUrl,
  csesProblemUrl,
  pickCatalogEntry,
  suggest,
  suggestionTargets,
  type CatalogEntry,
} from "./recommend.ts";

const TAXONOMY = loadTaxonomy();

function entry(
  code: string,
  rating: number | null,
  tags: string[],
  solvedCount = 100,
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

describe("suggestions", () => {
  it("suggestion targets round to the hundred and step 200 inside the scale", () => {
    // Act and Assert
    expect(suggestionTargets(1649)).toEqual([1400, 1600, 1800]);
    expect(suggestionTargets(1650)).toEqual([1500, 1700, 1900]);
    expect(suggestionTargets(820)).toEqual([800, 800, 1000]);
    expect(suggestionTargets(3600)).toEqual([3400, 3500, 3500]);
  });

  it("codeforces problem url points at the contest page", () => {
    // Act and Assert
    expect(cfProblemUrl("cf:2171", "C2")).toBe(`${CF_SITE_URL}/contest/2171/problem/C2`);
  });

  it("tag index files a problem under the mapped node and its ancestors only", () => {
    // Arrange
    const catalog = [entry("100A", 1500, ["shortest paths"]), entry("100B", 1500, ["no such tag"])];

    // Act
    const index = buildTagIndex(catalog, TAXONOMY);

    // Assert
    expect(index.get("shortest-paths")?.map((e) => e.code)).toEqual(["100A"]);
    expect(index.get("graphs")?.map((e) => e.code)).toEqual(["100A"]);
    expect(index.has("dijkstra")).toBe(false);
  });

  it("suggest picks per target an unattempted problem of the node at that rating", () => {
    // Arrange
    const catalog = [
      entry("100A", 1400, ["shortest paths"], 5000),
      entry("101A", 1400, ["shortest paths"], 9000),
      entry("102A", 1600, ["shortest paths"], 3000),
      entry("103A", 1600, ["dfs and similar"], 99999),
      entry("104A", 1800, ["shortest paths"], 1000),
      entry("105A", null, ["shortest paths"], 1000),
    ];
    const index = buildTagIndex(catalog, TAXONOMY);
    const attempted = new Set(["cf:101A", "cf:104A"]);

    // Act
    const picks = suggest(1600, "shortest-paths", index, attempted);

    // Assert
    expect(picks).toEqual([
      {
        target: 1400,
        problem: {
          id: "cf:100A",
          name: "Problem 100A",
          rating: 1400,
          url: `${CF_SITE_URL}/contest/100/problem/A`,
        },
      },
      {
        target: 1600,
        problem: {
          id: "cf:102A",
          name: "Problem 102A",
          rating: 1600,
          url: `${CF_SITE_URL}/contest/102/problem/A`,
        },
      },
      { target: 1800, problem: null },
    ]);
  });

  it("suggest prefers the newest contest over the most solved problem", () => {
    // Arrange
    const catalog = [entry("100A", 1600, ["graphs"], 90000), entry("900A", 1600, ["graphs"], 50)];
    const index = buildTagIndex(catalog, TAXONOMY);

    // Act
    const picks = suggest(1600, "graphs", index, new Set());

    // Assert
    expect(picks[1]?.problem?.id).toBe("cf:900A");
  });

  it("suggest skips problems already taken and takes its own picks", () => {
    // Arrange
    const catalog = [
      entry("100A", 800, ["graphs"]),
      entry("200A", 800, ["graphs"]),
      entry("300A", 800, ["graphs"]),
      entry("400A", 1000, ["graphs"]),
    ];
    const index = buildTagIndex(catalog, TAXONOMY);
    const taken = new Set(["cf:300A"]);

    // Act: the targets are 800, 800 and 1000.
    const picks = suggest(820, "graphs", index, new Set(), taken);

    // Assert
    expect(picks.map((p) => p.problem?.id)).toEqual(["cf:200A", "cf:100A", "cf:400A"]);
    expect([...taken].sort()).toEqual(["cf:100A", "cf:200A", "cf:300A", "cf:400A"]);
  });

  it("suggest breaks ties by the latest contest, the most solved and then the letter", () => {
    // Arrange
    const catalog = [
      entry("100B", 1600, ["graphs"], 500),
      entry("200C", 1600, ["graphs"], 500),
      entry("200B", 1600, ["graphs"], 500),
      entry("200A", 1600, ["graphs"], 400),
    ];
    const index = buildTagIndex(catalog, TAXONOMY);

    // Act
    const picks = suggest(1600, "graphs", index, new Set());

    // Assert
    expect(picks[1]?.problem?.id).toBe("cf:200B");
  });

  it("suggest for a node without catalog problems leaves every target empty", () => {
    // Act
    const picks = suggest(1600, "dijkstra", buildTagIndex([], TAXONOMY), new Set());

    // Assert
    expect(picks.map((p) => p.problem)).toEqual([null, null, null]);
  });

  it("pickCatalogEntry prefers exact target then closest inside tolerance and skips taken", () => {
    // Arrange
    const catalog = [
      entry("100A", 1800, ["graphs"], 500),
      entry("200A", 2000, ["graphs"], 500),
      entry("250A", 2000, ["graphs"], 500),
      entry("300A", 1900, ["graphs"], 500),
    ];

    // Act and Assert
    expect(pickCatalogEntry(catalog, 1900, 1940, 100, new Set())?.code).toBe("300A");
    expect(pickCatalogEntry(catalog, 1900, 1940, 100, new Set(["cf:300A"]))?.code).toBe("250A");
    expect(
      pickCatalogEntry(
        catalog,
        1900,
        1940,
        100,
        new Set(["cf:300A", "cf:250A", "cf:200A", "cf:100A"]),
      ),
    ).toBeNull();
  });

  it("csesProblemUrl points at the CSES task page", () => {
    // Act and Assert
    expect(csesProblemUrl("1639")).toBe(`${CSES_SITE_URL}/problemset/task/1639`);
  });
});
