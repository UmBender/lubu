import { describe, expect, it } from "vitest";
import {
  PROMPT_ID,
  PROMPT_VERSION,
  promptEstimateProblemIds,
  renderEstimatePrompt,
} from "./prompt.ts";

describe("estimate prompt", () => {
  it("renders target problems and deduplicated references with exact ids", () => {
    // Arrange
    const sharedRef = {
      problemId: "cf:100A",
      title: "Ref A",
      rating: 1400,
      language: "C++",
      code: "int refA() { return 0; }",
      truncated: false,
    };

    // Act
    const prompt = renderEstimatePrompt([
      {
        problemId: "local:p1",
        site: "local",
        title: "Local 1",
        contest: null,
        idx: null,
        tags: [],
        language: "C++",
        code: "int p1() {}",
        statement: null,
        references: [sharedRef],
      },
      {
        problemId: "gempro:p2",
        site: "gempro",
        title: "Gempro 2",
        contest: "Contest",
        idx: "B",
        tags: ["greedy"],
        language: null,
        code: null,
        statement: "Find min cost.",
        references: [sharedRef],
      },
    ]);

    // Assert
    expect(PROMPT_ID).toBe("estimate-difficulty");
    expect(PROMPT_VERSION).toBe(1);
    expect(promptEstimateProblemIds(prompt)).toEqual(["local:p1", "gempro:p2"]);
    expect(prompt).toContain("rating 1400");
    expect(prompt.split("int refA()").length - 1).toBe(1);
    expect(prompt).toContain("Find min cost.");
  });
});
