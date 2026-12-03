import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { cpp } from "./fixtures/comp-repo.ts";
import { ROOT, read } from "./source-files.ts";

const pkg = JSON.parse(read("package.json")) as { bin: { lubu: string } };
const dirs: string[] = [];

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe("lubu capture binary", () => {
  it("lubu capture binary records a contest with its submissions", () => {
    const home = mkdtempSync(join(tmpdir(), "lubu-capture-bin-"));
    dirs.push(home);
    const folder = join(home, "comp", "contest", "189");
    mkdirSync(folder, { recursive: true });
    writeFileSync(join(folder, "a.cpp"), cpp("a"));
    const lubu = (...args: string[]) =>
      execFileSync(process.execPath, [join(ROOT, pkg.bin.lubu), ...args], {
        cwd: folder,
        env: { PATH: process.env["PATH"] ?? "", HOME: home, LUBU_HOME: join(home, "data") },
        encoding: "utf8",
      });

    lubu("contest", "start", "cf:2154");
    const recorded = lubu("submit", "a.cpp", "wa", "-t", "2");
    lubu("contest", "stop");
    const log = lubu("log");

    expect(recorded).toContain("recorded #1: WA cf:2154A");
    expect(log).toContain("cf:2154A");
    expect(log).toContain("test 2");
    expect(log).toContain("contest cf:2154");
  }, 60_000);
});
