import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CommanderError } from "commander";
import { afterEach, describe, expect, it } from "vitest";
import { fixtureGet } from "../../tests/fixtures/judges.ts";
import type { EvalAnswer } from "../agents/eval/schema.ts";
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
  clock: fixedClock(Date.UTC(2026, 11, 20)),
  cwd: "/",
  judgeGet: fixtureGet(),
  sleep: () => Promise.resolve(),
  runner: NOOP_RUNNER,
};

const dirs: string[] = [];

function tempDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  dirs.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

async function run(
  args: string[],
  home: string,
): Promise<{ out: string; err: string; code: number }> {
  const io = { out: "", err: "" };
  const deps: ProgramDeps = { ...BASE, env: { LUBU_HOME: home } };
  const program = buildProgram({ out: (t) => (io.out += t), err: (t) => (io.err += t) }, deps);
  try {
    await program.parseAsync(args, { from: "user" });
    return { ...io, code: 0 };
  } catch (error) {
    if (!(error instanceof CommanderError)) throw error;
    return { ...io, code: error.exitCode };
  }
}

function makeEval(summary: string): EvalAnswer {
  return {
    summary,
    time_complexity: "O(N)",
    space_complexity: "O(1)",
    bottlenecks: [],
    pitfalls: [{ node_id: "pit-overflow", evidence: "int overflows" }],
    writeup_review: null,
    socratic_questions: ["Can it overflow?"],
  };
}

async function seedEvaluatedProblem(
  home: string,
  problemId: string,
  site: string,
  code: string,
  summary: string,
  alias?: string,
): Promise<void> {
  const db = openDatabase(join(home, "lubu.db"));
  await migrateToLatest(db);
  const now = "2026-12-10T00:00:00.000Z";
  await db
    .insertInto("problem")
    .values({
      id: problemId,
      site,
      code,
      name: `Problem ${code}`,
      url: `https://example.invalid/${site}/${code}`,
      created_at: now,
      updated_at: now,
    })
    .onConflict((oc) => oc.doNothing())
    .execute();
  if (alias !== undefined) {
    await db
      .insertInto("problem_alias")
      .values({ alias, problem_id: problemId, source: "lubu-fix", created_at: now })
      .execute();
  }
  const attempt = await db
    .insertInto("attempt")
    .values({
      problem_id: problemId,
      origin: "commit",
      verdict: "WA",
      submitted_at: now,
      submitted_at_precision: "exact",
      source_ref: `contest/${site}/${code}.cpp`,
      created_at: now,
    })
    .returning("id")
    .executeTakeFirstOrThrow();
  const resultJson = JSON.stringify(makeEval(summary));
  const agentRun = await db
    .insertInto("agent_run")
    .values({
      agent: "agy",
      model: "gemini-4-neon-high",
      prompt_id: "attempt-eval",
      prompt_version: 2,
      input_sha256: createHash("sha256").update(summary).digest("hex"),
      status: "ok",
      output_json: resultJson,
      started_at: now,
      finished_at: now,
    })
    .returning("id")
    .executeTakeFirstOrThrow();
  await db
    .insertInto("evaluation")
    .values({
      attempt_id: attempt.id,
      agent_run_id: agentRun.id,
      schema_id: "attempt-eval",
      schema_version: 1,
      result_json: resultJson,
      created_at: now,
    })
    .execute();
  await db.destroy();
}

