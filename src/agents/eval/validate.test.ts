import { describe, expect, it } from "vitest";
import { loadTaxonomy } from "../../taxonomy/load.ts";
import type { EvalAnswer } from "./schema.ts";
import { validateEval } from "./validate.ts";

const TAXONOMY = loadTaxonomy();

function sampleAnswer(overrides: Partial<EvalAnswer> = {}): EvalAnswer {
  return {
    summary: "Correct O(N) solution with minor overflow risk.",
    time_complexity: "O(N)",
    space_complexity: "O(N)",
    bottlenecks: [],
    pitfalls: [{ node_id: "pit-overflow", evidence: "int sum can exceed 2e9" }],
    writeup_review: null,
    socratic_questions: ["What is the maximum value of sum when N = 2e5 and a_i = 1e9?"],
    ...overrides,
  };
}

describe("eval validator", () => {
  it("eval validator accepts taxonomy pitfalls and rejects unknown or non-pitfall nodes", () => {
    // Act
    const ok = validateEval(sampleAnswer(), TAXONOMY);
    const unknown = validateEval(
      sampleAnswer({ pitfalls: [{ node_id: "pit-does-not-exist", evidence: "x" }] }),
      TAXONOMY,
    );
    const wrongDim = validateEval(
      sampleAnswer({ pitfalls: [{ node_id: "graphs", evidence: "subject not pitfall" }] }),
      TAXONOMY,
    );

    // Assert
    expect(ok.ok).toBe(true);
    expect(unknown.ok).toBe(false);
    expect(wrongDim.ok).toBe(false);
  });
});
