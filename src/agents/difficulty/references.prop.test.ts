import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { loadTaxonomy } from "../../taxonomy/load.ts";
import {
  REF_CODE_LIMIT_BYTES,
  REF_COUNT,
  selectReferences,
  type SolvedCfRef,
} from "./references.ts";

const TAXONOMY = loadTaxonomy();
const NODE_IDS = [...TAXONOMY.nodes.keys()];

const refArb = fc.record({
  problemId: fc.integer({ min: 1, max: 500 }).map((n) => `cf:${n}A`),
  title: fc.constant("Problem"),
  rating: fc.integer({ min: 8, max: 35 }).map((k) => k * 100),
  nodes: fc.subarray(NODE_IDS, { minLength: 0, maxLength: 3 }).map((xs) => new Set(xs)),
  language: fc.constant("C++"),
  code: fc.string({ maxLength: 100 }),
  truncated: fc.constant(false),
});

describe("selectReferences properties", () => {
  it("never exceeds REF_COUNT, excludes target, stays sorted and is deterministic", () => {
    fc.assert(
      fc.property(
        fc.uniqueArray(refArb, {
          minLength: 0,
          maxLength: 20,
          selector: (r) => r.problemId,
        }),
        fc.subarray(NODE_IDS, { minLength: 0, maxLength: 3 }).map((xs) => new Set(xs)),
        fc.integer({ min: 800, max: 3500 }),
        (pool: SolvedCfRef[], targetNodes, center) => {
          // Arrange
          const targetId = pool[0]?.problemId ?? "local:x";

          // Act
          const first = selectReferences(targetId, targetNodes, pool, center, TAXONOMY);
          const second = selectReferences(targetId, targetNodes, pool, center, TAXONOMY);

          // Assert
          expect(first).toEqual(second);
          expect(first.length).toBeLessThanOrEqual(REF_COUNT);
          expect(first.length).toBeLessThanOrEqual(
            pool.filter((r) => r.problemId !== targetId).length,
          );
          const ids = first.map((r) => r.problemId);
          expect(ids).not.toContain(targetId);
          expect(new Set(ids).size).toBe(ids.length);
          for (const r of first) {
            expect(Buffer.byteLength(r.code)).toBeLessThanOrEqual(REF_CODE_LIMIT_BYTES);
          }
          for (let i = 1; i < first.length; i++) {
            const prev = first[i - 1];
            const curr = first[i];
            if (prev !== undefined && curr !== undefined) {
              expect(
                prev.rating < curr.rating ||
                  (prev.rating === curr.rating && prev.problemId < curr.problemId),
              ).toBe(true);
            }
          }
        },
      ),
    );
  });
});
