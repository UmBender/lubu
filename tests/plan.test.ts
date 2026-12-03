import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { migrateToLatest, openDatabase } from "../src/store/db.ts";
import { ROOT, read } from "./source-files.ts";

const pkg = JSON.parse(read("package.json")) as { bin: { lubu: string } };
const dirs: string[] = [];

function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "lubu-plan-cli-"));
  dirs.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe("lubu plan binary", () => {
  it("lubu plan binary runs end to end in a temporary data folder", async () => {
    // Arrange
    const home = tempDir();
    const bin = join(ROOT, pkg.bin.lubu);
    const db = openDatabase(join(home, "lubu.db"));
    await migrateToLatest(db);
    await db
      .insertInto("catalog_problem")
      .values({
        site: "cf",
        code: "2000C",
        contest_id: "cf:2000",
        idx: "C",
        name: "Sample Task",
        rating: 1600,
        solved_count: 4000,
        category: null,
        tags_json: JSON.stringify(["dp"]),
        updated_at: "2026-11-26T00:00:00.000Z",
      })
      .execute();
    await db.destroy();

    const env = { ...process.env, LUBU_HOME: home };

    // Act
    const dry = execFileSync(process.execPath, [bin, "plan", "--dry-run", "--report"], {
      cwd: home,
      env,
      encoding: "utf8",
    });
    const created = execFileSync(process.execPath, [bin, "plan", "--new"], {
      cwd: home,
      env,
      encoding: "utf8",
    });
    const pending = execFileSync(process.execPath, [bin, "plan"], {
      cwd: home,
      env,
      encoding: "utf8",
    });

    // Assert
    expect(dry).toContain("study plan v2");
    expect(dry).toContain("dry run: nothing was written");
    expect(dry).toContain("cf:2000C");
    expect(created).toContain("#1 [new-problem] cf:2000C");
    expect(pending).toContain("#1 [new-problem] cf:2000C");
  }, 60_000); // three cold starts of the binary pass 20s on a loaded machine
});
