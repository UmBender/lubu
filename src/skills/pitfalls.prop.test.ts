import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { loadTaxonomy } from "../taxonomy/load.ts";
import { scorePitfalls, type PitfallObservation } from "./pitfalls.ts";

const NOW = Date.UTC(2026, 11, 15, 12);
const DAY_MS = 86_400_000;
const TAXONOMY = loadTaxonomy();
const NODES = ["pit-overflow", "pit-precision", "pit-fast-io", "pit-edge-cases", "pit-unknown"];

const dateArb = fc.option(
  fc.integer({ min: -30, max: 800 }).map((d) => new Date(NOW - d * DAY_MS).toISOString()),
  { nil: null },
);

/** Observations with distinct attempt ids. */
const observationsArb: fc.Arbitrary<PitfallObservation[]> = fc
  .array(
    fc.record({
      nodeIds: fc.array(fc.constantFrom(...NODES), { maxLength: 4 }),
      date: dateArb,
    }),
    { maxLength: 10 },
  )
  .map((rows) => rows.map((row, i) => ({ attemptId: i + 1, ...row })));

const scoreOf = (observations: readonly PitfallObservation[], node: string): number =>
  scorePitfalls(observations, TAXONOMY, NOW).find((s) => s.nodeId === node)?.score ?? 0;

describe("pitfall score properties", () => {
  it("score one more occurrence never lowers any pitfall score", () => {
    fc.assert(
      fc.property(
        observationsArb,
        fc.constantFrom(...NODES),
        dateArb,
        (observations, node, date) => {
          // Arrange
          const extra: PitfallObservation = {
            attemptId: observations.length + 1,
            nodeIds: [node],
            date,
          };

          // Act
          const before = scorePitfalls(observations, TAXONOMY, NOW);
          const after = scorePitfalls([...observations, extra], TAXONOMY, NOW);

          // Assert
          for (const stat of before) {
            const next = after.find((s) => s.nodeId === stat.nodeId);
            expect(next?.score ?? 0).toBeGreaterThanOrEqual(stat.score);
            expect(next?.count ?? 0).toBeGreaterThanOrEqual(stat.count);
          }
        },
      ),
    );
  });

  it("score does not depend on the order of the observations", () => {
    fc.assert(
      fc.property(observationsArb, fc.nat(), (observations, seed) => {
        // Arrange: a deterministic shuffle driven by the seed
        const shuffled = observations
          .map((o, i) => ({ o, key: (i * 7919 + seed) % 1009 }))
          .sort((a, b) => a.key - b.key)
          .map((x) => x.o);

        // Act and Assert
        expect(scorePitfalls(shuffled, TAXONOMY, NOW)).toEqual(
          scorePitfalls(observations, TAXONOMY, NOW),
        );
      }),
    );
  });

  it("score never rises when an attempt is older", () => {
    fc.assert(
      fc.property(
        observationsArb.filter((o) => o.length > 0),
        fc.nat(),
        fc.integer({ min: 0, max: 400 }),
        (observations, pick, extraDays) => {
          // Arrange: move one dated attempt back in time
          const index = pick % observations.length;
          const target = observations[index] as PitfallObservation;
          if (target.date === null) return;
          const older = observations.map((o, i) =>
            i === index
              ? {
                  ...o,
                  date: new Date(
                    Date.parse(target.date as string) - extraDays * DAY_MS,
                  ).toISOString(),
                }
              : o,
          );

          // Act and Assert
          for (const node of NODES) {
            expect(scoreOf(older, node)).toBeLessThanOrEqual(scoreOf(observations, node) + 1e-12);
          }
        },
      ),
    );
  });

  it("score is deterministic and sorted by score then id", () => {
    fc.assert(
      fc.property(observationsArb, (observations) => {
        // Act
        const first = scorePitfalls(observations, TAXONOMY, NOW);
        const second = scorePitfalls(observations, TAXONOMY, NOW);

        // Assert
        expect(second).toEqual(first);
        for (let i = 1; i < first.length; i++) {
          const [a, b] = [first[i - 1], first[i]] as [
            (typeof first)[number],
            (typeof first)[number],
          ];
          expect(a.score > b.score || (a.score === b.score && a.nodeId < b.nodeId)).toBe(true);
        }
      }),
    );
  });
});
