import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { classifyPath } from "./layout.ts";

const number = fc.integer({ min: 1, max: 999 }).map(String);
const letter = fc.tuple(
  fc.stringMatching(/^[a-z]$/),
  fc.option(fc.stringMatching(/^[1-9]$/), { nil: "" }),
);
const ext = fc.constantFrom("cpp", "py", "kt");

describe("layout properties", () => {
  it("any generated contest or question path classifies to its unit and letter", () => {
    const cases = fc.oneof(
      fc.tuple(number, letter, ext).map(([n, [l, d], e]) => ({
        path: `contest/${n}/${l}${d}.${e}`,
        expected: {
          layout: "L1",
          unit: `contest/${n}`,
          letter: `${l}${d}`.toUpperCase(),
          shape: 0,
        },
      })),
      fc.tuple(number, letter, ext).map(([n, [l, d], e]) => ({
        path: `contest/${n}/${l}${d}/main.${e}`,
        expected: {
          layout: "L2",
          unit: `contest/${n}`,
          letter: `${l}${d}`.toUpperCase(),
          shape: 0,
        },
      })),
      fc
        .tuple(fc.constantFrom("virtual", "speed", "group"), number, letter, ext)
        .map(([kind, n, [l, d], e]) => ({
          path: `contest/${kind}/${n}/${l}${d}.${e}`,
          expected: {
            layout: "L3",
            unit: `contest/${kind}/${n}`,
            letter: `${l}${d}`.toUpperCase(),
            shape: 0,
          },
        })),
      fc.tuple(fc.stringMatching(/^[a-z0-9_-]{1,20}$/), ext).map(([name, e]) => ({
        path: `questions/${name}/main.${e}`,
        expected: { layout: "L4", unit: `questions/${name}`, letter: null, shape: 0 },
      })),
    );

    fc.assert(
      fc.property(cases, ({ path, expected }) => {
        // Act
        const c = classifyPath(path);

        // Assert
        expect(c && { layout: c.layout, unit: c.unit, letter: c.letter, shape: c.shape }).toEqual(
          expected,
        );
      }),
    );
  });
});
