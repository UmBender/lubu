import fc from "fast-check";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, memoryDb, seedAttempt, seedCause } from "../../tests/fixtures/capture.ts";
import { loadTaxonomy } from "../taxonomy/load.ts";
import { currentCauses, parseCause } from "./causes.ts";

afterEach(cleanup);

const TAXONOMY = loadTaxonomy();
const CODES = ["misread", "wrong-idea", "implementation", "unknown"];

describe("cause properties", () => {
  it("parseCause given any text accepts only codes and pitfalls", () => {
    const text = fc.oneof(
      fc.string(),
      fc.string().map((s) => `pit-${s}`),
      fc.constantFrom(...CODES),
      fc.constantFrom(...TAXONOMY.nodes.keys()),
    );
    fc.assert(
      fc.property(text, (value) => {
        const pitfall = TAXONOMY.nodes.get(value)?.dimension === "pitfall";
        if (pitfall || CODES.includes(value)) {
          const cause = parseCause(value, TAXONOMY);
          expect(cause.nodeId ?? cause.code).toBe(value);
          expect(cause.nodeId !== null).toBe(pitfall);
        } else {
          expect(() => parseCause(value, TAXONOMY)).toThrow("unknown cause");
        }
      }),
    );
  });

  it("currentCauses given any rows returns the newest of each attempt and role", async () => {
    const rows = fc.array(
      fc.record({
        attempt: fc.nat({ max: 2 }),
        role: fc.constantFrom("failure" as const, "fix" as const),
        code: fc.constantFrom(...CODES),
        at: fc.constantFrom("2026-12-01T00:00:00.000Z", "2026-12-02T00:00:00.000Z"),
      }),
      { maxLength: 12 },
    );
    await fc.assert(
      fc.asyncProperty(rows, async (seeds) => {
        // Arrange
        const db = await memoryDb();
        const attempts: number[] = [];
        for (let i = 0; i < 3; i++) attempts.push(await seedAttempt(db, { problem: "cf:1A" }));
        const newest = new Map<string, { id: number; at: string }>();
        for (const { attempt, role, code, at } of seeds) {
          const attemptId = attempts[attempt] ?? 0;
          const id = await seedCause(db, attemptId, { role, code, at });
          const key = `${role} ${attemptId}`;
          const last = newest.get(key);
          // Ids only grow, so a tie goes to the row written later.
          if (last === undefined || at >= last.at) newest.set(key, { id, at });
        }

        // Act
        const found = new Map<string, number>();
        for (const role of ["failure", "fix"] as const) {
          for (const [attemptId, c] of await currentCauses(db, role)) {
            found.set(`${role} ${attemptId}`, c.id);
          }
        }

        // Assert
        expect(found).toEqual(new Map([...newest].map(([key, { id }]) => [key, id])));
        await cleanup();
      }),
      { numRuns: 50 },
    );
  });
});
