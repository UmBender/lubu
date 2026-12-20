import { appendFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { CommanderError } from "commander";
import { afterEach, describe, expect, it } from "vitest";
import { fixtureGet } from "../../tests/fixtures/judges.ts";
import type { AgentResult, AgentRunner } from "../agents/runner.ts";
import { fixedClock } from "../core/clock.ts";
import { configPath } from "../store/config.ts";
import { migrateToLatest, openDatabase } from "../store/db.ts";
import { buildProgram, type ProgramDeps } from "./program.ts";

const NOOP_RUNNER: AgentRunner = {
  agent: "agy",
  run<T>(): Promise<AgentResult<T>> {
    return Promise.resolve({ status: "invalid-output", raw: "", error: "unused" });
  },
};

const BASE: Omit<ProgramDeps, "env"> = {
  clock: fixedClock(Date.UTC(2026, 10, 26)),
  cwd: "/",
  judgeGet: fixtureGet(),
  sleep: () => Promise.resolve(),
  runner: NOOP_RUNNER,
};

const HANDLES = "handles:\n  codeforces: lubu-owner\n  atcoder: lubu-owner\n";
const note = (ids: string): string => `---\nlubu: ${ids}\n---\n# Nota\n`;

const dirs: string[] = [];

function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "lubu-notes-"));
  dirs.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function put(root: string, path: string, text: string): void {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), text);
}

async function run(
  args: string[],
  home: string,
  env: Record<string, string> = {},
): Promise<{ out: string; err: string; code: number }> {
  const io = { out: "", err: "" };
  const deps: ProgramDeps = { ...BASE, env: { LUBU_HOME: home, ...env } };
  const program = buildProgram({ out: (t) => (io.out += t), err: (t) => (io.err += t) }, deps);
  try {
    await program.parseAsync(args, { from: "user" });
    return { ...io, code: 0 };
  } catch (error) {
    if (!(error instanceof CommanderError)) throw error;
    return { ...io, code: error.exitCode };
  }
}

/** A data folder with the recorded Codeforces history, so the skill model has evidence. */
async function syncedHome(): Promise<string> {
  const home = tempDir();
  writeFileSync(configPath(home), HANDLES);
  const sync = await run(["sync", "judges", "--only", "codeforces,cses"], home);
  expect(sync.code).toBe(0);
  return home;
}

function vault(): string {
  const root = tempDir();
  put(root, "README.md", "# Vault\n\n```yaml\n---\nlubu: [math]\n---\n```\n");
  put(root, "Notas/Grafos.md", note("graphs"));
  put(root, "Notas/Técnicas/Dijkstra.md", note("[dijkstra, nope]"));
  put(root, "Notas/Paridade.md", note("idea-parity"));
  put(root, "Análises/cf/1A.md", note("math"));
  put(root, ".obsidian/x.md", note("math"));
  return root;
}

