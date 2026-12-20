import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { BLOCK_END_MARKER, BLOCK_START_MARKER, spliceLubuBlock } from "./block.ts";

const eolArb = fc.constantFrom("\n", "\r\n");
const bomArb = fc.constantFrom("", "\uFEFF");
const trailingArb = fc.boolean();

const safeLineArb = fc.oneof(
  fc.string({ maxLength: 40 }).filter((s) => !s.includes("\n") && !s.includes("\r")),
  fc.constant(`inline \`${BLOCK_START_MARKER}\` example`),
  fc.constant(`inline \`${BLOCK_END_MARKER}\` example`),
  fc.constant(`prefix ${BLOCK_START_MARKER}`),
  fc.constant(`${BLOCK_END_MARKER} suffix`),
);

const fencedBlockWithFakeMarkersArb = fc
  .record({
    fence: fc.constantFrom("```", "````", "~~~", "~~~~"),
    info: fc.constantFrom("", "md", "markdown"),
    body: fc.array(
      fc.oneof(
        safeLineArb,
        fc.constant(BLOCK_START_MARKER),
        fc.constant(BLOCK_END_MARKER),
        fc.constant(`  ${BLOCK_START_MARKER}  `),
      ),
      { minLength: 1, maxLength: 4 },
    ),
  })
  .map(({ fence, info, body }) => [`${fence}${info}`, ...body, fence]);

const blockLineArb = fc
  .string({ maxLength: 30 })
  .filter(
    (s) =>
      !s.includes("\n") &&
      !s.includes("\r") &&
      s.trim() !== BLOCK_START_MARKER &&
      s.trim() !== BLOCK_END_MARKER &&
      !/^ {0,3}(`{3,}|~{3,})/.test(s),
  );

/** Arbitrary outside text that contains no real markers, frontmatter fences or code fences. */
const cleanOutsideLinesArb = fc.array(
  safeLineArb.filter(
    (line) =>
      line.trim() !== BLOCK_START_MARKER &&
      line.trim() !== BLOCK_END_MARKER &&
      line.trimEnd() !== "---" &&
      !/^ {0,3}(`{3,}|~{3,})/.test(line),
  ),
  { maxLength: 8 },
);

const arbitraryTextArb = fc
  .record({
    bom: bomArb,
    eol: eolArb,
    trailing: trailingArb,
    parts: fc.array(
      fc.oneof(
        safeLineArb.map((l) => [l]),
        fencedBlockWithFakeMarkersArb,
        fc.constant([BLOCK_START_MARKER]),
        fc.constant([BLOCK_END_MARKER]),
      ),
      { maxLength: 8 },
    ),
  })
  .map(({ bom, eol, trailing, parts }) => {
    const lines = parts.flat();
    return bom + lines.join(eol) + (trailing && lines.length > 0 ? eol : "");
  });

describe("note block properties", () => {
  it("applying spliceLubuBlock twice produces identical bytes", () => {
    fc.assert(
      fc.property(arbitraryTextArb, fc.array(blockLineArb, { maxLength: 6 }), (text, body) => {
        const first = spliceLubuBlock(text, body);
        if (!first.ok) {
          // Refused notes stay untouched, so re-running refuses identically.
          const again = spliceLubuBlock(text, body);
          expect(again).toEqual(first);
          return;
        }
        const second = spliceLubuBlock(first.text, body);
        expect(second).toEqual({ ok: true, text: first.text });
      }),
    );
  });

  it("for any text outside markers including fake markers in fenced code, outside bytes never change", () => {
    fc.assert(
      fc.property(
        fc.record({
          bom: bomArb,
          eol: eolArb,
          trailing: trailingArb,
          beforeLines: cleanOutsideLinesArb,
          afterLines: cleanOutsideLinesArb,
          oldInside: cleanOutsideLinesArb,
          newInside: fc.array(blockLineArb, { maxLength: 6 }),
          startPadLeft: fc.constantFrom("", " ", "  ", "\t"),
          startPadRight: fc.constantFrom("", " ", "\t"),
          endPadLeft: fc.constantFrom("", " ", "  "),
          endPadRight: fc.constantFrom("", " ", "\t"),
          hasMarkers: fc.boolean(),
          hasFrontmatter: fc.boolean(),
          injectFencedFake: fc.boolean(),
          fencedFake: fencedBlockWithFakeMarkersArb,
        }),
        ({
          bom,
          eol,
          trailing,
          beforeLines,
          afterLines,
          oldInside,
          newInside,
          startPadLeft,
          startPadRight,
          endPadLeft,
          endPadRight,
          hasMarkers,
          hasFrontmatter,
          injectFencedFake,
          fencedFake,
        }) => {
          const fmLines = hasFrontmatter ? ["---", "lubu: [dijkstra]", "---"] : [];
          const prefixLines = injectFencedFake
            ? [...fmLines, ...beforeLines, ...fencedFake]
            : [...fmLines, ...beforeLines];
          if (hasMarkers) {
            const startLine = `${startPadLeft}${BLOCK_START_MARKER}${startPadRight}`;
            const endLine = `${endPadLeft}${BLOCK_END_MARKER}${endPadRight}`;
            const before =
              bom + (prefixLines.length > 0 ? prefixLines.join(eol) + eol : "") + startLine + eol;
            const middle = oldInside.length > 0 ? oldInside.join(eol) + eol : "";
            const after =
              endLine +
              (afterLines.length > 0 ? eol + afterLines.join(eol) : "") +
              (trailing ? eol : "");
            const original = before + middle + after;

            const result = spliceLubuBlock(original, newInside);
            if (!result.ok) {
              // Refusal leaves the file untouched (consistent with AC-3).
              expect(injectFencedFake).toBe(true);
              return;
            }
            expect(result.text.startsWith(before)).toBe(true);
            expect(result.text.endsWith(after)).toBe(true);
            expect(result.text.slice(before.length, result.text.length - after.length)).toBe(
              newInside.length === 0 ? "" : newInside.join(eol) + eol,
            );
            return;
          }

          const allLines = [...prefixLines, ...afterLines];
          const original = bom + allLines.join(eol) + (trailing && allLines.length > 0 ? eol : "");
          const result = spliceLubuBlock(original, newInside);
          if (!result.ok) {
            expect(injectFencedFake).toBe(true);
            return;
          }
          // Appending preserves the entire original note byte-for-byte as prefix.
          expect(result.text.startsWith(original)).toBe(true);
          expect(result.text.endsWith("\n")).toBe(original.endsWith("\n"));
          if (original.includes(eol)) {
            expect(result.text.endsWith(eol)).toBe(original.endsWith(eol));
          }
        },
      ),
    );
  });
});
