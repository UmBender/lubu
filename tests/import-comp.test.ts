import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { parse, stringify } from "yaml";
import { MASS_COMMIT_SUBJECT, createCompFixture, hermeticGitEnv } from "./fixtures/comp-repo.ts";
import { ROOT } from "./source-files.ts";

const dirs: string[] = [];

function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "lubu-e2e-"));
  dirs.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe("lubu import comp", () => {
  it("lubu import comp run twice from another folder adds nothing the second time", () => {
    // Arrange: the real rules plus the fixture's mass commit, data in ./.lubu
    const repo = tempDir();
    const cwd = tempDir();
    const { massCommit } = createCompFixture(repo);
    const rules = parse(readFileSync(join(ROOT, "data", "comp-import.yaml"), "utf8")) as {
      exclude: unknown[];
    };
    rules.exclude.push({
      commit: massCommit,
      subject: MASS_COMMIT_SUBJECT,
      reason: "fixture mass commit",
    });
    const rulesFile = join(cwd, "rules.yaml");
    writeFileSync(rulesFile, stringify(rules));
    const bin = join(ROOT, "bin", "lubu.js");
    const args = [bin, "import", "comp", "--path", repo, "--rules", rulesFile];
    const env = { ...hermeticGitEnv(), LUBU_HOME: ".lubu" };

    // Act
    const first = execFileSync(process.execPath, args, { cwd, env, encoding: "utf8" });
    const second = execFileSync(process.execPath, args, { cwd, env, encoding: "utf8" });

    // Assert
    expect(first).toContain(
      "solutions: 28 imported (28 new, 0 unchanged, 0 moved, 0 already present)",
    );
    expect(second).toContain(
      "solutions: 28 imported (0 new, 28 unchanged, 0 moved, 0 already present)",
    );
    expect(existsSync(join(cwd, ".lubu", "lubu.db"))).toBe(true);
  });
});
