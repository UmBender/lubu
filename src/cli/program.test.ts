import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CommanderError } from "commander";
import { afterEach, describe, expect, it } from "vitest";
import { buildProgram, packageVersion, type ProgramDeps } from "./program.ts";
import { createCompFixture, hermeticGitEnv } from "../../tests/fixtures/comp-repo.ts";
import { fixtureGet, type RecordedRequest } from "../../tests/fixtures/judges.ts";
import { read } from "../../tests/source-files.ts";
import { fixedClock } from "../core/clock.ts";
import { promptProblemIds } from "../agents/classify/prompt.ts";
import { promptEstimateProblemIds } from "../agents/difficulty/prompt.ts";
import type { AgentCall, AgentResult, AgentRunner } from "../agents/runner.ts";
import { recordCause } from "../review/causes.ts";
import { storeCode } from "../store/code-store.ts";
import { migrateToLatest, openDatabase } from "../store/db.ts";
import { loadTaxonomy } from "../taxonomy/load.ts";

/** Answers every problem of a call with one valid labelling; remembers the models. */
function labellingRunner(models: string[] = []): AgentRunner {
  return {
    agent: "agy",
    run<T>(call: AgentCall<T>): Promise<AgentResult<T>> {
      models.push(call.model);
      const results = promptProblemIds(call.prompt).map((problem) => ({
        problem,
        subject: { primary: [{ node: "dijkstra", confidence: 0.9 }], secondary: [] },
        idea: { primary: [], secondary: [] },
      }));
      const parsed = call.schema.safeParse({ results });
      const raw = JSON.stringify({ results });
      return Promise.resolve(
        parsed.success
          ? { status: "ok", output: parsed.data, raw, usage: null }
          : { status: "invalid-output", raw, error: parsed.error.message },
      );
    },
  };
}

function estimateRunner(models: string[] = []): AgentRunner {
  return {
    agent: "agy",
    run<T>(call: AgentCall<T>): Promise<AgentResult<T>> {
      models.push(call.model);
      const results = promptEstimateProblemIds(call.prompt).map((problem) => ({
        problem,
        rating: 1500,
        confidence: 0.8,
        comparable: [],
        reason: "matched references",
      }));
      const parsed = call.schema.safeParse({ results });
      const raw = JSON.stringify({ results });
      return Promise.resolve(
        parsed.success
          ? { status: "ok", output: parsed.data, raw, usage: null }
          : { status: "invalid-output", raw, error: parsed.error.message },
      );
    },
  };
}

async function estimateHome(home: string): Promise<void> {
  const db = openDatabase(join(home, "lubu.db"));
  await migrateToLatest(db);
  await db
    .insertInto("problem")
    .values([
      {
        id: "cf:10A",
        site: "cf",
        code: "10A",
        name: "Known CF",
        difficulty: 1400,
        difficulty_scale: "cf-rating",
        created_at: "x",
        updated_at: "x",
      },
      {
        id: "local:p1",
        site: "local",
        code: "p1",
        name: "Local One",
        created_at: "x",
        updated_at: "x",
      },
    ])
    .execute();
  const s1 = storeCode(home, Buffer.from("int cf() { return 1; }"), "cpp");
  const s2 = storeCode(home, Buffer.from("int loc() { return 2; }"), "cpp");
  await db
    .insertInto("attempt")
    .values([
      {
        problem_id: "cf:10A",
        origin: "comp",
        verdict: "AC",
        code_sha256: s1.sha256,
        code_path: s1.path,
        created_at: "x",
      },
      {
        problem_id: "local:p1",
        origin: "comp",
        verdict: "AC",
        code_sha256: s2.sha256,
        code_path: s2.path,
        created_at: "x",
      },
    ])
    .execute();
  await db.destroy();
}

/** A data folder with one problem solved with code. */
async function classifyHome(home: string): Promise<void> {
  const db = openDatabase(join(home, "lubu.db"));
  await migrateToLatest(db);
  await db
    .insertInto("problem")
    .values({
      id: "cses:1072",
      site: "cses",
      code: "1072",
      name: "Two Knights",
      created_at: "x",
      updated_at: "x",
    })
    .execute();
  const stored = storeCode(home, Buffer.from("int main() {}"), "cpp");
  await db
    .insertInto("attempt")
    .values({
      problem_id: "cses:1072",
      origin: "comp",
      verdict: "AC",
      code_sha256: stored.sha256,
      code_path: stored.path,
      created_at: "x",
    })
    .execute();
  await db.destroy();
}

/** Three evaluated attempts: overflow ×3, fast-io ×2, precision ×1. */
async function seedEvaluations(home: string): Promise<void> {
  const db = openDatabase(join(home, "lubu.db"));
  await migrateToLatest(db);
  await db
    .insertInto("problem")
    .values({ id: "cf:1A", site: "cf", code: "1A", created_at: "x", updated_at: "x" })
    .execute();
  const rows: [string, string[]][] = [
    ["2026-11-01T00:00:00.000Z", ["pit-overflow", "pit-precision"]],
    ["2026-11-10T00:00:00.000Z", ["pit-overflow", "pit-fast-io"]],
    ["2026-10-01T00:00:00.000Z", ["pit-overflow", "pit-fast-io"]],
  ];
  for (const [submittedAt, nodes] of rows) {
    const attempt = await db
      .insertInto("attempt")
      .values({
        problem_id: "cf:1A",
        origin: "cf-api",
        verdict: "WA",
        submitted_at: submittedAt,
        submitted_at_precision: "exact",
        created_at: "x",
      })
      .returning("id")
      .executeTakeFirstOrThrow();
    const run = await db
      .insertInto("agent_run")
      .values({
        agent: "agy",
        model: "m",
        prompt_id: "attempt-eval",
        prompt_version: 1,
        input_sha256: "a".repeat(64),
        status: "ok",
        output_json: "{}",
        started_at: "x",
      })
      .returning("id")
      .executeTakeFirstOrThrow();
    await db
      .insertInto("evaluation")
      .values({
        attempt_id: attempt.id,
        agent_run_id: run.id,
        schema_id: "attempt-eval",
        schema_version: 1,
        result_json: JSON.stringify({
          pitfalls: nodes.map((node_id) => ({ node_id, evidence: "e" })),
        }),
        created_at: "x",
      })
      .execute();
  }
  await db.destroy();
}

