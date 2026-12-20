import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { configPath } from "../src/store/config.ts";
import { migrateToLatest, openDatabase } from "../src/store/db.ts";
import { ROOT, read } from "./source-files.ts";

const pkg = JSON.parse(read("package.json")) as { bin: { lubu: string } };
const dirs: string[] = [];

function tempDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  dirs.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe("lubu vault export --notes CLI", () => {
  it("lubu vault export --notes updates technique notes through the real binary", async () => {
    // Arrange
    const home = tempDir("lubu-cli-notes-home-");
    const vault = tempDir("lubu-cli-notes-vault-");
    mkdirSync(join(vault, "Notas/Técnicas"), { recursive: true });
    const note = join(vault, "Notas/Técnicas/Dijkstra.md");
    const original = "---\nlubu: [dijkstra]\n---\n# Dijkstra\n\nMinha explicação.\n";
    writeFileSync(note, original);
    writeFileSync(configPath(home), `notes: ${vault}\n`);

    const db = openDatabase(join(home, "lubu.db"));
    await migrateToLatest(db);
    await db
      .insertInto("skill_estimate")
      .values({
        node_id: "dijkstra",
        model_version: 1,
        computed_at: "2026-12-15T00:00:00.000Z",
        value: 1620,
        uncertainty: 90,
        evidence_count: 4,
        taxonomy_version: 1,
      })
      .execute();
    await db.destroy();

    const bin = join(ROOT, pkg.bin.lubu);

    // Act
    const out = execFileSync(process.execPath, [bin, "vault", "export", "--notes"], {
      cwd: home,
      env: { ...process.env, LUBU_HOME: home },
      encoding: "utf8",
    });

    // Assert
    expect(out).toContain("changed  Notas/Técnicas/Dijkstra.md");
    expect(out).toContain("notes: 1 changed, 0 unchanged");
    const updated = readFileSync(note, "utf8");
    expect(updated.startsWith(original)).toBe(true);
    expect(updated).toContain("<!-- lubu:start -->");
    expect(updated).toContain("### Dijkstra (`dijkstra`)");
    expect(updated).toContain("1620 ± 90 (4 problemas, em 2026-12-15)");
    expect(updated).toContain("<!-- lubu:end -->");
  });
});
