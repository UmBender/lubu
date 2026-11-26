import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { atcoderDifficulty, normalizeName, parseCfContestName, sameTitle } from "./names.ts";

const SERIES = [
  { prefix: "Codeforces Round", series: "codeforces" },
  { prefix: "Educational Codeforces Round", series: "educational" },
  { prefix: "Codeforces Global Round", series: "global" },
] as const;

const DIVISIONS = [
  { text: "Div. 1", division: "1" },
  { text: "Div. 2", division: "2" },
  { text: "Div. 3", division: "3" },
  { text: "Div. 4", division: "4" },
  { text: "Rated for Div. 2", division: "2" },
  { text: "Div. 1 + Div. 2", division: "1+2" },
] as const;

describe("judge name properties", () => {
  it("cf contest name parse reads back the generated series, number and division", () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...SERIES),
        fc.integer({ min: 1, max: 5000 }),
        fc.option(fc.constantFrom(...DIVISIONS), { nil: null }),
        fc.boolean(),
        (series, number, division, hash) => {
          const name = `${series.prefix} ${hash ? "#" : ""}${number}${division === null ? "" : ` (${division.text})`}`;
          const parsed = parseCfContestName(name);
          expect(parsed.keys).toEqual([{ series: series.series, number }]);
          expect(parsed.division).toBe(division?.division ?? null);
        },
      ),
    );
  });

  it("normalize name is idempotent", () => {
    fc.assert(
      fc.property(fc.string(), (s) => {
        const once = normalizeName(s);
        expect(normalizeName(once)).toBe(once);
      }),
    );
  });

  it("atcoder difficulty is positive and monotonic", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: -20_000, max: 5000 }),
        fc.integer({ min: 0, max: 5000 }),
        (raw, step) => {
          const low = atcoderDifficulty(raw);
          expect(low).toBeGreaterThanOrEqual(1);
          expect(atcoderDifficulty(raw + step)).toBeGreaterThanOrEqual(low);
        },
      ),
    );
  });

  it("same title is reflexive and symmetric", () => {
    fc.assert(
      fc.property(fc.string(), fc.string(), (a, b) => {
        if (
          normalizeName(a)
            .split(" ")
            .some((w) => w !== "" && w !== "contest")
        ) {
          expect(sameTitle(a, a)).toBe(true);
        }
        expect(sameTitle(a, b)).toBe(sameTitle(b, a));
      }),
    );
  });
});
