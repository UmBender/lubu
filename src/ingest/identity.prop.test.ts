import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { slugify } from "./identity.ts";

describe("identity properties", () => {
  it("slug is idempotent kebab-case ascii", () => {
    fc.assert(
      fc.property(fc.string({ unit: "grapheme", maxLength: 40 }), (text) => {
        // Act
        const slug = slugify(text);

        // Assert
        expect(slug).toMatch(/^(?:[a-z0-9]+(?:-[a-z0-9]+)*)?$/);
        expect(slugify(slug)).toBe(slug);
      }),
    );
  });
});
