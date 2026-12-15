import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { loadTaxonomy } from "../../taxonomy/load.ts";
import { validateEval } from "./validate.ts";

const TAXONOMY = loadTaxonomy();
const PITFALL_IDS = new Set(
  [...TAXONOMY.nodes.values()].filter((n) => n.dimension === "pitfall").map((n) => n.id),
);

describe("eval validator properties", () => {
  it("eval validator rejects any pitfall id outside the taxonomy pitfall dimension", () => {
    const id = fc.stringMatching(/^[a-z0-9-]{2,20}$/).filter((s) => !PITFALL_IDS.has(s));

    fc.assert(
      fc.property(id, (badId) => {
        // Act
        const result = validateEval(
          {
            summary: "Summary",
            time_complexity: "O(N)",
            space_complexity: "O(1)",
            bottlenecks: [],
            pitfalls: [{ node_id: badId, evidence: "some evidence" }],
            writeup_review: null,
            socratic_questions: ["Why does this invariant hold?"],
          },
          TAXONOMY,
        );

        // Assert
        expect(result.ok).toBe(false);
      }),
    );
  });
});
