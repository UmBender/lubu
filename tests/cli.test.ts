import { execFileSync } from "node:child_process";
import { mkdtempSync, readlinkSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { ROOT, read } from "./source-files.ts";

const pkg = JSON.parse(read("package.json")) as { version: string; bin: { lubu: string } };
const dirs: string[] = [];

function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "lubu-test-"));
  dirs.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe("lubu command", () => {
  it("bin entry run from another folder prints the package version", () => {
    // Arrange
    const bin = join(ROOT, pkg.bin.lubu);

    // Act
    const out = execFileSync(process.execPath, [bin, "--version"], {
      cwd: tempDir(),
      encoding: "utf8",
    });

    // Assert
    expect(out).toBe(`${pkg.version}\n`);
  });

  it("install cli links lubu in the bin dir and is idempotent", () => {
    // Arrange
    const binDir = tempDir();
    const env = { ...process.env, LUBU_BIN_DIR: binDir };
    const script = join(ROOT, "scripts", "install-cli.js");

    // Act
    execFileSync(process.execPath, [script], { env, encoding: "utf8" });
    const second = execFileSync(process.execPath, [script], { env, encoding: "utf8" });
    const viaLink = execFileSync(join(binDir, "lubu"), ["--version"], { encoding: "utf8" });

    // Assert
    expect(readlinkSync(join(binDir, "lubu"))).toBe(join(ROOT, "bin", "lubu.js"));
    expect(second).toContain("already linked");
    expect(viaLink).toBe(`${pkg.version}\n`);
  });
});