describe("lubu vault export", () => {
  it("vault export analyses creates, leaves unchanged and updates notes", async () => {
    // Arrange
    const home = tempDir("lubu-vault-home-");
    const vault = tempDir("lubu-vault-dir-");
    mkdirSync(join(vault, "Notas"), { recursive: true });
    writeFileSync(join(vault, "Notas/Overflow.md"), "---\nlubu: [pit-overflow]\n---\n# O\n");
    writeFileSync(configPath(home), `notes: ${vault}\n`);
    await seedEvaluatedProblem(home, "cf:100A", "cf", "100A", "First summary.");
    await seedEvaluatedProblem(home, "cses:1068", "cses", "1068", "Second summary.");

    // Act: first export
    const first = await run(["vault", "export", "--analyses"], home);

    // Assert
    expect(first.code).toBe(0);
    expect(first.err).toBe("");
    expect(first.out).toBe(
      [
        "created  Análises/cf/100A.md",
        "created  Análises/cses/1068.md",
        "analyses: 2 created, 0 changed, 0 unchanged",
        "",
      ].join("\n"),
    );
    expect(readFileSync(join(vault, "Análises/cf/100A.md"), "utf8")).toContain(
      "[[Notas/Overflow|pit-overflow]]",
    );

    // Act: second export (idempotent)
    const second = await run(["vault", "export", "--analyses"], home);
    expect(second.code).toBe(0);
    expect(second.out).toBe(
      [
        "unchanged  Análises/cf/100A.md",
        "unchanged  Análises/cses/1068.md",
        "analyses: 0 created, 0 changed, 2 unchanged",
        "",
      ].join("\n"),
    );

    // Arrange: edit note by hand so export overwrites it, and add a bad lubu: id warning
    writeFileSync(join(vault, "Análises/cf/100A.md"), "stale\n");
    writeFileSync(join(vault, "Notas/Bad.md"), "---\nlubu: [nope]\n---\n");

    // Act: third export
    const third = await run(["vault", "export", "--analyses"], home);
    expect(third.code).toBe(0);
    expect(third.err).toContain('unknown taxonomy id "nope"');
    expect(third.out).toBe(
      [
        "changed  Análises/cf/100A.md",
        "unchanged  Análises/cses/1068.md",
        "analyses: 0 created, 1 changed, 1 unchanged",
        "",
      ].join("\n"),
    );
  });

  it("vault export analyses with problem filters and follows aliases", async () => {
    // Arrange
    const home = tempDir("lubu-vault-home-");
    const vault = tempDir("lubu-vault-dir-");
    writeFileSync(configPath(home), `notes: ${vault}\n`);
    await seedEvaluatedProblem(home, "cf:100A", "cf", "100A", "First.", "local:round-100-a");
    await seedEvaluatedProblem(home, "cses:1068", "cses", "1068", "Second.");

    // Act
    const res = await run(
      ["vault", "export", "--analyses", "--problem", "local:round-100-a"],
      home,
    );

    // Assert
    expect(res.code).toBe(0);
    expect(res.out).toBe(
      ["created  Análises/cf/100A.md", "analyses: 1 created, 0 changed, 0 unchanged", ""].join(
        "\n",
      ),
    );
    expect(existsSync(join(vault, "Análises/cses/1068.md"))).toBe(false);
  });

  it("vault export analyses dry-run reports changes without writing", async () => {
    // Arrange
    const home = tempDir("lubu-vault-home-");
    const vault = tempDir("lubu-vault-dir-");
    writeFileSync(configPath(home), `notes: ${vault}\n`);
    await seedEvaluatedProblem(home, "cf:100A", "cf", "100A", "First.");

    // Act
    const res = await run(["vault", "export", "--analyses", "--dry-run"], home);

    // Assert
    expect(res.code).toBe(0);
    expect(res.out).toBe(
      [
        "created  Análises/cf/100A.md",
        "dry run: 1 would create, 0 would change, 0 unchanged",
        "",
      ].join("\n"),
    );
    expect(existsSync(join(vault, "Análises"))).toBe(false);
  });

  it("vault export analyses without notes configured exits non-zero", async () => {
    // Arrange
    const home = tempDir("lubu-vault-home-");

    // Act
    const res = await run(["vault", "export", "--analyses"], home);

    // Assert
    expect(res.code).not.toBe(0);
    expect(res.err).toContain("notes: <folder>");
    expect(res.err).toContain(configPath(home));
  });

  it("vault export without analyses flag exits non-zero", async () => {
    // Arrange
    const home = tempDir("lubu-vault-home-");

    // Act
    const res = await run(["vault", "export"], home);

    // Assert
    expect(res.code).not.toBe(0);
    expect(res.err).toContain("--analyses");
  });

  it("vault export analyses given a missing vault folder exits non-zero", async () => {
    // Arrange
    const home = tempDir("lubu-vault-home-");
    const missing = join(home, "nowhere");
    writeFileSync(configPath(home), `notes: ${missing}\n`);

    // Act
    const res = await run(["vault", "export", "--analyses"], home);

    // Assert
    expect(res.code).not.toBe(0);
    expect(res.err).toContain(`notes folder not found: ${missing}`);
  });

  it("vault export analyses with no evaluations prints a short message", async () => {
    // Arrange
    const home = tempDir("lubu-vault-home-");
    const vault = tempDir("lubu-vault-dir-");
    writeFileSync(configPath(home), `notes: ${vault}\n`);

    // Act
    const all = await run(["vault", "export", "--analyses"], home);
    const one = await run(["vault", "export", "--analyses", "--problem", "cf:999Z"], home);

    // Assert
    expect(all.code).toBe(0);
    expect(all.out).toBe("no evaluations to export\n");
    expect(one.code).toBe(0);
    expect(one.out).toBe("no evaluations for cf:999Z\n");
  });

  it("vault export proposals creates, leaves unchanged and updates notes", async () => {
    // Arrange
    const home = tempDir("lubu-vault-home-");
    const vault = tempDir("lubu-vault-dir-");
    writeFileSync(configPath(home), `notes: ${vault}\n`);
    const db = openDatabase(join(home, "lubu.db"));
    await migrateToLatest(db);
    await db
      .insertInto("problem")
      .values({
        id: "cf:100A",
        site: "cf",
        code: "100A",
        name: "Problem A",
        url: "https://example.invalid/cf/100A",
        created_at: "2026-12-10T00:00:00.000Z",
        updated_at: "2026-12-10T00:00:00.000Z",
      })
      .execute();
    await db
      .insertInto("plan_item")
      .values({
        kind: "upsolve",
        problem_id: "cf:100A",
        node_id: null,
        reason: "upsolve it",
        priority: 1,
        due_at: null,
        status: "pending",
        generator_version: 2,
        created_at: "2026-12-20T10:00:00.000Z",
        completed_at: null,
        completed_by_attempt_id: null,
      })
      .execute();
    await db.destroy();

    // Act: first export
    const first = await run(["vault", "export", "--proposals"], home);
    expect(first.code).toBe(0);
    expect(first.out).toBe(
      ["created  Propostas/2026-12-20.md", "proposals: 1 created, 0 changed, 0 unchanged", ""].join(
        "\n",
      ),
    );

    // Act: second export (idempotent)
    const second = await run(["vault", "export", "--proposals"], home);
    expect(second.code).toBe(0);
    expect(second.out).toBe(
      [
        "unchanged  Propostas/2026-12-20.md",
        "proposals: 0 created, 0 changed, 1 unchanged",
        "",
      ].join("\n"),
    );

    // Arrange: hand-tick checkbox and add invalid lubu: id warning
    const notePath = join(vault, "Propostas/2026-12-20.md");
    writeFileSync(notePath, readFileSync(notePath, "utf8").replace("- [ ]", "- [x]"));
    mkdirSync(join(vault, "Notas"), { recursive: true });
    writeFileSync(join(vault, "Notas/Bad.md"), "---\nlubu: [nope]\n---\n");

    // Act: third export
    const third = await run(["vault", "export", "--proposals"], home);
    expect(third.code).toBe(0);
    expect(third.err).toContain('unknown taxonomy id "nope"');
    expect(third.out).toBe(
      ["changed  Propostas/2026-12-20.md", "proposals: 0 created, 1 changed, 0 unchanged", ""].join(
        "\n",
      ),
    );
  });

  it("vault export proposals dry-run reports changes without writing", async () => {
    // Arrange
    const home = tempDir("lubu-vault-home-");
    const vault = tempDir("lubu-vault-dir-");
    writeFileSync(configPath(home), `notes: ${vault}\n`);
    const db = openDatabase(join(home, "lubu.db"));
    await migrateToLatest(db);
    await db
      .insertInto("problem")
      .values({
        id: "cf:100A",
        site: "cf",
        code: "100A",
        name: "Problem A",
        created_at: "2026-12-10T00:00:00.000Z",
        updated_at: "2026-12-10T00:00:00.000Z",
      })
      .execute();
    await db
      .insertInto("plan_item")
      .values({
        kind: "upsolve",
        problem_id: "cf:100A",
        node_id: null,
        reason: "upsolve it",
        priority: 1,
        due_at: null,
        status: "pending",
        generator_version: 2,
        created_at: "2026-12-20T10:00:00.000Z",
        completed_at: null,
        completed_by_attempt_id: null,
      })
      .execute();
    await db.destroy();

    // Act
    const res = await run(["vault", "export", "--proposals", "--dry-run"], home);

    // Assert
    expect(res.code).toBe(0);
    expect(res.out).toBe(
      [
        "created  Propostas/2026-12-20.md",
        "dry run: 1 would create, 0 would change, 0 unchanged",
        "",
      ].join("\n"),
    );
    expect(existsSync(join(vault, "Propostas"))).toBe(false);
  });

  it("vault export proposals without notes configured exits non-zero", async () => {
    // Arrange
    const home = tempDir("lubu-vault-home-");

    // Act
    const res = await run(["vault", "export", "--proposals"], home);

    // Assert
    expect(res.code).not.toBe(0);
    expect(res.err).toContain("notes: <folder>");
  });

  it("vault export proposals with no plan items prints a short message", async () => {
    // Arrange
    const home = tempDir("lubu-vault-home-");
    const vault = tempDir("lubu-vault-dir-");
    writeFileSync(configPath(home), `notes: ${vault}\n`);

    // Act
    const res = await run(["vault", "export", "--proposals"], home);

    // Assert
    expect(res.code).toBe(0);
    expect(res.out).toBe("no plan items to export\n");
  });

  it("vault export proposals rejects --problem flag", async () => {
    // Arrange
    const home = tempDir("lubu-vault-home-");
    const vault = tempDir("lubu-vault-dir-");
    writeFileSync(configPath(home), `notes: ${vault}\n`);

    // Act
    const res = await run(["vault", "export", "--proposals", "--problem", "cf:100A"], home);

    // Assert
    expect(res.code).not.toBe(0);
    expect(res.err).toContain("--problem");
  });

  it("vault export analyses and proposals exports both in one run", async () => {
    // Arrange
    const home = tempDir("lubu-vault-home-");
    const vault = tempDir("lubu-vault-dir-");
    writeFileSync(configPath(home), `notes: ${vault}\n`);
    mkdirSync(join(vault, "Notas"), { recursive: true });
    writeFileSync(join(vault, "Notas/Bad.md"), "---\nlubu: [nope]\n---\n");
    await seedEvaluatedProblem(home, "cf:100A", "cf", "100A", "Summary.");
    const db = openDatabase(join(home, "lubu.db"));
    await db
      .insertInto("plan_item")
      .values({
        kind: "upsolve",
        problem_id: "cf:100A",
        node_id: null,
        reason: "upsolve it",
        priority: 1,
        due_at: null,
        status: "pending",
        generator_version: 2,
        created_at: "2026-12-20T10:00:00.000Z",
        completed_at: null,
        completed_by_attempt_id: null,
      })
      .execute();
    await db.destroy();

    // Act
    const res = await run(["vault", "export", "--analyses", "--proposals"], home);

    // Assert
    expect(res.code).toBe(0);
    expect(res.err.match(/unknown taxonomy id "nope"/g)).toHaveLength(1);
    expect(res.out).toContain("created  Análises/cf/100A.md");
    expect(res.out).toContain("analyses: 1 created, 0 changed, 0 unchanged");
    expect(res.out).toContain("created  Propostas/2026-12-20.md");
    expect(res.out).toContain("proposals: 1 created, 0 changed, 0 unchanged");
  });

  it("vault export notes updates notes, overwrites edits inside markers and supports dry-run", async () => {
    // Arrange
    const home = tempDir("lubu-vault-home-");
    const vault = tempDir("lubu-vault-dir-");
    mkdirSync(join(vault, "Notas/Técnicas"), { recursive: true });
    const note = join(vault, "Notas/Técnicas/Dijkstra.md");
    const original = "---\nlubu: [dijkstra]\n---\n# Dijkstra\n\nTexto meu.\n";
    writeFileSync(note, original);
    writeFileSync(configPath(home), `notes: ${vault}\nnotes_block:\n  problems: 5\n`);

    // Act: dry-run writes nothing
    const dry = await run(["vault", "export", "--notes", "--dry-run"], home);
    expect(dry.code).toBe(0);
    expect(dry.err).toBe("");
    expect(dry.out).toBe(
      ["changed  Notas/Técnicas/Dijkstra.md", "dry run: 1 would change, 0 unchanged", ""].join(
        "\n",
      ),
    );
    expect(readFileSync(note, "utf8")).toBe(original);

    // Act: real run appends the block
    const first = await run(["vault", "export", "--notes"], home);
    expect(first.code).toBe(0);
    expect(first.out).toBe(
      ["changed  Notas/Técnicas/Dijkstra.md", "notes: 1 changed, 0 unchanged", ""].join("\n"),
    );
    const afterFirst = readFileSync(note, "utf8");
    expect(afterFirst.startsWith(original)).toBe(true);
    expect(afterFirst).toContain("### Dijkstra (`dijkstra`)");
    expect(afterFirst).toContain("- **Estimativa:** sem estimativa");

    // Act: second run is unchanged
    const second = await run(["vault", "export", "--notes"], home);
    expect(second.code).toBe(0);
    expect(second.out).toBe(
      ["unchanged  Notas/Técnicas/Dijkstra.md", "notes: 0 changed, 1 unchanged", ""].join("\n"),
    );

    // Arrange: hand edit inside markers is overwritten without warning
    writeFileSync(
      note,
      afterFirst.replace("- **Estimativa:** sem estimativa", "manual edit inside markers"),
    );

    // Act: third run overwrites silently
    const third = await run(["vault", "export", "--notes"], home);
    expect(third.code).toBe(0);
    expect(third.err).toBe("");
    expect(third.out).toBe(
      ["changed  Notas/Técnicas/Dijkstra.md", "notes: 1 changed, 0 unchanged", ""].join("\n"),
    );
    expect(readFileSync(note, "utf8")).toBe(afterFirst);
  });

  it("vault export notes refuses malformed notes naming the file and leaves them byte-identical", async () => {
    // Arrange
    const home = tempDir("lubu-vault-home-");
    const vault = tempDir("lubu-vault-dir-");
    mkdirSync(join(vault, "Notas"), { recursive: true });
    const good = join(vault, "Notas/Good.md");
    const bad = join(vault, "Notas/Bad.md");
    const badText = "---\nlubu: [dijkstra]\n---\n# Bad\n<!-- lubu:start -->\nno end\n";
    writeFileSync(good, "---\nlubu: [bfs]\n---\n# Good\n");
    writeFileSync(bad, badText);
    writeFileSync(configPath(home), `notes: ${vault}\n`);

    // Act
    const res = await run(["vault", "export", "--notes"], home);

    // Assert: refused file untouched and named in stderr, valid file updated, exit non-zero
    expect(res.code).not.toBe(0);
    expect(res.err).toContain("Notas/Bad.md");
    expect(res.err).toContain("unmatched");
    expect(readFileSync(bad, "utf8")).toBe(badText);
    expect(readFileSync(good, "utf8")).toContain("<!-- lubu:start -->");
  });

  it("vault export analyses and notes together links freshly exported analyses", async () => {
    // Arrange
    const home = tempDir("lubu-vault-home-");
    const vault = tempDir("lubu-vault-dir-");
    mkdirSync(join(vault, "Notas"), { recursive: true });
    const note = join(vault, "Notas/Dijkstra.md");
    writeFileSync(note, "---\nlubu: [dijkstra]\n---\n# Dijkstra\n");
    writeFileSync(configPath(home), `notes: ${vault}\n`);
    await seedEvaluatedProblem(home, "cf:100A", "cf", "100A", "Eval summary.");
    const db = openDatabase(join(home, "lubu.db"));
    const now = "2026-12-10T00:00:00.000Z";
    await db
      .insertInto("attempt")
      .values({
        problem_id: "cf:100A",
        origin: "commit",
        verdict: "AC",
        submitted_at: now,
        submitted_at_precision: "exact",
        created_at: now,
      })
      .execute();
    await db
      .insertInto("problem_label")
      .values({
        problem_id: "cf:100A",
        node_id: "dijkstra",
        role: "primary",
        confidence: 1,
        source: "manual",
        taxonomy_version: 1,
        created_at: now,
      })
      .execute();
    await db.destroy();

    // Act
    const res = await run(["vault", "export", "--analyses", "--notes"], home);

    // Assert
    expect(res.code).toBe(0);
    expect(res.out).toContain("created  Análises/cf/100A.md");
    expect(res.out).toContain("changed  Notas/Dijkstra.md");
    expect(readFileSync(note, "utf8")).toContain("[[Análises/cf/100A|análise]]");
    expect(readFileSync(note, "utf8")).toContain("pit-overflow (1)");
  });

  it("vault export notes with no linked notes prints a short message and rejects --problem alone", async () => {
    // Arrange
    const home = tempDir("lubu-vault-home-");
    const vault = tempDir("lubu-vault-dir-");
    writeFileSync(configPath(home), `notes: ${vault}\n`);

    // Act
    const empty = await run(["vault", "export", "--notes"], home);
    const bad = await run(["vault", "export", "--notes", "--problem", "cf:100A"], home);

    // Assert
    expect(empty.code).toBe(0);
    expect(empty.out).toBe("no linked notes to update\n");
    expect(bad.code).not.toBe(0);
    expect(bad.err).toContain("--problem");
  });

  it("vault export notes deduplicates warnings with --analyses and reports multiple refused notes", async () => {
    // Arrange
    const home = tempDir("lubu-vault-home-");
    const vault = tempDir("lubu-vault-dir-");
    mkdirSync(join(vault, "Notas"), { recursive: true });
    writeFileSync(join(vault, "Notas/Warn.md"), "---\nlubu: [nope]\n---\n# W\n");
    writeFileSync(
      join(vault, "Notas/Bad1.md"),
      "---\nlubu: [dijkstra]\n---\n<!-- lubu:start -->\n",
    );
    writeFileSync(join(vault, "Notas/Bad2.md"), "---\nlubu: [bfs]\n---\n<!-- lubu:end -->\n");
    writeFileSync(configPath(home), `notes: ${vault}\n`);

    // Act
    const res = await run(["vault", "export", "--analyses", "--notes"], home);

    // Assert: warning printed once, both refused notes reported, no "no linked notes" printed
    expect(res.code).not.toBe(0);
    expect(res.out).toBe("no evaluations to export\n");
    expect(res.err.match(/unknown taxonomy id "nope"/g)).toHaveLength(1);
    expect(res.err).toContain("refused: Notas/Bad1.md");
    expect(res.err).toContain("refused: Notas/Bad2.md");
    expect(res.err).toContain("refused 2 notes: Notas/Bad1.md, Notas/Bad2.md");
  });
});
