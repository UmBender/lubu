import fc from "fast-check";
import { describe, expect, it } from "vitest";
import type { Cause } from "../review/causes.ts";
import { CAUSE_CODES } from "../store/schema.ts";
import { loadTaxonomy } from "../taxonomy/load.ts";
import {
  applyCauses,
  scorePitfalls,
  type FailureCause,
  type PitfallObservation,
} from "./pitfalls.ts";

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

const causeArb: fc.Arbitrary<Cause> = fc.oneof(
  fc.constantFrom(...NODES).map((nodeId): Cause => ({ nodeId, code: null })),
  fc.constantFrom(...CAUSE_CODES).map((code): Cause => ({ nodeId: null, code })),
);

/** At most one current cause per attempt, on attempts with and without evaluation. */
const causesArb: fc.Arbitrary<FailureCause[]> = fc.uniqueArray(
  fc.record({ attemptId: fc.integer({ min: 1, max: 12 }), cause: causeArb, date: dateArb }),
  { selector: (c) => c.attemptId, maxLength: 12 },
);

/** A deterministic shuffle driven by the seed. */
const shuffle = <T>(items: readonly T[], seed: number): T[] =>
  items
    .map((item, i) => ({ item, key: (i * 7919 + seed) % 1009 }))
    .sort((a, b) => a.key - b.key)
    .map((x) => x.item);

describe("manual cause properties", () => {
  it("applyCauses without causes leaves every score as before", () => {
    fc.assert(
      fc.property(observationsArb, (observations) => {
        expect(scorePitfalls(applyCauses(observations, []), TAXONOMY, NOW)).toEqual(
          scorePitfalls(observations, TAXONOMY, NOW),
        );
      }),
    );
  });

  it("applyCauses counts each attempt at most once per pitfall", () => {
    fc.assert(
      fc.property(observationsArb, causesArb, (observations, causes) => {
        // Arrange: the nodes each attempt stands for, one source per attempt
        const expected = new Map<number, readonly string[]>(
          observations.map((o) => [o.attemptId, o.nodeIds]),
        );
        for (const { attemptId, cause } of causes) {
          if (cause.nodeId !== null) expected.set(attemptId, [cause.nodeId]);
          else if (cause.code !== "unknown") expected.delete(attemptId);
        }

        // Act
        const effective = applyCauses(observations, causes);
        const stats = scorePitfalls(effective, TAXONOMY, NOW);

        // Assert
        expect(new Set(effective.map((o) => o.attemptId)).size).toBe(effective.length);
        for (const node of NODES.filter((n) => TAXONOMY.nodes.has(n))) {
          const attempts = [...expected.values()].filter((nodes) => nodes.includes(node)).length;
          expect(stats.find((s) => s.nodeId === node)?.count ?? 0).toBe(attempts);
        }
      }),
    );
  });

  it("applyCauses does not depend on the order of evaluations or causes", () => {
    fc.assert(
      fc.property(observationsArb, causesArb, fc.nat(), (observations, causes, seed) => {
        expect(
          scorePitfalls(
            applyCauses(shuffle(observations, seed), shuffle(causes, seed)),
            TAXONOMY,
            NOW,
          ),
        ).toEqual(scorePitfalls(applyCauses(observations, causes), TAXONOMY, NOW));
      }),
    );
  });
});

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
