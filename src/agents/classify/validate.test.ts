import { describe, expect, it } from "vitest";
import { loadTaxonomy } from "../../taxonomy/load.ts";
import type { Taxonomy } from "../../taxonomy/types.ts";
import type { Labelling } from "./schema.ts";
import { validateLabelling } from "./validate.ts";

const TAXONOMY = loadTaxonomy();

const label = (node: string, confidence = 0.8) => ({ node, confidence });

function labelling(fields: Partial<Labelling> = {}): Labelling {
  return {
    subject: { primary: [label("dijkstra")], secondary: [label("graphs", 0.5)] },
    idea: { primary: [label("idea-exchange-argument")], secondary: [] },
    ...fields,
  };
}

describe("classify labelling validation", () => {
  it("labelling validation accepts a labelling that follows the rules", () => {
    // Act and Assert
    expect(validateLabelling(labelling(), TAXONOMY)).toEqual([]);
  });

  it("labelling validation rejects an unknown node", () => {
    // Act
    const reasons = validateLabelling(
      labelling({ subject: { primary: [label("no-such-node")], secondary: [] } }),
      TAXONOMY,
    );

    // Assert
    expect(reasons).toEqual(["subject: unknown node no-such-node"]);
  });

  it("labelling validation rejects a node of another dimension", () => {
    // Act
    const reasons = validateLabelling(
      labelling({
        subject: { primary: [label("dijkstra")], secondary: [label("idea-invariant")] },
        idea: { primary: [label("pit-overflow")], secondary: [] },
      }),
      TAXONOMY,
    );

    // Assert
    expect(reasons).toEqual([
      "subject: idea-invariant is an idea node",
      "idea: pit-overflow is a pitfall node",
    ]);
  });

  it("labelling validation rejects a deprecated node", () => {
    // Arrange
    const nodes = new Map(TAXONOMY.nodes);
    const simulation = nodes.get("simulation");
    if (simulation === undefined) throw new Error("fixture node missing");
    nodes.set("simulation", { ...simulation, deprecated: true, replacedBy: "implementation" });
    const taxonomy: Taxonomy = { ...TAXONOMY, nodes };

    // Act
    const reasons = validateLabelling(
      labelling({ subject: { primary: [label("simulation")], secondary: [] } }),
      taxonomy,
    );

    // Assert
    expect(reasons).toEqual(["subject: simulation is deprecated (use implementation)"]);
  });

  it("labelling validation rejects a repeated node", () => {
    // Act
    const reasons = validateLabelling(
      labelling({ subject: { primary: [label("dijkstra")], secondary: [label("dijkstra", 0.3)] } }),
      TAXONOMY,
    );

    // Assert
    expect(reasons).toEqual(["subject: dijkstra appears twice"]);
  });

  it("labelling validation rejects more than three primaries", () => {
    // Act
    const reasons = validateLabelling(
      labelling({
        subject: {
          primary: [
            label("dijkstra"),
            label("simulation"),
            label("casework"),
            label("complete-search"),
          ],
          secondary: [],
        },
      }),
      TAXONOMY,
    );

    // Assert
    expect(reasons).toEqual(["subject: 4 primaries (at most 3)"]);
  });

  it("labelling validation requires a subject primary", () => {
    // Act
    const reasons = validateLabelling(
      labelling({ subject: { primary: [], secondary: [label("graphs")] } }),
      TAXONOMY,
    );

    // Assert
    expect(reasons).toEqual(["subject: no primary"]);
  });

  it("labelling validation rejects a primary that is an ancestor of another primary", () => {
    // Act
    const reasons = validateLabelling(
      labelling({
        subject: { primary: [label("shortest-paths"), label("dijkstra")], secondary: [] },
      }),
      TAXONOMY,
    );

    // Assert
    expect(reasons).toEqual(["subject: shortest-paths is an ancestor of dijkstra"]);
  });

  it("labelling validation rejects a confidence outside (0, 1]", () => {
    // Act
    const reasons = validateLabelling(
      labelling({
        subject: { primary: [label("dijkstra", 0)], secondary: [label("graphs", 1.5)] },
      }),
      TAXONOMY,
    );

    // Assert
    expect(reasons).toEqual([
      "subject: dijkstra has confidence 0 (must be in (0, 1])",
      "subject: graphs has confidence 1.5 (must be in (0, 1])",
    ]);
  });
});