const DEPS: ProgramDeps = {
  clock: fixedClock(Date.UTC(2026, 10, 26)),
  env: {},
  cwd: "/",
  judgeGet: fixtureGet(),
  sleep: () => Promise.resolve(),
  runner: labellingRunner(),
};
const dirs: string[] = [];

function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "lubu-cli-"));
  dirs.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function run(args: string[]): { out: string; err: string; code: number } {
  const io = { out: "", err: "" };
  const program = buildProgram({ out: (t) => (io.out += t), err: (t) => (io.err += t) }, DEPS);
  try {
    program.parse(args, { from: "user" });
    return { ...io, code: 0 };
  } catch (error) {
    if (!(error instanceof CommanderError)) throw error;
    return { ...io, code: error.exitCode };
  }
}

async function runAsync(
  args: string[],
  deps: ProgramDeps,
): Promise<{ out: string; err: string; code: number }> {
  const io = { out: "", err: "" };
  const program = buildProgram({ out: (t) => (io.out += t), err: (t) => (io.err += t) }, deps);
  try {
    await program.parseAsync(args, { from: "user" });
    return { ...io, code: 0 };
  } catch (error) {
    if (!(error instanceof CommanderError)) throw error;
    return { ...io, code: error.exitCode };
  }
}

describe("lubu program", () => {
  it("package version matches package.json", () => {
    // Arrange
    const pkg = JSON.parse(read("package.json")) as { version: string };

    // Act and Assert
    expect(packageVersion()).toBe(pkg.version);
  });

  it("version flag prints the package version and exits zero", () => {
    // Act
    const long = run(["--version"]);
    const short = run(["-v"]);

    // Assert
    expect(long).toEqual({ out: `${packageVersion()}\n`, err: "", code: 0 });
    expect(short.out).toBe(long.out);
  });

  it("unknown option reports an error and exits non-zero", () => {
    // Act
    const result = run(["--nope"]);

    // Assert
    expect(result.code).not.toBe(0);
    expect(result.err).toContain("unknown option");
  });

  it("taxonomy command prints the subject tree indented by level", () => {
    // Act
    const result = run(["taxonomy"]);
    const lines = result.out.split("\n");

    // Assert
    expect(result.code).toBe(0);
    expect(lines).toContain("graphs  Grafos");
    expect(lines).toContain("  shortest-paths  Caminhos mínimos");
    expect(lines).toContain("    dijkstra  Dijkstra");
    expect(lines).toContain("      bfs-01  0-1 BFS");
    expect(lines.some((l) => l.startsWith("idea-"))).toBe(false);
  });

  it("taxonomy command filtered by dimension prints only that dimension", () => {
    // Act
    const ideas = run(["taxonomy", "--dimension", "idea"]);
    const pitfalls = run(["taxonomy", "--dimension", "pitfall"]);
    const bad = run(["taxonomy", "--dimension", "nope"]);

    // Assert
    const nonEmpty = (text: string) => text.split("\n").filter((l) => l !== "");
    expect(nonEmpty(ideas.out).every((l) => l.startsWith("idea-"))).toBe(true);
    expect(nonEmpty(pitfalls.out).every((l) => l.startsWith("pit-"))).toBe(true);
    expect(nonEmpty(ideas.out).length).toBeGreaterThan(0);
    expect(bad.code).not.toBe(0);
    expect(bad.err).toContain("subject, idea, pitfall");
  });

  it("import comp command imports into the data dir and prints the summary", async () => {
    // Arrange: default rules, so the fixture's mass commit is imported as unknown
    const home = tempDir();
    const repo = tempDir();
    createCompFixture(repo);
    const deps = { ...DEPS, env: { ...hermeticGitEnv(), LUBU_HOME: home } };

    // Act
    const first = await runAsync(["import", "comp", "--path", repo], deps);
    const second = await runAsync(["import", "comp", "--path", repo, "--report"], deps);

    // Assert
    expect(first.err).toBe("");
    expect(first.code).toBe(0);
    expect(first.out).toContain(
      "solutions: 29 imported (29 new, 0 unchanged, 0 moved, 0 already present)",
    );
    expect(existsSync(join(home, "lubu.db"))).toBe(true);
    expect(readdirSync(join(home, "code")).length).toBeGreaterThan(0);
    expect(second.code).toBe(0);
    expect(second.out).toContain("(0 new, 29 unchanged, 0 moved, 0 already present)");
    expect(second.out).toContain("ambiguous folders");
  });

  it("import comp given an overrides file resolves it against the working folder", async () => {
    // Arrange
    const home = tempDir();
    const deps = { ...DEPS, cwd: home, env: { ...hermeticGitEnv(), LUBU_HOME: home } };

    // Act
    const result = await runAsync(
      ["import", "comp", "--path", home, "--overrides", "o.yaml"],
      deps,
    );

    // Assert
    expect(result.code).not.toBe(0);
    expect(result.err).toContain(join(home, "o.yaml"));
  });

  it("import comp given a folder that is not a git repository exits non-zero", async () => {
    // Arrange
    const home = tempDir();
    const empty = tempDir();
    const deps = {
      ...DEPS,
      env: { ...hermeticGitEnv(), HOME: home, LUBU_HOME: join(home, "data") },
    };

    // Act
    const explicit = await runAsync(["import", "comp", "--path", empty], deps);
    const tilde = await runAsync(["import", "comp", "--path", "~/nope"], deps);
    const byDefault = await runAsync(["import", "comp"], deps);
    const badRules = await runAsync(
      ["import", "comp", "--path", empty, "--rules", join(empty, "x.yaml")],
      deps,
    );

    // Assert
    expect(explicit.code).not.toBe(0);
    expect(explicit.err).toContain(`not a git repository: ${empty}`);
    expect(tilde.err).toContain(`not a git repository: ${join(home, "nope")}`);
    expect(byDefault.err).toContain(`not a git repository: ${join(home, "comp")}`);
    expect(badRules.code).not.toBe(0);
    expect(badRules.err).toContain("x.yaml");
  });

  it("sync judges command syncs into the data dir and prints the summary", async () => {
    // Arrange
    const home = tempDir();
    writeFileSync(
      join(home, "config.yaml"),
      "handles:\n  codeforces: lubu-owner\n  atcoder: lubu-owner\n",
    );
    const calls: string[] = [];
    const deps = { ...DEPS, env: { LUBU_HOME: home }, judgeGet: fixtureGet(calls) };

    // Act
    const first = await runAsync(["sync", "judges"], deps);
    const fetched = calls.length;
    const second = await runAsync(["sync", "judges", "--report"], deps);
    const refreshed = await runAsync(["sync", "judges", "--refresh"], deps);

    // Assert
    expect(first.err).toBe("");
    expect(first.code).toBe(0);
    expect(first.out).toContain("codeforces: ok,");
    expect(first.out).toContain("11 attempts");
    expect(first.out).toContain("atcoder: ok,");
    expect(first.out).toContain("cses: ok,");
    expect(existsSync(join(home, "lubu.db"))).toBe(true);
    expect(readdirSync(join(home, "cache")).sort()).toEqual([
      "api.judge.gempro.group",
      "codeforces.com",
      "cses.fi",
      "kenkoooo.com",
    ]);
    // 10 Codeforces (5 base + 5 benchmark requests), 5 AtCoder, 1 CSES and 9 public gempro requests.
    expect(fetched).toBe(25);
    expect(second.code).toBe(0);
    expect(second.out).toContain("0 attempts");
    expect(second.out).toContain("peer benchmarks");
    expect(refreshed.code).toBe(0);
    expect(calls.length).toBe(fetched * 2);
  });

  it("sync judges with only cses skips the other sources", async () => {
    // Arrange
    const home = tempDir();
    const calls: string[] = [];
    const deps = { ...DEPS, env: { LUBU_HOME: home }, judgeGet: fixtureGet(calls) };

    // Act
    const result = await runAsync(["sync", "judges", "--only", "cses"], deps);
    const bad = await runAsync(["sync", "judges", "--only", "cses,spoj"], deps);

    // Assert
    expect(result.code).toBe(0);
    expect(result.out).toContain("cses: ok,");
    expect(result.out).not.toContain("codeforces:");
    expect(calls.map((u) => new URL(u).hostname)).toEqual(["cses.fi"]);
    expect(bad.code).not.toBe(0);
    expect(bad.err).toContain("spoj");
  });

  it("sync judges given an empty source list exits non-zero", async () => {
    // Arrange
    const deps = { ...DEPS, env: { LUBU_HOME: tempDir() } };

    // Act
    const result = await runAsync(["sync", "judges", "--only", ","], deps);

    // Assert
    expect(result.code).not.toBe(0);
    expect(result.err).toContain("unknown source (none)");
  });

  it("sync judges flags override the config handles", async () => {
    // Arrange
    const home = tempDir();
    writeFileSync(
      join(home, "config.yaml"),
      "handles:\n  codeforces: someone\n  atcoder: someone\n",
    );
    const calls: string[] = [];
    const deps = { ...DEPS, env: { LUBU_HOME: home }, judgeGet: fixtureGet(calls) };

    // Act
    const result = await runAsync(
      [
        "sync",
        "judges",
        "--only",
        "codeforces,atcoder",
        "--cf-handle",
        "me-cf",
        "--atcoder-handle",
        "me-ac",
      ],
      deps,
    );

    // Assert
    expect(result.code).toBe(0);
    const params = calls.map((u) => new URL(u).searchParams);
    expect(params.flatMap((p) => p.getAll("handle"))).toEqual(["me-cf", "me-cf"]);
    expect(params.flatMap((p) => p.getAll("user"))).toEqual(["me-ac"]);
  });

  it("sync judges given an invalid config file exits non-zero", async () => {
    // Arrange
    const home = tempDir();
    writeFileSync(join(home, "config.yaml"), "handles: [\n");
    const deps = { ...DEPS, env: { LUBU_HOME: home } };

    // Act
    const result = await runAsync(["sync", "judges"], deps);

    // Assert
    expect(result.code).not.toBe(0);
    expect(result.err).toContain(join(home, "config.yaml"));
  });

  it("sync gempro command syncs with the credentials from the environment", async () => {
    // Arrange
    const home = tempDir();
    const calls: string[] = [];
    const requests: RecordedRequest[] = [];
    const deps = {
      ...DEPS,
      env: {
        LUBU_HOME: home,
        LUBU_GEMPRO_USER: "owner-handle",
        LUBU_GEMPRO_PASSWORD: "fixture-secret-pw",
      },
      judgeGet: fixtureGet(calls, requests),
    };

    // Act
    const short = await runAsync(["sync", "gempro"], deps);
    const long = await runAsync(["sync", "judges", "--only", "gempro"], deps);

    // Assert
    expect(short.err).toBe("");
    expect(short.code).toBe(0);
    expect(short.out).toContain("gempro: ok,");
    expect(short.out).toContain("10 attempts");
    expect(short.out).not.toContain("codeforces:");
    expect(long.code).toBe(0);
    expect(long.out).toContain("0 attempts");
    const logins = requests.filter((r) => r.url.endsWith("/auth/login"));
    expect(logins).toHaveLength(2);
    expect(logins[0]?.options.method).toBe("POST");
    expect(calls.every((u) => new URL(u).hostname === "api.judge.gempro.group")).toBe(true);
  });

  it("sync gempro never writes the credentials to the cache or the output", async () => {
    // Arrange
    const home = tempDir();
    const deps = {
      ...DEPS,
      env: {
        LUBU_HOME: home,
        LUBU_GEMPRO_USER: "owner-handle",
        LUBU_GEMPRO_PASSWORD: "fixture-secret-pw",
      },
    };

    // Act
    const result = await runAsync(["sync", "gempro", "--report"], deps);

    // Assert
    expect(result.code).toBe(0);
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const path = join(dir, entry.name);
        if (entry.isDirectory()) walk(path);
        else files.push(path);
      }
    };
    walk(home);
    const written =
      files.map((f) => readFileSync(f).toString("latin1")).join("\n") + result.out + result.err;
    for (const secret of ["owner-handle", "fixture-secret-pw", "fixture-token"]) {
      expect(written).not.toContain(secret);
    }
  });

  it("sync gempro given an invalid config file exits non-zero", async () => {
    // Arrange
    const home = tempDir();
    writeFileSync(join(home, "config.yaml"), "handles: [\n");

    // Act
    const result = await runAsync(["sync", "gempro"], { ...DEPS, env: { LUBU_HOME: home } });

    // Assert
    expect(result.code).not.toBe(0);
    expect(result.err).toContain(join(home, "config.yaml"));
  });

  it("classify command labels problems with the models from the config", async () => {
    // Arrange
    const home = tempDir();
    await classifyHome(home);
    writeFileSync(
      join(home, "config.yaml"),
      "agents:\n  classify:\n    simple: cfg-simple\n    strong: cfg-strong\n",
    );
    const models: string[] = [];
    const deps = { ...DEPS, env: { LUBU_HOME: home }, runner: labellingRunner(models) };

    // Act
    const first = await runAsync(["classify"], deps);
    const second = await runAsync(["classify", "--report"], deps);

    // Assert
    expect(first.err).toBe("");
    expect(first.code).toBe(0);
    expect(first.out).toContain("  cses: 1 classified");
    expect(models).toEqual(["cfg-simple"]);
    expect(second.out).toContain("1 cached");
    expect(second.out).toContain("cses:1072");
  });

  it("classify flags pick the tier and model and dry run writes nothing", async () => {
    // Arrange
    const home = tempDir();
    await classifyHome(home);
    const models: string[] = [];
    const deps = { ...DEPS, env: { LUBU_HOME: home }, runner: labellingRunner(models) };

    // Act
    const dry = await runAsync(
      ["classify", "--tier", "strong", "--model", "pilot-x", "--dry-run"],
      deps,
    );
    const after = await runAsync(["classify", "--only", "cses", "--limit", "1"], deps);

    // Assert
    expect(dry.code).toBe(0);
    expect(dry.out).toContain("dry run: nothing was written");
    expect(after.out).toContain("  cses: 1 classified");
    expect(models[0]).toBe("pilot-x");
    expect(models).toHaveLength(2);
  });

  it("classify given a model without a tier or a bad limit exits non-zero", async () => {
    // Arrange
    const deps = { ...DEPS, env: { LUBU_HOME: tempDir() } };

    // Act
    const noTier = await runAsync(["classify", "--model", "x"], deps);
    const badLimit = await runAsync(["classify", "--limit", "zero"], deps);
    const badTier = await runAsync(["classify", "--tier", "huge"], deps);

    // Assert
    expect(noTier.code).not.toBe(0);
    expect(noTier.err).toContain("--model needs --tier");
    expect(badLimit.code).not.toBe(0);
    expect(badTier.code).not.toBe(0);
  });

  it("classify given a statement that cannot be read skips the problem", async () => {
    // Arrange
    const home = tempDir();
    const db = openDatabase(join(home, "lubu.db"));
    await migrateToLatest(db);
    await db
      .insertInto("problem")
      .values({
        id: "cf:9999Z",
        site: "cf",
        code: "9999Z",
        name: "Nowhere",
        created_at: "x",
        updated_at: "x",
      })
      .execute();
    await db.destroy();
    const models: string[] = [];
    const deps = { ...DEPS, env: { LUBU_HOME: home }, runner: labellingRunner(models) };

    // Act
    const result = await runAsync(["classify", "--report"], deps);

    // Assert
    expect(result.code).toBe(0);
    expect(result.out).toContain("cf:9999Z skipped: no AC code and no statement");
    expect(models).toEqual([]);
  });

  it("skills command prints the estimates and saves a snapshot unless dry run", async () => {
    // Arrange
    const home = tempDir();
    writeFileSync(
      join(home, "config.yaml"),
      "handles:\n  codeforces: lubu-owner\n  atcoder: lubu-owner\n",
    );
    const deps = { ...DEPS, env: { LUBU_HOME: home } };
    await runAsync(["sync", "judges", "--only", "codeforces,cses"], deps);
    const snapshots = async () => {
      const db = openDatabase(join(home, "lubu.db"));
      const rows = await db.selectFrom("skill_estimate").select("node_id").execute();
      await db.destroy();
      return rows.length;
    };

    // Act
    const saved = await runAsync(["skills"], deps);
    const afterSave = await snapshots();
    const dry = await runAsync(
      ["skills", "--dry-run", "--report", "--dimension", "subject", "--min-evidence", "2"],
      deps,
    );
    const afterDry = await snapshots();
    const ideas = await runAsync(["skills", "--dimension", "idea", "--dry-run"], deps);

    // Assert
    expect(saved.err).toBe("");
    expect(saved.code).toBe(0);
    expect(saved.out).toContain("skill model v1 · 2026-11-26");
    expect(saved.out).toContain("\nglobal  ");
    expect(saved.out).toContain("  check: ");
    expect(afterSave).toBeGreaterThan(0);
    expect(dry.code).toBe(0);
    expect(dry.out).toContain("cses fit: a=");
    expect(dry.out).toContain("dry run: nothing was written");
    expect(afterDry).toBe(afterSave);
    expect(ideas.code).toBe(0);
  });

  it("skills given a bad dimension or minimum evidence exits non-zero", async () => {
    // Arrange
    const deps = { ...DEPS, env: { LUBU_HOME: tempDir() } };

    // Act
    const badMin = await runAsync(["skills", "--min-evidence", "zero"], deps);
    const badDim = await runAsync(["skills", "--dimension", "bogus"], deps);

    // Assert
    expect(badMin.code).not.toBe(0);
    expect(badDim.code).not.toBe(0);
  });

  it("skills given the pitfall dimension prints recurring pitfalls and saves no snapshot", async () => {
    // Arrange
    const home = tempDir();
    await seedEvaluations(home);
    const deps = { ...DEPS, env: { LUBU_HOME: home } };

    // Act
    const all = await runAsync(["skills", "--dimension", "pitfall"], deps);
    const filtered = await runAsync(
      ["skills", "--dimension", "pitfall", "--min-evidence", "2", "--dry-run"],
      deps,
    );
    const db = openDatabase(join(home, "lubu.db"));
    const snapshots = await db.selectFrom("skill_estimate").select("id").execute();
    await db.destroy();

    // Assert
    expect(all.err).toBe("");
    expect(all.code).toBe(0);
    expect(all.out).toContain("pitfalls · 2026-11-26 · 3 evaluated attempts");
    expect(all.out).toContain("pit-overflow  ");
    expect(all.out).toContain("(3 attempts, last 2026-11-10)");
    expect(all.out).toContain("pit-precision  ");
    expect(all.out).not.toContain("global");
    expect(all.out).not.toContain("snapshot");
    expect(filtered.code).toBe(0);
    expect(filtered.out).toContain("pit-fast-io");
    expect(filtered.out).not.toContain("pit-precision");
    expect(filtered.out).not.toContain("dry run");
    expect(snapshots).toEqual([]);
  });

  it("skills given the pitfall dimension and no evaluations says to run lubu eval", async () => {
    // Arrange
    const deps = { ...DEPS, env: { LUBU_HOME: tempDir() } };

    // Act
    const result = await runAsync(["skills", "--dimension", "pitfall"], deps);

    // Assert
    expect(result.code).toBe(0);
    expect(result.out).toContain("no pitfalls yet: run lubu eval");
  });

  it("skills given a data folder that cannot be created exits non-zero", async () => {
    // Arrange
    const file = join(tempDir(), "not-a-folder");
    writeFileSync(file, "");
    const deps = { ...DEPS, env: { LUBU_HOME: file } };

    // Act
    const result = await runAsync(["skills"], deps);

    // Assert
    expect(result.code).not.toBe(0);
    expect(result.err).toContain("EEXIST");
  });

  it("skills updates technique notes when notes_block.auto is true and not dry-run", async () => {
    // Arrange
    const home = tempDir();
    const vault = tempDir();
    mkdirSync(join(vault, "Notas"), { recursive: true });
    const note = join(vault, "Notas/Math.md");
    const original = "---\nlubu: [math]\n---\n# Math\n";
    writeFileSync(note, original);
    writeFileSync(
      join(home, "config.yaml"),
      `handles:\n  codeforces: lubu-owner\nnotes: ${vault}\nnotes_block:\n  auto: true\n  problems: 5\n`,
    );
    const deps = { ...DEPS, env: { LUBU_HOME: home } };
    await runAsync(["sync", "judges", "--only", "codeforces"], deps);

    // Act
    const result = await runAsync(["skills"], deps);

    // Assert
    expect(result.code).toBe(0);
    expect(result.err).toBe("");
    const updated = readFileSync(note, "utf8");
    expect(updated.startsWith(original)).toBe(true);
    expect(updated).toContain("<!-- lubu:start -->");
    expect(updated).toContain("### Matemática (`math`)");
    expect(updated).toContain("<!-- lubu:end -->");
  });

  it("skills does not touch notes when notes_block.auto is false or dry-run or pitfall", async () => {
    // Arrange
    const home = tempDir();
    const vault = tempDir();
    mkdirSync(join(vault, "Notas"), { recursive: true });
    const note = join(vault, "Notas/Math.md");
    const original = "---\nlubu: [math]\n---\n# Math\n";
    writeFileSync(note, original);
    writeFileSync(
      join(home, "config.yaml"),
      `handles:\n  codeforces: lubu-owner\nnotes: ${vault}\n`,
    );
    const deps = { ...DEPS, env: { LUBU_HOME: home } };
    await runAsync(["sync", "judges", "--only", "codeforces"], deps);

    // Act: auto defaults to false
    const off = await runAsync(["skills"], deps);
    expect(off.code).toBe(0);
    expect(readFileSync(note, "utf8")).toBe(original);

    // Arrange: enable auto, test --dry-run and --dimension pitfall
    writeFileSync(
      join(home, "config.yaml"),
      `handles:\n  codeforces: lubu-owner\nnotes: ${vault}\nnotes_block:\n  auto: true\n`,
    );
    const dry = await runAsync(["skills", "--dry-run"], deps);
    const pit = await runAsync(["skills", "--dimension", "pitfall"], deps);

    // Assert
    expect(dry.code).toBe(0);
    expect(pit.code).toBe(0);
    expect(readFileSync(note, "utf8")).toBe(original);
  });

  it("skills warns without failing when auto note update refuses a note or cannot write", async () => {
    // Arrange
    const home = tempDir();
    const vault = tempDir();
    const notesSubdir = join(vault, "Notas");
    mkdirSync(notesSubdir, { recursive: true });
    const bad = join(notesSubdir, "Bad.md");
    const badText = "---\nlubu: [math]\n---\n# Bad\n<!-- lubu:start -->\n";
    writeFileSync(bad, badText);
    writeFileSync(join(home, "config.yaml"), `notes: ${vault}\nnotes_block:\n  auto: true\n`);
    const deps = { ...DEPS, env: { LUBU_HOME: home } };

    // Act: refused note warns on stderr, exit 0
    const refused = await runAsync(["skills"], deps);

    // Assert
    expect(refused.code).toBe(0);
    expect(refused.err).toContain("Notas/Bad.md");
    expect(readFileSync(bad, "utf8")).toBe(badText);

    // Arrange: read-only directory causes atomic write failure
    writeFileSync(bad, "---\nlubu: [math]\n---\n# Valid\n");
    chmodSync(notesSubdir, 0o555);
    try {
      if (process.getuid?.() !== 0) {
        const failed = await runAsync(["skills"], deps);
        expect(failed.code).toBe(0);
        expect(failed.err).toContain("could not update vault notes");
        expect(failed.err).toContain("lubu vault export --notes");
      }
    } finally {
      chmodSync(notesSubdir, 0o755);
    }
  });

  it("plan command supports dry-run report new pending listing completion and skip", async () => {
    // Arrange
    const home = tempDir();
    writeFileSync(
      join(home, "config.yaml"),
      "handles:\n  codeforces: lubu-owner\n  atcoder: lubu-owner\nplan:\n  size: 4\n",
    );
    const deps = { ...DEPS, env: { LUBU_HOME: home } };
    await runAsync(["sync", "judges", "--only", "codeforces,cses"], deps);

    // Act
    const before = await runAsync(["plan"], deps);
    const dry = await runAsync(["plan", "--dry-run", "--report"], deps);
    const created = await runAsync(["plan", "--new", "--report"], deps);
    const listed = await runAsync(["plan", "--report"], deps);

    // Assert
    expect(before.code).toBe(0);
    expect(before.out).toContain("no pending plan items");
    expect(dry.code).toBe(0);
    expect(dry.out).toContain("study plan v3");
    expect(dry.out).toContain("candidates:");
    expect(dry.out).toContain("dry run: nothing was written");
    expect(created.code).toBe(0);
    expect(created.out).toContain("#1 [");
    expect(listed.code).toBe(0);
    expect(listed.out).toContain("#1 [");
    expect(listed.out).toContain("candidates:");

    // Skip item #1 and verify it disappears from pending list.
    const skipped = await runAsync(["plan", "--skip", "1"], deps);
    expect(skipped.code).toBe(0);
    expect(skipped.out).toContain("skipped #1");
    const afterSkip = await runAsync(["plan"], deps);
    expect(afterSkip.out).not.toContain("#1 [");
  });

  it("plan command shows recurring pitfalls from evaluations in every listing", async () => {
    // Arrange
    const home = tempDir();
    await seedEvaluations(home);
    const deps = { ...DEPS, env: { LUBU_HOME: home } };
    const footer =
      "recurring pitfalls: pit-overflow ×3 (last 2026-11-10) · pit-fast-io ×2 (last 2026-11-10)";

    // Act
    const pending = await runAsync(["plan"], deps);
    const dry = await runAsync(["plan", "--dry-run"], deps);
    const created = await runAsync(["plan", "--new"], deps);
    const listed = await runAsync(["plan", "--report"], deps);

    // Assert: precision has a single occurrence and stays out
    for (const result of [pending, dry, created, listed]) {
      expect(result.err).toBe("");
      expect(result.code).toBe(0);
      expect(result.out).toContain(footer);
      expect(result.out).not.toContain("pit-precision");
    }
  });

  it("skills and plan count manual causes with the evaluations", async () => {
    // Arrange: attempt 1 is corrected, attempt 3 stays unknown, attempt 4 was never evaluated
    const home = tempDir();
    await seedEvaluations(home);
    const db = openDatabase(join(home, "lubu.db"));
    const attempt = await db
      .insertInto("attempt")
      .values({
        problem_id: "cf:1A",
        origin: "cf-api",
        verdict: "WA",
        submitted_at: "2026-11-20T00:00:00.000Z",
        submitted_at_precision: "exact",
        created_at: "x",
      })
      .returning("id")
      .executeTakeFirstOrThrow();
    const causeDeps = { db, taxonomy: loadTaxonomy(), clock: DEPS.clock };
    for (const [attemptId, cause] of [
      [1, "pit-precision"],
      [3, "unknown"],
      [attempt.id, "pit-precision"],
    ] as const) {
      await recordCause(causeDeps, { attemptId, role: "failure", cause, note: null });
    }
    await db.destroy();
    const deps = { ...DEPS, env: { LUBU_HOME: home } };

    // Act
    const skills = await runAsync(["skills", "--dimension", "pitfall"], deps);
    const plan = await runAsync(["plan"], deps);

    // Assert
    expect(skills.err).toBe("");
    expect(skills.out).toContain("(2 attempts: 2 manual, 0 eval, last 2026-11-20)");
    expect(skills.out).toContain("(2 attempts: 0 manual, 2 eval, last 2026-11-10)");
    expect(plan.out).toContain(
      "recurring pitfalls: pit-precision ×2 (last 2026-11-20) · " +
        "pit-fast-io ×2 (last 2026-11-10) · pit-overflow ×2 (last 2026-11-10)",
    );
  });

  it("plan command without evaluations prints no pitfalls footer", async () => {
    // Arrange
    const deps = { ...DEPS, env: { LUBU_HOME: tempDir() } };

    // Act
    const pending = await runAsync(["plan"], deps);
    const dry = await runAsync(["plan", "--dry-run"], deps);

    // Assert
    expect(pending.out).not.toContain("recurring pitfalls");
    expect(dry.out).not.toContain("recurring pitfalls");
  });

  it("plan command rejects invalid flags and conflicting options", async () => {
    // Arrange
    const deps = { ...DEPS, env: { LUBU_HOME: tempDir() } };

    // Act
    const conflictNew = await runAsync(["plan", "--new", "--skip", "1"], deps);
    const conflictDry = await runAsync(["plan", "--dry-run", "--skip", "1"], deps);
    const badSkip = await runAsync(["plan", "--skip", "zero"], deps);
    const missing = await runAsync(["plan", "--skip", "999"], deps);

    // Assert
    expect(conflictNew.code).not.toBe(0);
    expect(conflictNew.err).toContain("--skip");
    expect(conflictDry.code).not.toBe(0);
    expect(conflictDry.err).toContain("--skip");
    expect(badSkip.code).not.toBe(0);
    expect(missing.code).not.toBe(0);
    expect(missing.err).toContain("not found");
  });

  it("estimate command estimates problems, reads config model and runs pilot", async () => {
    // Arrange
    const home = tempDir();
    await estimateHome(home);
    writeFileSync(join(home, "config.yaml"), "agents:\n  estimate:\n    model: cfg-est\n");
    const models: string[] = [];
    const deps = { ...DEPS, env: { LUBU_HOME: home }, runner: estimateRunner(models) };

    // Act
    const first = await runAsync(["estimate"], deps);
    const second = await runAsync(["estimate", "--report"], deps);
    const pilot = await runAsync(["estimate", "--pilot", "1", "--report"], deps);
    const pilotOnly = await runAsync(["estimate", "--pilot", "1", "--only", "cf"], deps);

    // Assert
    expect(first.err).toBe("");
    expect(first.code).toBe(0);
    expect(first.out).toContain("local: 1 estimated");
    expect(models).toEqual(["cfg-est", "cfg-est", "cfg-est"]);
    expect(second.out).toContain("1 cached");
    expect(pilot.code).toBe(0);
    expect(pilot.out).toContain("MAE ");
    expect(pilot.out).toContain("cf:10A");
    expect(pilotOnly.code).toBe(0);
  });

  it("estimate flags filter sites, read statements, handle string config and invalid config", async () => {
    // Arrange
    const home = tempDir();
    await estimateHome(home);
    const db = openDatabase(join(home, "lubu.db"));
    await db
      .insertInto("problem")
      .values({
        id: "cf:9999Z",
        site: "cf",
        code: "9999Z",
        name: "No code",
        created_at: "x",
        updated_at: "x",
      })
      .execute();
    await db.destroy();
    writeFileSync(join(home, "config.yaml"), "agents:\n  estimate: cfg-str\n");
    const models: string[] = [];
    const deps = { ...DEPS, env: { LUBU_HOME: home }, runner: estimateRunner(models) };

    const badHome = join(tempDir(), "not-a-dir");
    writeFileSync(badHome, "");

    // Act
    const dry = await runAsync(
      ["estimate", "--only", "cf,local", "--limit", "2", "--dry-run", "--force", "--report"],
      deps,
    );
    const broken = await runAsync(["estimate"], { ...DEPS, env: { LUBU_HOME: badHome } });

    // Assert
    expect(dry.code).toBe(0);
    expect(dry.out).toContain("cf:9999Z skipped: no AC code and no statement");
    expect(models).toEqual(["cfg-str"]);
    expect(broken.code).not.toBe(0);
    expect(broken.err).toContain("EEXIST");
  });

  it("estimate given a bad limit or pilot count exits non-zero", async () => {
    // Arrange
    const deps = { ...DEPS, env: { LUBU_HOME: tempDir() } };

    // Act
    const badLimit = await runAsync(["estimate", "--limit", "0"], deps);
    const badPilot = await runAsync(["estimate", "--pilot", "abc"], deps);

    // Assert
    expect(badLimit.code).not.toBe(0);
    expect(badPilot.code).not.toBe(0);
  });

  it("plan --new with notes configured writes proposal note and dry-run does not", async () => {
    // Arrange
    const home = tempDir();
    const vault = tempDir();
    writeFileSync(
      join(home, "config.yaml"),
      `notes: ${vault}\nhandles:\n  codeforces: lubu-owner\n  atcoder: lubu-owner\nplan:\n  size: 2\n`,
    );
    const deps = { ...DEPS, env: { LUBU_HOME: home } };
    await runAsync(["sync", "judges", "--only", "codeforces,cses"], deps);

    // Act & Assert
    const dry = await runAsync(["plan", "--dry-run"], deps);
    expect(dry.code).toBe(0);
    expect(existsSync(join(vault, "Propostas"))).toBe(false);

    const created = await runAsync(["plan", "--new"], deps);
    expect(created.code).toBe(0);
    const files = readdirSync(join(vault, "Propostas"));
    expect(files).toHaveLength(1);
    const content = readFileSync(join(vault, "Propostas", files[0] as string), "utf8");
    expect(content).toContain("generated_by: lubu");
    expect(content).toContain("- [ ]");
  });

  it("plan without flags reconciles completions and updates the proposal note", async () => {
    // Arrange
    const home = tempDir();
    const vault = tempDir();
    writeFileSync(
      join(home, "config.yaml"),
      `notes: ${vault}\nhandles:\n  codeforces: lubu-owner\n  atcoder: lubu-owner\nplan:\n  size: 2\n`,
    );
    const deps = { ...DEPS, env: { LUBU_HOME: home } };
    await runAsync(["sync", "judges", "--only", "codeforces,cses"], deps);
    await runAsync(["plan", "--new"], deps);
    const db = openDatabase(join(home, "lubu.db"));
    const item = await db
      .selectFrom("plan_item")
      .select(["id", "problem_id", "created_at"])
      .where("problem_id", "is not", null)
      .executeTakeFirstOrThrow();
    const later = new Date(Date.parse(item.created_at) + 60_000).toISOString();
    await db
      .insertInto("attempt")
      .values({
        problem_id: item.problem_id as string,
        origin: "submit",
        verdict: "AC",
        submitted_at: later,
        submitted_at_precision: "exact",
        created_at: later,
      })
      .execute();
    await db.destroy();

    // Act
    const res = await runAsync(["plan"], deps);

    // Assert
    expect(res.code).toBe(0);
    const file = readdirSync(join(vault, "Propostas"))[0] as string;
    const content = readFileSync(join(vault, "Propostas", file), "utf8");
    expect(content).toContain(`- [x] **#${item.id}**`);
    expect(content).toContain(`concluído em ${later.slice(0, 10)}`);
  });

  it("plan --skip updates the proposal note", async () => {
    // Arrange
    const home = tempDir();
    const vault = tempDir();
    mkdirSync(join(vault, "Notas"), { recursive: true });
    writeFileSync(join(vault, "Notas/Bad.md"), "---\nlubu: [nope]\n---\n");
    writeFileSync(
      join(home, "config.yaml"),
      `notes: ${vault}\nhandles:\n  codeforces: lubu-owner\n  atcoder: lubu-owner\nplan:\n  size: 2\n`,
    );
    const deps = { ...DEPS, env: { LUBU_HOME: home } };
    await runAsync(["sync", "judges", "--only", "codeforces,cses"], deps);
    await runAsync(["plan", "--new"], deps);

    // Act
    const skipped = await runAsync(["plan", "--skip", "1"], deps);

    // Assert
    expect(skipped.code).toBe(0);
    expect(skipped.err).toContain('unknown taxonomy id "nope"');
    const file = readdirSync(join(vault, "Propostas"))[0] as string;
    const content = readFileSync(join(vault, "Propostas", file), "utf8");
    expect(content).toContain("- [-] **#1**");
    expect(content).toContain("— pulado");
  });

  it("plan --new expires previous plan note and writes a new one", async () => {
    // Arrange
    const home = tempDir();
    const vault = tempDir();
    writeFileSync(
      join(home, "config.yaml"),
      `notes: ${vault}\nhandles:\n  codeforces: lubu-owner\n  atcoder: lubu-owner\nplan:\n  size: 2\n`,
    );
    const t1 = Date.UTC(2026, 10, 26, 10, 0, 0);
    const t2 = Date.UTC(2026, 10, 26, 14, 0, 0);
    const deps1 = { ...DEPS, clock: fixedClock(t1), env: { LUBU_HOME: home } };
    const deps2 = { ...DEPS, clock: fixedClock(t2), env: { LUBU_HOME: home } };
    await runAsync(["sync", "judges", "--only", "codeforces,cses"], deps1);
    await runAsync(["plan", "--new"], deps1);

    // Act
    const res = await runAsync(["plan", "--new"], deps2);

    // Assert
    expect(res.code).toBe(0);
    const files = readdirSync(join(vault, "Propostas")).sort();
    expect(files).toEqual(["2026-11-26-2.md", "2026-11-26.md"]);
    expect(readFileSync(join(vault, "Propostas/2026-11-26.md"), "utf8")).toContain("— expirado");
    expect(readFileSync(join(vault, "Propostas/2026-11-26-2.md"), "utf8")).toContain("- [ ]");
  });

  it("plan with failing vault write warns on stderr and still exits zero", async () => {
    // Arrange
    const home = tempDir();
    const missing = join(home, "missing-vault");
    writeFileSync(
      join(home, "config.yaml"),
      `notes: ${missing}\nhandles:\n  codeforces: lubu-owner\n  atcoder: lubu-owner\nplan:\n  size: 2\n`,
    );
    const deps = { ...DEPS, env: { LUBU_HOME: home } };
    await runAsync(["sync", "judges", "--only", "codeforces,cses"], deps);

    // Act
    const res = await runAsync(["plan", "--new"], deps);

    // Assert
    expect(res.code).toBe(0);
    expect(res.err).toContain("lubu vault export --proposals");
  });
});
