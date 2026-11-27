import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { loadTaxonomy } from "../taxonomy/load.ts";
import { nodeCredit, type EffectiveLabel } from "./credit.ts";

const TAXONOMY = loadTaxonomy();
const IDS = [...TAXONOMY.nodes.values()].filter((n) => n.dimension !== "pitfall").map((n) => n.id);

const labelsArb: fc.Arbitrary<EffectiveLabel[]> = fc.uniqueArray(
  fc.record({
    nodeId: fc.constantFrom(...IDS),
    role: fc.constantFrom("primary" as const, "secondary" as const),
    confidence: fc.double({ min: 0.01, max: 1, noNaN: true }),
  }),
  { selector: (l) => l.nodeId, maxLength: 6 },
);

describe("node credit properties", () => {
  it("an ancestor never gets more credit than the labelled node", () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...IDS),
        fc.double({ min: 0.01, max: 1, noNaN: true }),
        (id, c) => {
          // Act
          const credit = nodeCredit([{ nodeId: id, role: "primary", confidence: c }], TAXONOMY);

          // Assert
          let child = id;
          let parent = TAXONOMY.nodes.get(id)?.parent ?? null;
          while (parent !== null) {
            expect(credit.success.get(parent)).toBeCloseTo((credit.success.get(child) ?? 0) / 2, 9);
            child = parent;
            parent = TAXONOMY.nodes.get(parent)?.parent ?? null;
          }
        },
      ),
    );
  });

  it("credit never reaches a node outside the labels and their ancestors", () => {
    fc.assert(
      fc.property(labelsArb, (labels) => {
        // Arrange
        const allowed = new Set<string>();
        for (const l of labels) {
          let id: string | null = l.nodeId;
          while (id !== null) {
            allowed.add(id);
            id = TAXONOMY.nodes.get(id)?.parent ?? null;
          }
        }

        // Act
        const credit = nodeCredit(labels, TAXONOMY);

        // Assert
        for (const id of [...credit.success.keys(), ...credit.failure.keys()]) {
          expect(allowed.has(id)).toBe(true);
        }
      }),
    );
  });

  it("failure credit at a node never exceeds 1 and success credit lies in (0, 1]", () => {
    fc.assert(
      fc.property(labelsArb, (labels) => {
        // Act
        const credit = nodeCredit(labels, TAXONOMY);

        // Assert
        for (const v of credit.failure.values()) {
          expect(v).toBeGreaterThan(0);
          expect(v).toBeLessThanOrEqual(1 + 1e-9);
        }
        for (const v of credit.success.values()) {
          expect(v).toBeGreaterThan(0);
          expect(v).toBeLessThanOrEqual(1);
        }
      }),
    );
  });
});
