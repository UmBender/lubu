import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { storeCode } from "../src/store/code-store.ts";
import { migrateToLatest, openDatabase } from "../src/store/db.ts";
import { seedAttempt } from "./fixtures/capture.ts";
import { ROOT, read } from "./source-files.ts";

const pkg = JSON.parse(read("package.json")) as { bin: { lubu: string } };
const dirs: string[] = [];

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe("lubu eval binary", () => {
  it("lubu eval binary without bwrap warns and goes on to the agent", async () => {
    // Arrange
    const home = mkdtempSync(join(tmpdir(), "lubu-eval-bin-"));
    dirs.push(home);
    const data = join(home, "data");
    const comp = join(home, "comp");
    mkdirSync(data);
    mkdirSync(comp);
    const db = openDatabase(join(data, "lubu.db"));
    await migrateToLatest(db);
    const stored = storeCode(data, Buffer.from("int main(){}\n"), "cpp");
    const id = await seedAttempt(db, { problem: "cf:2293B", verdict: "WA", sha: stored.sha256 });
    await db.destroy();

    // Act: neither executable exists, so nothing real can run.
    const result = spawnSync(
      process.execPath,
      [join(ROOT, pkg.bin.lubu), "eval", String(id), "--path", comp],
      {
        cwd: comp,
        env: {
          PATH: process.env["PATH"] ?? "",
          HOME: home,
          LUBU_HOME: data,
          LUBU_BWRAP_BIN: "/nonexistent/lubu-bwrap",
          LUBU_AGY_BIN: "/nonexistent/lubu-agent",
        },
        encoding: "utf8",
      },
    );

    // Assert
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain("warning: local check skipped");
    expect(result.stderr).toContain("/nonexistent/lubu-bwrap");
    expect(result.stderr).toContain("/nonexistent/lubu-agent");
  }, 60_000);

  it("lubu eval --stress binary without bwrap fails before the agent", async () => {
    // Arrange
    const home = mkdtempSync(join(tmpdir(), "lubu-stress-bin-"));
    dirs.push(home);
    const data = join(home, "data");
    const comp = join(home, "comp");
    mkdirSync(data);
    mkdirSync(comp);
    const db = openDatabase(join(data, "lubu.db"));
    await migrateToLatest(db);
    const stored = storeCode(data, Buffer.from("int main(){}\n"), "cpp");
    // A local problem has no statement to fetch, so nothing can reach a judge.
    const id = await seedAttempt(db, { problem: "local:x", verdict: "WA", sha: stored.sha256 });
    await db.destroy();

    // Act
    const result = spawnSync(
      process.execPath,
      [join(ROOT, pkg.bin.lubu), "eval", String(id), "--stress", "--path", comp],
      {
        cwd: comp,
        env: {
          PATH: process.env["PATH"] ?? "",
          HOME: home,
          LUBU_HOME: data,
          LUBU_BWRAP_BIN: "/nonexistent/lubu-bwrap",
          LUBU_AGY_BIN: "/nonexistent/lubu-agent",
        },
        encoding: "utf8",
      },
    );

    // Assert
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain("--stress needs the sandbox");
    expect(result.stderr).toContain("/nonexistent/lubu-bwrap");
    expect(result.stderr).not.toContain("/nonexistent/lubu-agent");
  }, 60_000);
});
