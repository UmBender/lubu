import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { inputHash, truncateUtf8, type ProblemInput } from "./input.ts";

const INPUT: fc.Arbitrary<ProblemInput> = fc.record({
  problemId: fc.string({ minLength: 1 }),
  site: fc.constantFrom("cf", "atcoder", "cses", "gempro", "local"),
  title: fc.option(fc.string(), { nil: null }),
  contest: fc.option(fc.string(), { nil: null }),
  idx: fc.option(fc.string(), { nil: null }),
  tags: fc.uniqueArray(fc.string()),
  language: fc.option(fc.string(), { nil: null }),
  code: fc.option(fc.string(), { nil: null }),
  statement: fc.option(fc.string(), { nil: null }),
});

describe("classify input properties", () => {
  it("input hash is stable and ignores the order of the tags", () => {
    fc.assert(
      fc.property(INPUT, (input) => {
        const shuffled = { ...input, tags: [...input.tags].reverse() };
        expect(inputHash(input)).toBe(inputHash({ ...input }));
        expect(inputHash(shuffled)).toBe(inputHash(input));
      }),
    );
  });

  it("input hash changes when the code changes", () => {
    fc.assert(
      fc.property(INPUT, fc.string(), (input, extra) => {
        const other = { ...input, code: `${input.code ?? ""}${extra}!` };
        expect(inputHash(other)).not.toBe(inputHash(input));
      }),
    );
  });

  it("truncating keeps a utf-8 prefix within the limit", () => {
    fc.assert(
      fc.property(
        fc.string({ unit: "grapheme" }),
        fc.integer({ min: 0, max: 64 }),
        (text, limit) => {
          const cut = truncateUtf8(text, limit);
          expect(Buffer.byteLength(cut.text)).toBeLessThanOrEqual(limit);
          expect(text.startsWith(cut.text)).toBe(true);
          expect(cut.truncated).toBe(Buffer.byteLength(text) > limit);
        },
      ),
    );
  });
});
