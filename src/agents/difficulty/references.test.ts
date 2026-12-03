import { describe, expect, it } from "vitest";
import { loadTaxonomy } from "../../taxonomy/load.ts";
import {
  REF_CODE_LIMIT_BYTES,
  REF_COUNT,
  selectReferences,
  type SolvedCfRef,
} from "./references.ts";

const TAXONOMY = loadTaxonomy();

function ref(
  problemId: string,
  rating: number,
  nodes: string[],
  code = "int main() {}",
): SolvedCfRef {
  return {
    problemId,
    title: `Title ${problemId}`,
    rating,
    nodes: new Set(nodes),
    language: "C++",
    code,
    truncated: false,
  };
}

describe("selectReferences", () => {
  it("selects 6 solved CF problems from the target nodes spread across the band", () => {
    // Arrange
    const pool: SolvedCfRef[] = [
      ref("cf:100A", 800, ["dijkstra"]),
      ref("cf:101A", 1100, ["dijkstra"]),
      ref("cf:102A", 1250, ["dijkstra"]),
      ref("cf:103A", 1400, ["dijkstra"]),
      ref("cf:104A", 1600, ["dijkstra"]),
      ref("cf:105A", 1750, ["dijkstra"]),
      ref("cf:106A", 1900, ["dijkstra"]),
      ref("cf:107A", 2300, ["dijkstra"]),
      ref("cf:200A", 1500, ["dp"]),
    ];

    // Act
    const picked = selectReferences("local:target", new Set(["dijkstra"]), pool, 1500, TAXONOMY);

    // Assert
    expect(picked).toHaveLength(REF_COUNT);
    expect(picked.every((r) => r.problemId.startsWith("cf:10"))).toBe(true);
    expect(picked.map((r) => r.rating)).toEqual([1100, 1250, 1400, 1600, 1750, 1900]);
  });

  it("fills from parent nodes then any solved CF in band when exact node has fewer than 6", () => {
    // Arrange: dijkstra -> shortest-paths -> graphs
    const pool: SolvedCfRef[] = [
      ref("cf:1A", 1400, ["dijkstra"]),
      ref("cf:2A", 1200, ["shortest-paths"]),
      ref("cf:3A", 1600, ["graphs"]),
      ref("cf:4A", 1100, ["dp"]),
      ref("cf:5A", 1800, ["greedy"]),
      ref("cf:6A", 1900, ["math"]),
      ref("cf:7A", 2500, ["math"]),
    ];

    // Act
    const picked = selectReferences("gempro:x", new Set(["dijkstra"]), pool, 1500, TAXONOMY);

    // Assert
    const ids = picked.map((r) => r.problemId);
    expect(ids).toHaveLength(6);
    expect(ids).toContain("cf:1A");
    expect(ids).toContain("cf:2A");
    expect(ids).toContain("cf:3A");
    expect(ids).not.toContain("cf:7A");
  });

  it("excludes the target problem itself and preserves truncated code within 6 KB", () => {
    // Arrange
    const longCode = "x".repeat(REF_CODE_LIMIT_BYTES + 500);
    const pool: SolvedCfRef[] = [
      ref("cf:100A", 1400, ["dp"], longCode.slice(0, REF_CODE_LIMIT_BYTES)),
      ref("cf:101A", 1500, ["dp"]),
    ];

    // Act
    const picked = selectReferences("cf:101A", new Set(["dp"]), pool, 1500, TAXONOMY);

    // Assert
    expect(picked.map((r) => r.problemId)).toEqual(["cf:100A"]);
    expect(Buffer.byteLength(picked[0]?.code ?? "")).toBeLessThanOrEqual(REF_CODE_LIMIT_BYTES);
  });

  it("returns identical results on repeated calls", () => {
    // Arrange
    const pool = [
      ref("cf:10A", 1200, ["dp"]),
      ref("cf:20A", 1400, ["dp"]),
      ref("cf:30A", 1600, ["greedy"]),
      ref("cf:40A", 1800, ["greedy"]),
      ref("cf:50A", 1900, ["math"]),
      ref("cf:60A", 1100, ["math"]),
      ref("cf:70A", 1500, ["dp"]),
    ];

    // Act
    const first = selectReferences("dmoj:p1", new Set(["dp"]), pool, 1500, TAXONOMY);
    const second = selectReferences("dmoj:p1", new Set(["dp"]), pool, 1500, TAXONOMY);

    // Assert
    expect(second).toEqual(first);
  });
});