describe("lubu notes", () => {
  it("notes without the notes key explains how to configure it and exits non-zero", async () => {
    // Arrange
    const home = tempDir();

    // Act
    const result = await run(["notes"], home);

    // Assert
    expect(result.code).not.toBe(0);
    expect(result.err).toContain("notes: <folder>");
    expect(result.err).toContain(configPath(home));
    expect(result.out).toBe("");
  });

  it("notes given a missing folder exits non-zero naming it", async () => {
    // Arrange
    const home = tempDir();
    const missing = join(home, "nowhere");
    writeFileSync(configPath(home), `notes: ${missing}\n`);

    // Act
    const result = await run(["notes"], home);

    // Assert
    expect(result.code).not.toBe(0);
    expect(result.err).toContain(`notes folder not found: ${missing}`);
  });

  it("notes given a vault lists nodes and prints warnings on stderr", async () => {
    // Arrange
    const home = tempDir();
    const root = vault();
    writeFileSync(configPath(home), `notes: ${root}\n`);

    // Act
    const subjects = await run(["notes"], home);
    const ideas = await run(["notes", "--dimension", "idea"], home);

    // Assert
    expect(subjects.code).toBe(0);
    expect(subjects.out).toBe(
      [
        `notes ${root} · 3 linked notes`,
        "graphs  Notas/Grafos.md",
        "    dijkstra  Notas/Técnicas/Dijkstra.md",
        "",
      ].join("\n"),
    );
    expect(subjects.err).toBe(
      'warning: notes: Notas/Técnicas/Dijkstra.md: unknown taxonomy id "nope"\n',
    );
    expect(ideas.code).toBe(0);
    expect(ideas.out).toBe(`notes ${root} · 3 linked notes\nidea-parity  Notas/Paridade.md\n`);
  });

  it("notes given a tilde folder reads the vault under HOME", async () => {
    // Arrange
    const home = tempDir();
    const fakeHome = tempDir();
    put(fakeHome, "infos/vault/Dijkstra.md", note("dijkstra"));
    writeFileSync(configPath(home), "notes: ~/infos/vault\n");

    // Act
    const result = await run(["notes"], home, { HOME: fakeHome });

    // Assert
    expect(result.code).toBe(0);
    expect(result.out).toBe(
      `notes ${join(fakeHome, "infos/vault")} · 1 linked note\n    dijkstra  Dijkstra.md\n`,
    );
  });

  it("notes given an empty vault says no node has a note", async () => {
    // Arrange
    const home = tempDir();
    const root = tempDir();
    writeFileSync(configPath(home), `notes: ${root}\n`);

    // Act
    const result = await run(["notes", "--dimension", "pitfall"], home);

    // Assert
    expect(result.code).toBe(0);
    expect(result.out).toBe(
      `notes ${root} · 0 linked notes\nno pitfall node has a note: add lubu: [<id>] to the frontmatter of a note\n`,
    );
  });

  it("notes missing lists nodes with evidence and no note from the lowest estimate", async () => {
    // Arrange
    const home = await syncedHome();
    const root = tempDir();
    put(root, "Básico.md", note("basics"));
    put(root, "Teoria dos números.md", note("[number-theory]"));
    appendFileSync(configPath(home), `notes: ${root}\n`);

    // Act
    const all = await run(["notes", "--missing"], home);
    const strong = await run(["notes", "--missing", "--min-evidence", "2"], home);

    // Assert
    expect(all.code).toBe(0);
    expect(all.err).toBe("");
    const lines = all.out.trimEnd().split("\n");
    expect(lines[0]).toBe("nodes with evidence and no note (subject, min evidence 1): 8");
    const rows = lines
      .slice(1)
      .map((line) => /^(\S+) {2}(\d+) ± \d+ {2}\((\d+)\) {2}\S/.exec(line));
    expect(rows.every((row) => row !== null)).toBe(true);
    const ids = rows.map((row) => row![1]);
    expect([...ids].sort()).toEqual(
      [
        "binary-search",
        "brute-force",
        "combinatorics",
        "constructive",
        "implementation",
        "math",
        "sorting",
        "sorting-searching",
      ].sort(),
    );
    const values = rows.map((row) => Number(row![2]));
    expect(values).toEqual([...values].sort((a, b) => a - b));
    expect(all.out).toContain("\nmath  1574 ± 292  (3)  ");
    expect(strong.code).toBe(0);
    expect(strong.out.trimEnd().split("\n")[0]).toBe(
      "nodes with evidence and no note (subject, min evidence 2): 3",
    );
    expect(strong.out).not.toContain("implementation");
  });

  it("notes missing saves no snapshot", async () => {
    // Arrange
    const home = await syncedHome();
    appendFileSync(configPath(home), `notes: ${tempDir()}\n`);

    // Act
    const result = await run(["notes", "--missing"], home);
    const db = openDatabase(join(home, "lubu.db"));
    const rows = await db.selectFrom("skill_estimate").select("id").execute();
    await db.destroy();

    // Assert
    expect(result.code).toBe(0);
    expect(result.out).toContain("min evidence 1): 10");
    expect(rows).toEqual([]);
  });

  it("notes missing given the pitfall dimension exits non-zero", async () => {
    // Arrange
    const home = tempDir();
    writeFileSync(configPath(home), `notes: ${tempDir()}\n`);

    // Act
    const result = await run(["notes", "--missing", "--dimension", "pitfall"], home);

    // Assert
    expect(result.code).not.toBe(0);
    expect(result.err).toContain("--missing works with --dimension subject or idea");
  });

  it("notes missing given every node with a note says so", async () => {
    // Arrange
    const home = await syncedHome();
    appendFileSync(configPath(home), `notes: ${tempDir()}\n`);

    // Act
    const result = await run(["notes", "--missing", "--dimension", "idea"], home);

    // Assert
    expect(result.code).toBe(0);
    expect(result.out).toBe("every idea node with evidence has a note\n");
  });
});

