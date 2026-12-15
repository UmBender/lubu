import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { outputDiff } from "./samples.ts";

const line = fc.stringMatching(/^[a-z0-9 -]{0,6}$/);
const lines = fc.array(line, { maxLength: 6 });
const blank = fc.stringMatching(/^[ \t\r]{0,3}$/);

/** The lines a checker sees: no trailing spaces, no blank lines at the end. */
function trimmed(text: string[]): string[] {
  const out = text.map((l) => l.trimEnd());
  while (out.at(-1) === "") out.pop();
  return out;
}

describe("output comparison properties", () => {
  it("output comparison ignores trailing whitespace and blank lines at the end", () => {
    fc.assert(
      fc.property(
        lines,
        fc.array(blank, { minLength: 6, maxLength: 6 }),
        fc.array(blank),
        (text, pads, tail) => {
          const padded = [...text.map((l, i) => l + (pads[i] ?? "")), ...tail].join("\n");
          expect(outputDiff(text.join("\n"), padded)).toBeNull();
          expect(outputDiff(padded, text.join("\n"))).toBeNull();
        },
      ),
    );
  });

  it("output comparison reports a difference exactly when the trimmed lines differ", () => {
    fc.assert(
      fc.property(lines, lines, (a, b) => {
        const same = JSON.stringify(trimmed(a)) === JSON.stringify(trimmed(b));
        expect(outputDiff(a.join("\n"), b.join("\n")) === null).toBe(same);
      }),
    );
  });
});
