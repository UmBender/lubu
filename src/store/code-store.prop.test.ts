import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { codePath, sha256Hex } from "./code-store.ts";

const ext = fc.constantFrom("cpp", "py", "kt");

describe("code store properties", () => {
  it("code path depends only on the content and the extension", () => {
    fc.assert(
      fc.property(fc.uint8Array(), fc.uint8Array(), ext, (a, b, e) => {
        // Act
        const pathA = codePath(sha256Hex(a), e);
        const again = codePath(sha256Hex(Uint8Array.from(a)), e);
        const pathB = codePath(sha256Hex(b), e);

        // Assert
        expect(again).toBe(pathA);
        expect(pathA).toMatch(/^code\/([0-9a-f]{2})\/\1[0-9a-f]{62}\.(cpp|py|kt)$/);
        expect(pathB === pathA).toBe(Buffer.from(a).equals(Buffer.from(b)));
      }),
    );
  });
});
