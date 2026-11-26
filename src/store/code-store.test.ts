import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { codePath, sha256Hex, storeCode } from "./code-store.ts";

const dirs: string[] = [];

function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "lubu-code-"));
  dirs.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

const HELLO = new TextEncoder().encode("int main() {}\n");
// sha256 of the bytes above.
const HELLO_SHA = "bc8bb8e433bf65214540115414c821c904b2a30d60a3ac0424bf9b77a00024b7";

describe("code store", () => {
  it("code store writes the bytes under the hash path", () => {
    // Arrange
    const dir = tempDir();
    const sha = sha256Hex(HELLO);

    // Act
    const stored = storeCode(dir, HELLO, "cpp");

    // Assert
    expect(sha).toBe(HELLO_SHA);
    expect(stored).toEqual({
      sha256: sha,
      path: `code/${sha.slice(0, 2)}/${sha}.cpp`,
      created: true,
    });
    expect(readFileSync(join(dir, stored.path))).toEqual(Buffer.from(HELLO));
  });

  it("code store given the same content twice keeps one file", () => {
    // Arrange
    const dir = tempDir();

    // Act
    const first = storeCode(dir, HELLO, "cpp");
    const second = storeCode(dir, HELLO, "cpp");

    // Assert
    expect(second).toEqual({ ...first, created: false });
  });

  it("code store never overwrites an existing file", () => {
    // Arrange
    const dir = tempDir();
    const path = codePath(sha256Hex(HELLO), "py");
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), "already here");

    // Act
    const stored = storeCode(dir, HELLO, "py");

    // Assert
    expect(stored.created).toBe(false);
    expect(readFileSync(join(dir, path), "utf8")).toBe("already here");
  });

  it("code store given a bad extension throws", () => {
    // Arrange
    const dir = tempDir();

    // Act and Assert
    expect(() => storeCode(dir, HELLO, "../x")).toThrow(/extension/);
    expect(() => storeCode(dir, HELLO, "")).toThrow(/extension/);
    expect(() => codePath("not-a-hash", "cpp")).toThrow(/sha256/);
    expect(existsSync(join(dir, "code"))).toBe(false);
  });
});