describe("notes in skills and plan", () => {
  const withoutNoteLines = (text: string): string =>
    text
      .split("\n")
      .filter((line) => !/^ +notas?: /.test(line))
      .join("\n");

  it("skills given a vault adds only note lines to the output", async () => {
    // Arrange
    const home = await syncedHome();
    const before = await run(["skills", "--dry-run"], home);
    const root = tempDir();
    put(root, "Notas/Básico.md", note("basics"));
    put(root, "Notas/Busca.md", note("binary-search"));
    put(root, "Notas/Busca binária.md", note("binary-search"));
    appendFileSync(configPath(home), `notes: ${root}\n`);

    // Act
    const after = await run(["skills", "--dry-run"], home);

    // Assert
    expect(after.code).toBe(0);
    expect(after.err).toBe("");
    expect(withoutNoteLines(after.out)).toBe(before.out);
    expect(after.out).toMatch(/\nbasics {2}.*\n {2}check: .*\n {2}nota: Notas\/Básico\.md\n/);
    expect(after.out).toMatch(
      /\n {4}binary-search {2}.*\n {6}check: .*\n {6}notas: Notas\/Busca binária\.md · Notas\/Busca\.md\n/,
    );
  });

  it("skills given a missing notes folder warns and keeps the output", async () => {
    // Arrange
    const home = await syncedHome();
    const before = await run(["skills", "--dry-run"], home);
    const missing = join(home, "nowhere");
    appendFileSync(configPath(home), `notes: ${missing}\n`);

    // Act
    const after = await run(["skills", "--dry-run"], home);

    // Assert
    expect(after.code).toBe(0);
    expect(after.out).toBe(before.out);
    expect(after.err).toBe(`warning: notes folder not found: ${missing}\n`);
  });

  it("plan given a missing notes folder warns and keeps the output", async () => {
    // Arrange
    const home = await syncedHome();
    const before = await run(["plan", "--dry-run"], home);
    const missing = join(home, "nowhere");
    appendFileSync(configPath(home), `notes: ${missing}\n`);

    // Act
    const after = await run(["plan", "--dry-run"], home);

    // Assert
    expect(after.code).toBe(0);
    expect(after.out).toBe(before.out);
    expect(after.err).toBe(`warning: notes folder not found: ${missing}\n`);
  });

  it("plan given a vault adds the note to weak-topic items", async () => {
    // Arrange
    const home = tempDir();
    const root = tempDir();
    put(root, "Notas/Técnicas/Dijkstra.md", note("dijkstra"));
    writeFileSync(configPath(home), `notes: ${root}\n`);
    const db = openDatabase(join(home, "lubu.db"));
    await migrateToLatest(db);
    const item = { problem_id: null, due_at: null, generator_version: 2 };
    await db
      .insertInto("plan_item")
      .values([
        {
          ...item,
          kind: "weak-topic",
          node_id: "dijkstra",
          reason: "weak dijkstra",
          priority: 2,
          created_at: "2026-11-20T00:00:00.000Z",
        },
        {
          ...item,
          kind: "new-problem",
          node_id: "dijkstra",
          reason: "new one",
          priority: 1,
          created_at: "2026-11-20T00:00:00.000Z",
        },
      ])
      .execute();
    await db.destroy();

    // Act
    const result = await run(["plan"], home);

    // Assert
    expect(result.code).toBe(0);
    expect(result.err).toBe("");
    expect(result.out).toBe(
      [
        "pending plan (2 items)",
        "#1 [weak-topic] (none)",
        "  weak dijkstra",
        "  nota: Notas/Técnicas/Dijkstra.md",
        "#2 [new-problem] (none)",
        "  new one",
        "",
      ].join("\n"),
    );
  });
});
