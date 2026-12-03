import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { hermeticGitEnv } from "./fixtures/comp-repo.ts";
import { createPendingComp, git, state } from "./fixtures/pending-comp.ts";
import { ROOT, read } from "./source-files.ts";

const pkg = JSON.parse(read("package.json")) as { bin: { lubu: string } };
const dirs: string[] = [];

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe("lubu commit binary", () => {
  it("lubu commit binary previews and then commits a question", () => {
    const dir = mkdtempSync(join(tmpdir(), "lubu-commit-bin-"));
    const home = mkdtempSync(join(tmpdir(), "lubu-commit-bin-data-"));
    dirs.push(dir, home);
    createPendingComp(dir);
    const before = state(dir);
    const lubu = (...args: string[]) =>
      execFileSync(
        process.execPath,
        [
          join(ROOT, pkg.bin.lubu),
          "commit",
          "--path",
          dir,
          "questions/mail_delivery",
          "--site",
          "cses",
          ...args,
        ],
        { cwd: dir, env: { ...hermeticGitEnv(), LUBU_HOME: home }, encoding: "utf8" },
      );

    const dry = lubu("--dry-run", "--yes");
    expect(state(dir)).toEqual(before);
    lubu("--yes");

    expect(dry).toContain("dry run: nothing was written");
    expect(git(dir, "log", "-1", "--format=%s").trim()).toBe(
      "feat: add question mail delivery from cses",
    );
  }, 60_000);
});
