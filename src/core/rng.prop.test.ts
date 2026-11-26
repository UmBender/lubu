import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { seededRng } from "./rng.ts";

describe("rng properties", () => {
  it("same seed always gives the same sequence", () => {
    fc.assert(
      fc.property(fc.integer(), (seed) => {
        const a = seededRng(seed);
        const b = seededRng(seed);
        for (let i = 0; i < 20; i++) expect(a.next()).toBe(b.next());
      }),
    );
  });

  it("next stays in [0, 1) and int stays in its inclusive range", () => {
    fc.assert(
      fc.property(
        fc.integer(),
        fc.integer({ min: -1000, max: 1000 }),
        fc.nat(1000),
        (seed, lo, w) => {
          const rng = seededRng(seed);
          for (let i = 0; i < 20; i++) {
            const x = rng.next();
            expect(x).toBeGreaterThanOrEqual(0);
            expect(x).toBeLessThan(1);
            const n = rng.int(lo, lo + w);
            expect(Number.isInteger(n)).toBe(true);
            expect(n).toBeGreaterThanOrEqual(lo);
            expect(n).toBeLessThanOrEqual(lo + w);
          }
        },
      ),
    );
  });
});
