import { describe, expect, it } from "vitest";
import { loadTaxonomy } from "../../taxonomy/load.ts";
import type { ProblemInput } from "./input.ts";
import { PROMPT_ID, PROMPT_VERSION, promptProblemIds, renderPrompt } from "./prompt.ts";

const TAXONOMY = loadTaxonomy();

const input = (fields: Partial<ProblemInput> & { problemId: string }): ProblemInput => ({
  site: "cf",
  title: "A title",
  contest: "A contest",
  idx: "A",
  tags: [],
  language: null,
  code: null,
  statement: null,
  ...fields,
});

describe("classify prompt", () => {
  it("classify prompt has a versioned id", () => {
    // Act and Assert
    expect(PROMPT_ID).toBe("classify-problem");
    expect(PROMPT_VERSION).toBeGreaterThanOrEqual(1);
  });

  it("classify prompt lists every problem with its code or statement and tags", () => {
    // Act
    const prompt = renderPrompt(
      [
        input({
          problemId: "cf:1A",
          tags: ["dp", "greedy"],
          language: "C++",
          code: "int main() {}",
        }),
        input({ problemId: "atcoder:abc1_a", site: "atcoder", statement: "Count the pairs." }),
      ],
      TAXONOMY,
    );

    // Assert
    expect(promptProblemIds(prompt)).toEqual(["cf:1A", "atcoder:abc1_a"]);
    expect(prompt).toContain("Judge tags (hints only): dp, greedy");
    expect(prompt).toContain("```\nint main() {}\n```");
    expect(prompt).toContain("Count the pairs.");
  });

  it("classify prompt offers only subject and idea nodes", () => {
    // Act
    const prompt = renderPrompt([input({ problemId: "cf:1A", code: "x" })], TAXONOMY);

    // Assert
    expect(prompt).toContain("dijkstra");
    expect(prompt).toContain("idea-invariant");
    expect(prompt).not.toContain("pit-overflow");
    expect(prompt).toMatch(/at most 3 primary/i);
  });
});
