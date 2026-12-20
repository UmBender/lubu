import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  symlinkSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { previewVaultFile, writeVaultFile } from "./write.ts";

const dirs: string[] = [];

function tempDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  dirs.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe("writeVaultFile", () => {
  it("writeVaultFile creates, leaves unchanged without touching mtime, and updates atomically", () => {
    // Arrange
    const vault = tempDir("lubu-write-vault-");
    const rel = "Análises/cf/2293B.md";
    const full = join(vault, rel);

    // Act: create
    const created = writeVaultFile(vault, rel, "# Hello\n", ["Análises"]);

    // Assert: created, no temp file left behind
    expect(created).toBe("created");
    expect(readFileSync(full, "utf8")).toBe("# Hello\n");
    expect(readdirSync(join(vault, "Análises/cf"))).toEqual(["2293B.md"]);

    // Arrange: pin an older mtime
    const past = new Date(Date.UTC(2020, 0, 2));
    utimesSync(full, past, past);
    const beforeMtime = statSync(full).mtimeMs;

    // Act: same content
    const unchanged = writeVaultFile(vault, rel, "# Hello\n", ["Análises"]);

    // Assert: untouched
    expect(unchanged).toBe("unchanged");
    expect(statSync(full).mtimeMs).toBe(beforeMtime);
    expect(readdirSync(join(vault, "Análises/cf"))).toEqual(["2293B.md"]);

    // Act: changed content
    chmodSync(full, 0o600);
    const changed = writeVaultFile(vault, rel, "# Updated\n", ["Análises"]);

    // Assert: updated, mode preserved, no temp file left behind
    expect(changed).toBe("changed");
    expect(readFileSync(full, "utf8")).toBe("# Updated\n");
    expect(statSync(full).mode & 0o777).toBe(0o600);
    expect(readdirSync(join(vault, "Análises/cf"))).toEqual(["2293B.md"]);
  });

  it("writeVaultFile refuses absolute paths, dot-dot, backslashes, and folders outside allowed", () => {
    // Arrange
    const vault = tempDir("lubu-write-vault-");
    const cases = [
      "",
      "/etc/passwd",
      "Análises",
      "Análises/",
      "Análises/../Notas/x.md",
      "Análises/./cf/1A.md",
      "Análises//cf/1A.md",
      "Análises\\cf\\1A.md",
      "Análises/cf/1A\0.md",
      "Notas/Dijkstra.md",
      "Propostas/2026-12-20.md",
      "root.md",
    ];

    // Act and Assert
    for (const rel of cases) {
      expect(() => writeVaultFile(vault, rel, "x", ["Análises"]), rel).toThrow();
    }
    expect(readdirSync(vault)).toEqual([]);
  });

  it("writeVaultFile accepts NFC-equivalent allowed folder names", () => {
    // Arrange
    const vault = tempDir("lubu-write-vault-");
    const nfd = "Ana\u0301lises/cf/1A.md";

    // Act
    const result = writeVaultFile(vault, nfd, "ok\n", ["Análises"]);

    // Assert
    expect(result).toBe("created");
    expect(readFileSync(join(vault, "Análises/cf/1A.md"), "utf8")).toBe("ok\n");
  });

  it("writeVaultFile refuses symlinks escaping the vault and broken symlinks", () => {
    // Arrange
    const vault = tempDir("lubu-write-vault-");
    const outside = tempDir("lubu-write-outside-");
    mkdirSync(join(vault, "Análises/cf"), { recursive: true });
    symlinkSync(outside, join(vault, "Análises/escape"));
    const outsideFile = join(outside, "target.md");
    writeFileSync(outsideFile, "original\n");
    symlinkSync(outsideFile, join(vault, "Análises/cf/link.md"));
    symlinkSync(join(outside, "missing.md"), join(vault, "Análises/cf/broken.md"));

    // Act and Assert
    expect(() => writeVaultFile(vault, "Análises/escape/evil.md", "boom\n", ["Análises"])).toThrow(
      /symlink|outside|escap/i,
    );
    expect(() => writeVaultFile(vault, "Análises/cf/link.md", "boom\n", ["Análises"])).toThrow(
      /symlink|outside|escap/i,
    );
    expect(() => writeVaultFile(vault, "Análises/cf/broken.md", "boom\n", ["Análises"])).toThrow(
      /symlink|broken|outside|escap/i,
    );
    expect(readFileSync(outsideFile, "utf8")).toBe("original\n");
    expect(existsSync(join(outside, "evil.md"))).toBe(false);
  });

  it("writeVaultFile fails when the vault folder is missing or target is a directory", () => {
    // Arrange
    const parent = tempDir("lubu-write-parent-");
    const missing = join(parent, "missing");
    const fileAsVault = join(parent, "not-a-dir");
    writeFileSync(fileAsVault, "hi");
    const vault = tempDir("lubu-write-vault-");
    mkdirSync(join(vault, "Análises/cf/dir.md"), { recursive: true });

    // Act and Assert
    expect(() => writeVaultFile(missing, "Análises/cf/1A.md", "x", ["Análises"])).toThrow(
      /not found/i,
    );
    expect(() => writeVaultFile(fileAsVault, "Análises/cf/1A.md", "x", ["Análises"])).toThrow(
      /not a folder/i,
    );
    expect(() => writeVaultFile(vault, "Análises/cf/dir.md", "x", ["Análises"])).toThrow(
      /not a file|directory/i,
    );
  });

  it("writeVaultFile leaves no temp file behind when write fails on a read-only folder", () => {
    // Arrange
    const vault = tempDir("lubu-write-vault-");
    const dir = join(vault, "Análises/cf");
    mkdirSync(dir, { recursive: true });
    chmodSync(dir, 0o555);

    try {
      // Act and Assert (only if running non-root where chmod is enforced)
      if (process.getuid?.() !== 0) {
        expect(() => writeVaultFile(vault, "Análises/cf/1A.md", "x", ["Análises"])).toThrow();
        expect(readdirSync(dir)).toEqual([]);
      }
    } finally {
      chmodSync(dir, 0o755);
    }
  });
});

describe("previewVaultFile", () => {
  it("previewVaultFile reports created, changed and unchanged without writing", () => {
    // Arrange
    const vault = tempDir("lubu-preview-vault-");
    const rel = "Análises/cf/1A.md";

    // Act and Assert: missing file
    expect(previewVaultFile(vault, rel, "one\n", ["Análises"])).toBe("created");
    expect(existsSync(join(vault, "Análises"))).toBe(false);

    // Arrange: write it
    writeVaultFile(vault, rel, "one\n", ["Análises"]);

    // Act and Assert: identical and different
    expect(previewVaultFile(vault, rel, "one\n", ["Análises"])).toBe("unchanged");
    expect(previewVaultFile(vault, rel, "two\n", ["Análises"])).toBe("changed");
    expect(readFileSync(join(vault, rel), "utf8")).toBe("one\n");
  });

  it("previewVaultFile enforces the same path and symlink checks as writeVaultFile", () => {
    // Arrange
    const vault = tempDir("lubu-preview-vault-");
    const outside = tempDir("lubu-preview-outside-");
    mkdirSync(join(vault, "Análises"), { recursive: true });
    symlinkSync(outside, join(vault, "Análises/escape"));

    // Act and Assert
    expect(() => previewVaultFile(vault, "../x.md", "a", ["Análises"])).toThrow();
    expect(() => previewVaultFile(vault, "Análises/escape/x.md", "a", ["Análises"])).toThrow(
      /symlink|outside|escap/i,
    );
  });
});
