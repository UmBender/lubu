import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { VERDICTS } from "../store/schema.ts";
import { parseMemoryKb, parseSubmissionRef, parseTimeMs, parseVerdict } from "./capture-input.ts";

describe("capture input properties", () => {
  it("verdict parser reads every verdict in any case", () => {
    fc.assert(
      fc.property(fc.constantFrom(...VERDICTS), fc.boolean(), (verdict, lower) => {
        expect(parseVerdict(lower ? verdict.toLowerCase() : verdict)).toBe(verdict);
      }),
    );
  });

  it("time parser reads back any whole number of milliseconds", () => {
    fc.assert(
      fc.property(fc.nat(10_000_000), (ms) => {
        expect(parseTimeMs(`${ms}ms`)).toBe(ms);
        expect(parseTimeMs(`${ms}`)).toBe(ms);
        expect(parseTimeMs(`${ms / 1000}s`)).toBe(ms);
      }),
    );
  });

  it("memory parser reads back any whole number of megabytes and kilobytes", () => {
    fc.assert(
      fc.property(fc.nat(100_000), (n) => {
        expect(parseMemoryKb(`${n}kb`)).toBe(n);
        expect(parseMemoryKb(`${n}mb`)).toBe(n * 1024);
      }),
    );
  });

  it("submission parser reads any numeric id as itself", () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 2 ** 40 }), (id) => {
        expect(parseSubmissionRef(String(id))).toBe(String(id));
      }),
    );
  });
});
