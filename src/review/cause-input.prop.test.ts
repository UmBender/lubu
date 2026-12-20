import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { CAUSE_CODES } from "../store/schema.ts";
import { loadTaxonomy } from "../taxonomy/load.ts";
import { listCauseOptions, resolveCauseInput } from "./cause-input.ts";

const TAXONOMY = loadTaxonomy();
const ACTIVE_OPTIONS = listCauseOptions(TAXONOMY);
const ACTIVE_PITFALLS = ACTIVE_OPTIONS.filter((id) => id.startsWith("pit-"));
const STRIPPED_PITFALLS = ACTIVE_PITFALLS.map((id) => id.slice("pit-".length));

function matchingCandidates(prefix: string): string[] {
  return ACTIVE_OPTIONS.filter((id) => {
    if (id.startsWith(prefix)) return true;
    return id.startsWith("pit-") && id.slice("pit-".length).startsWith(prefix);
  });
}

describe("cause input properties", () => {
  it("resolveCauseInput round trips every code, pitfall id and stripped id", () => {
    const exact = fc.oneof(
      fc.constantFrom(...CAUSE_CODES),
      fc.constantFrom(...ACTIVE_PITFALLS),
      fc.constantFrom(...STRIPPED_PITFALLS),
    );
    fc.assert(
      fc.property(exact, (input) => {
        const result = resolveCauseInput(input, TAXONOMY);

        expect(result.ok).toBe(true);
        if (!result.ok) return;
        const expected =
          (CAUSE_CODES as readonly string[]).includes(input) || input.startsWith("pit-")
            ? input
            : `pit-${input}`;
        expect(result.id).toBe(expected);
        expect(result.cause.nodeId ?? result.cause.code).toBe(expected);
      }),
    );
  });

  it("resolveCauseInput accepts a prefix only when a single active cause matches", () => {
    const allLabels = [...CAUSE_CODES, ...ACTIVE_PITFALLS, ...STRIPPED_PITFALLS];
    const prefix = fc
      .oneof(
        fc.string({ minLength: 1, maxLength: 12 }),
        fc
          .constantFrom(...allLabels)
          .chain((label) =>
            fc.integer({ min: 1, max: label.length }).map((len) => label.slice(0, len)),
          ),
      )
      .filter((s) => s.trim() === s && s.length > 0);

    fc.assert(
      fc.property(prefix, (input) => {
        const result = resolveCauseInput(input, TAXONOMY);
        const matches = matchingCandidates(input);
        const isExact = allLabels.includes(input);

        if (isExact) {
          expect(result.ok).toBe(true);
        } else if (matches.length === 1) {
          expect(result.ok).toBe(true);
          if (result.ok) expect(result.id).toBe(matches[0]);
        } else if (matches.length > 1) {
          expect(result).toMatchObject({ ok: false, kind: "ambiguous", matches });
        } else {
          expect(result).toMatchObject({ ok: false, kind: "invalid" });
        }
      }),
    );
  });
});
