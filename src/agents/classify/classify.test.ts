import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Kysely } from "kysely";
import { afterEach, describe, expect, it } from "vitest";
import { fixedClock } from "../../core/clock.ts";
import { storeCode } from "../../store/code-store.ts";
import { migrateToLatest, openDatabase } from "../../store/db.ts";
import type { Database } from "../../store/schema.ts";
import { loadTaxonomy } from "../../taxonomy/load.ts";
import type { AgentCall, AgentResult, AgentRunner } from "../runner.ts";
import { classifyProblems, type ClassifyOptions, type ClassifyReport } from "./classify.ts";
import type { Candidate } from "./input.ts";
import { PROMPT_ID, promptProblemIds } from "./prompt.ts";
import type { Labelling } from "./schema.ts";

const NOW = Date.UTC(2026, 10, 26, 12);
const STAMP = new Date(NOW).toISOString();
const TAXONOMY = loadTaxonomy();
const MODELS = { simple: "model-simple", strong: "model-strong" };
const STATEMENT = "SECRET-STATEMENT-TEXT of the problem.";

const dbs: Kysely<Database>[] = [];
const dirs: string[] = [];
afterEach(async () => {
  for (const db of dbs.splice(0)) await db.destroy();
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

interface Ctx {
  db: Kysely<Database>;
  dataDir: string;
}

/** cf:2171A and cses:1072 have AC code; cf:2171B only an API AC; spoj:x has nothing. */
async function setup(): Promise<Ctx> {
  const db = openDatabase(":memory:");
  dbs.push(db);
  await migrateToLatest(db);
  const dataDir = mkdtempSync(join(tmpdir(), "lubu-classify-"));
  dirs.push(dataDir);
  for (const id of ["cf:2171A", "cf:2171B", "cses:1072", "spoj:x"]) {
    await db
      .insertInto("problem")
      .values({
        id,
        site: id.slice(0, id.indexOf(":")),
        code: id.slice(id.indexOf(":") + 1),
        name: `Problem ${id}`,
        created_at: STAMP,
        updated_at: STAMP,
      })
      .execute();
  }
  await addAc({ db, dataDir }, "cf:2171A", "int main() { return 1; }");
  await addAc({ db, dataDir }, "cses:1072", "int main() { return 2; }");
  await db
    .insertInto("attempt")
    .values({
      problem_id: "cf:2171B",
      origin: "cf-api",
      verdict: "AC",
      external_id: "9",
      created_at: STAMP,
    })
    .execute();
  return { db, dataDir };
}

async function addAc(ctx: Ctx, problemId: string, code: string): Promise<void> {
  const stored = storeCode(ctx.dataDir, Buffer.from(code), "cpp");
  await ctx.db
    .insertInto("attempt")
    .values({
      problem_id: problemId,
      origin: "comp",
      verdict: "AC",
      code_sha256: stored.sha256,
      code_path: stored.path,
      language: "C++",
      created_at: STAMP,
    })
    .execute();
}

function good(confidence = 0.9): Omit<Labelling, never> {
  return {
    subject: {
      primary: [{ node: "dijkstra", confidence }],
      secondary: [{ node: "graphs", confidence: 0.5 }],
    },
    idea: { primary: [{ node: "idea-exchange-argument", confidence: 0.7 }], secondary: [] },
  };
}

const BAD: Labelling = {
  subject: { primary: [{ node: "no-such-node", confidence: 0.9 }], secondary: [] },
  idea: { primary: [], secondary: [] },
};

interface SeenCall {
  model: string;
  effort: string;
  ids: string[];
  prompt: string;
}

/**
 * An in-process runner: `answer` gives, per problem of the call, its
 * labelling (or null to leave it out), or a whole failed/quota result.
 */
function fakeRunner(
  answer: (id: string, call: SeenCall, n: number) => Labelling | null = () => good(),
  whole?: (call: SeenCall, n: number) => AgentResult<unknown> | null,
): AgentRunner & { calls: SeenCall[] } {
  const calls: SeenCall[] = [];
  return {
    agent: "agy",
    calls,
    run<T>(call: AgentCall<T>): Promise<AgentResult<T>> {
      const seen = {
        model: call.model,
        effort: call.effort,
        ids: promptProblemIds(call.prompt),
        prompt: call.prompt,
      };
      calls.push(seen);
      const n = calls.length;
      const forced = whole?.(seen, n) ?? null;
      if (forced !== null) return Promise.resolve(forced as AgentResult<T>);
      const results = seen.ids.flatMap((id) => {
        const l = answer(id, seen, n);
        return l === null ? [] : [{ problem: id, ...l }];
      });
      const raw = JSON.stringify({ results });
      const parsed = call.schema.safeParse({ results });
      return Promise.resolve(
        parsed.success
          ? {
              status: "ok",
              output: parsed.data,
              raw,
              usage: { inputTokens: 100, outputTokens: 10 },
            }
          : { status: "invalid-output", raw, error: parsed.error.message },
      );
    },
  };
}

function classify(
  ctx: Ctx,
  runner: AgentRunner,
  extra: Partial<ClassifyOptions> = {},
): Promise<ClassifyReport> {
  return classifyProblems({
    db: ctx.db,
    dataDir: ctx.dataDir,
    taxonomy: TAXONOMY,
    runner,
    clock: fixedClock(NOW),
    models: MODELS,
    statement: (c: Candidate) => Promise.resolve(c.problemId === "cf:2171B" ? STATEMENT : null),
    ...extra,
  });
}

const labelsOf = (ctx: Ctx, id: string) =>
  ctx.db
    .selectFrom("problem_label")
    .selectAll()
    .where("problem_id", "=", id)
    .orderBy("node_id")
    .execute();

describe("classify problems", () => {
  it("classify sends batches by tier and writes runs, items and labels", async () => {
    // Arrange
    const ctx = await setup();
    const runner = fakeRunner();

    // Act
    const report = await classify(ctx, runner);

    // Assert
    expect(runner.calls.map((c) => [c.model, c.ids])).toEqual([
      ["model-simple", ["cf:2171A", "cses:1072"]],
      ["model-strong", ["cf:2171B"]],
    ]);
    expect(runner.calls[0]?.prompt).toContain("int main() { return 1; }");
    expect(runner.calls[1]?.prompt).toContain(STATEMENT);
    const runs = await ctx.db.selectFrom("agent_run").selectAll().orderBy("id").execute();
    expect(runs).toMatchObject([
      {
        agent: "agy",
        model: "model-simple",
        prompt_id: PROMPT_ID,
        status: "ok",
        started_at: STAMP,
        finished_at: STAMP,
      },
      { agent: "agy", model: "model-strong", prompt_id: PROMPT_ID, status: "ok" },
    ]);
    const items = await ctx.db
      .selectFrom("agent_run_item")
      .selectAll()
      .orderBy("problem_id")
      .execute();
    expect(items.map((i) => [i.problem_id, i.agent_run_id, i.status])).toEqual([
      ["cf:2171A", runs[0]?.id, "ok"],
      ["cf:2171B", runs[1]?.id, "ok"],
      ["cses:1072", runs[0]?.id, "ok"],
    ]);
    expect(await labelsOf(ctx, "cf:2171A")).toMatchObject([
      {
        node_id: "dijkstra",
        role: "primary",
        confidence: 0.9,
        source: "agent",
        agent_run_id: runs[0]?.id,
      },
      { node_id: "graphs", role: "secondary", confidence: 0.5, source: "agent" },
      { node_id: "idea-exchange-argument", role: "primary", taxonomy_version: TAXONOMY.version },
    ]);
    expect(report.outcomes.find((o) => o.problemId === "spoj:x")).toEqual({
      problemId: "spoj:x",
      site: "spoj",
      status: "skipped",
      reason: "no AC code and no statement",
    });
  });

  it("classify with a smaller batch splits the calls", async () => {
    // Arrange
    const ctx = await setup();
    const runner = fakeRunner();

    // Act
    await classify(ctx, runner, { batch: { simple: 1, strong: 4 } });

    // Assert
    expect(runner.calls.map((c) => c.ids)).toEqual([["cf:2171A"], ["cses:1072"], ["cf:2171B"]]);
  });

  it("classify given an invalid item keeps the others of the batch and escalates it after two tries", async () => {
    // Arrange
    const ctx = await setup();
    const runner = fakeRunner((id, call) =>
      id === "cses:1072" && call.model === "model-simple" ? BAD : good(),
    );

    // Act
    const report = await classify(ctx, runner, { only: ["cf", "cses"] });

    // Assert
    expect(runner.calls.map((c) => [c.model, c.ids])).toEqual([
      ["model-simple", ["cf:2171A", "cses:1072"]],
      ["model-simple", ["cses:1072"]],
      ["model-strong", ["cf:2171B", "cses:1072"]],
    ]);
    expect(await labelsOf(ctx, "cf:2171A")).toHaveLength(3);
    const items = await ctx.db
      .selectFrom("agent_run_item")
      .select(["status", "error"])
      .where("problem_id", "=", "cses:1072")
      .orderBy("agent_run_id")
      .execute();
    expect(items.map((i) => i.status)).toEqual(["invalid-output", "invalid-output", "ok"]);
    expect(items[0]?.error).toContain("unknown node no-such-node");
    expect(report.outcomes.find((o) => o.problemId === "cses:1072")).toMatchObject({
      status: "classified",
      tier: "strong",
      escalated: true,
    });
  });

  it("classify escalates a low confidence answer to the strong model", async () => {
    // Arrange
    const ctx = await setup();
    const runner = fakeRunner((id, call) =>
      good(id === "cf:2171A" && call.model === "model-simple" ? 0.4 : 0.9),
    );

    // Act
    await classify(ctx, runner, { only: ["cf"] });

    // Assert
    expect(runner.calls.map((c) => [c.model, c.ids])).toEqual([
      ["model-simple", ["cf:2171A"]],
      ["model-strong", ["cf:2171B", "cf:2171A"]],
    ]);
    const primary = (await labelsOf(ctx, "cf:2171A")).find((l) => l.node_id === "dijkstra");
    expect(primary?.confidence).toBe(0.9);
    expect(await ctx.db.selectFrom("agent_run").select("id").execute()).toHaveLength(2);
  });

  it("classify leaves out a problem missing from the answer and retries it", async () => {
    // Arrange
    const ctx = await setup();
    const runner = fakeRunner((id, _call, n) => (id === "cses:1072" && n === 1 ? null : good()));

    // Act
    await classify(ctx, runner, { only: ["cses", "cf"] });

    // Assert
    const statuses = await ctx.db
      .selectFrom("agent_run_item")
      .select("status")
      .where("problem_id", "=", "cses:1072")
      .orderBy("agent_run_id")
      .execute();
    expect(statuses.map((s) => s.status)).toEqual(["missing", "ok"]);
  });

  it("classify a second time calls nothing", async () => {
    // Arrange
    const ctx = await setup();
    await classify(ctx, fakeRunner());
    const runner = fakeRunner();

    // Act
    const report = await classify(ctx, runner);

    // Assert
    expect(runner.calls).toEqual([]);
    expect(report.outcomes.filter((o) => o.status === "cached").map((o) => o.problemId)).toEqual([
      "cf:2171A",
      "cf:2171B",
      "cses:1072",
    ]);
  });

  it("classify calls again after the input changed, with force or for another prompt version", async () => {
    // Arrange
    const ctx = await setup();
    await classify(ctx, fakeRunner(), { only: ["cf", "cses"] });
    await addAc(ctx, "cses:1072", "int main() { return 3; }");
    await ctx.db
      .updateTable("agent_run")
      .set({ prompt_version: 99 })
      .where("model", "=", "model-strong")
      .execute();
    const changed = fakeRunner();
    const forced = fakeRunner();

    // Act
    await classify(ctx, changed);
    await classify(ctx, forced, { force: true, only: ["cf"] });

    // Assert
    expect(changed.calls.map((c) => c.ids)).toEqual([["cses:1072"], ["cf:2171B"]]);
    expect(forced.calls.map((c) => c.ids)).toEqual([["cf:2171A"], ["cf:2171B"]]);
  });

  it("classify replaces earlier agent labels of the same prompt and keeps other sources", async () => {
    // Arrange
    const ctx = await setup();
    await ctx.db
      .insertInto("problem_label")
      .values({
        problem_id: "cf:2171A",
        node_id: "greedy",
        role: "primary",
        confidence: 1,
        source: "manual",
        taxonomy_version: TAXONOMY.version,
        created_at: STAMP,
      })
      .execute();
    await classify(ctx, fakeRunner(), { only: ["cf"] });
    const other: Labelling = {
      subject: { primary: [{ node: "binary-search", confidence: 0.8 }], secondary: [] },
      idea: { primary: [], secondary: [] },
    };

    // Act
    await classify(
      ctx,
      fakeRunner(() => other),
      { only: ["cf"], force: true },
    );

    // Assert
    expect((await labelsOf(ctx, "cf:2171A")).map((l) => [l.node_id, l.source])).toEqual([
      ["binary-search", "agent"],
      ["greedy", "manual"],
    ]);
  });

  it("classify stops at the usage limit and a new run continues", async () => {
    // Arrange
    const ctx = await setup();
    const limited = fakeRunner(undefined, (_call, n) =>
      n === 2 ? { status: "quota", raw: "", error: "quota exceeded" } : null,
    );

    // Act
    const first = await classify(ctx, limited, { batch: { simple: 1, strong: 1 } });
    const labelledAfterFirst = await labelsOf(ctx, "cses:1072");
    const rest = fakeRunner();
    const second = await classify(ctx, rest, { batch: { simple: 1, strong: 1 } });

    // Assert
    expect(first.stoppedByQuota).toBe(true);
    expect(first.outcomes.filter((o) => o.status === "pending").map((o) => o.problemId)).toEqual([
      "cf:2171B",
      "cses:1072",
    ]);
    expect(labelledAfterFirst).toEqual([]);
    expect(rest.calls.map((c) => c.ids)).toEqual([["cses:1072"], ["cf:2171B"]]);
    expect(second.stoppedByQuota).toBe(false);
  });

  it("classify records a failed call and reports its problems as failed", async () => {
    // Arrange
    const ctx = await setup();
    const runner = fakeRunner(undefined, (call) =>
      call.model === "model-strong" ? { status: "failed", raw: "", error: "exit code 3" } : null,
    );

    // Act
    const report = await classify(ctx, runner);

    // Assert
    expect(report.outcomes.find((o) => o.problemId === "cf:2171B")).toMatchObject({
      status: "failed",
      reason: "exit code 3",
    });
    const failed = await ctx.db
      .selectFrom("agent_run")
      .selectAll()
      .where("status", "=", "failed")
      .execute();
    expect(failed).toMatchObject([
      { model: "model-strong", error: "exit code 3", output_json: null },
    ]);
  });

  it("classify never writes a statement to disk or database", async () => {
    // Arrange
    const ctx = await setup();

    // Act
    await classify(ctx, fakeRunner());

    // Assert
    const tables = ["problem", "attempt", "problem_label", "agent_run", "agent_run_item"] as const;
    const dump = JSON.stringify(
      await Promise.all(tables.map((t) => ctx.db.selectFrom(t).selectAll().execute())),
    );
    expect(dump).not.toContain("SECRET-STATEMENT-TEXT");
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const path = join(dir, entry.name);
        if (entry.isDirectory()) walk(path);
        else files.push(readFileSync(path, "utf8"));
      }
    };
    walk(ctx.dataDir);
    expect(files.join("\n")).not.toContain("SECRET-STATEMENT-TEXT");
  });

  it("classify in dry run writes nothing and returns the labels", async () => {
    // Arrange
    const ctx = await setup();

    // Act
    const report = await classify(ctx, fakeRunner(), { dryRun: true });

    // Assert
    expect(report.dryRun).toBe(true);
    expect(await ctx.db.selectFrom("agent_run").selectAll().execute()).toEqual([]);
    expect(await labelsOf(ctx, "cf:2171A")).toEqual([]);
    expect(report.outcomes.find((o) => o.problemId === "cf:2171A")).toMatchObject({
      status: "classified",
      tier: "simple",
      model: "model-simple",
      labelling: good(),
    });
  });

  it("classify with a forced tier sends every problem to that tier's model", async () => {
    // Arrange
    const ctx = await setup();
    const runner = fakeRunner();

    // Act
    await classify(ctx, runner, { tier: "simple", dryRun: true });

    // Assert
    expect(runner.calls.map((c) => [c.model, c.ids])).toEqual([
      ["model-simple", ["cf:2171A", "cf:2171B", "cses:1072"]],
    ]);
    expect(runner.calls[0]?.prompt).toContain(STATEMENT);
  });

  it("classify with a limit handles only the first problems", async () => {
    // Arrange
    const ctx = await setup();
    const runner = fakeRunner();

    // Act
    const report = await classify(ctx, runner, { limit: 1 });

    // Assert
    expect(runner.calls.map((c) => c.ids)).toEqual([["cf:2171A"]]);
    expect(report.outcomes.map((o) => o.problemId)).toEqual(["cf:2171A"]);
  });
});
