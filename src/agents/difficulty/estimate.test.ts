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
import { estimateDifficulties, type EstimateOptions, type EstimateReport } from "./estimate.ts";
import { PROMPT_ID, promptEstimateProblemIds } from "./prompt.ts";

const NOW = Date.UTC(2026, 10, 27, 12);
const STAMP = new Date(NOW).toISOString();
const TAXONOMY = loadTaxonomy();
const STATEMENT = "SECRET-ESTIMATE-STATEMENT of the problem.";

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

async function setup(): Promise<Ctx> {
  const db = openDatabase(":memory:");
  dbs.push(db);
  await migrateToLatest(db);
  const dataDir = mkdtempSync(join(tmpdir(), "lubu-estimate-"));
  dirs.push(dataDir);

  const problems: [string, number | null, string | null][] = [
    ["cf:100A", 1400, "cf-rating"],
    ["cf:101A", 1600, "cf-rating"],
    ["cf:200B", null, null],
    ["atcoder:abc1_a", 400, "atcoder-difficulty"],
    ["atcoder:abc2_h", null, null],
    ["cses:1068", null, null],
    ["local:l1", null, null],
    ["gempro:g1", null, null],
    ["dmoj:d1", null, null],
  ];
  for (const [id, difficulty, difficulty_scale] of problems) {
    await db
      .insertInto("problem")
      .values({
        id,
        site: id.slice(0, id.indexOf(":")),
        code: id.slice(id.indexOf(":") + 1),
        name: `Problem ${id}`,
        difficulty,
        difficulty_scale,
        created_at: STAMP,
        updated_at: STAMP,
      })
      .execute();
  }
  const ctx = { db, dataDir };
  await addAc(ctx, "cf:100A", "int ref1() { return 1; }");
  await addAc(ctx, "cf:101A", "int ref2() { return 2; }");
  await addAc(ctx, "atcoder:abc1_a", "int ac1() { return 3; }");
  await addAc(ctx, "cses:1068", "int cses1() { return 4; }");
  await addAc(ctx, "local:l1", "int local1() { return 5; }");
  await addAc(ctx, "gempro:g1", "int gem1() { return 6; }");
  await addAc(ctx, "dmoj:d1", "int dmoj1() { return 7; }");
  return ctx;
}

interface SeenCall {
  model: string;
  ids: string[];
  prompt: string;
}

interface FakeItemAnswer {
  rating: number;
  confidence: number;
  comparable: string[];
  reason: string;
}

function fakeRunner(
  answer: (id: string, call: SeenCall, n: number) => FakeItemAnswer | null = () => ({
    rating: 1500,
    confidence: 0.8,
    comparable: ["cf:100A"],
    reason: "similar to cf:100A",
  }),
  whole?: (call: SeenCall, n: number) => AgentResult<unknown> | null,
): AgentRunner & { calls: SeenCall[] } {
  const calls: SeenCall[] = [];
  return {
    agent: "agy",
    calls,
    run<T>(call: AgentCall<T>): Promise<AgentResult<T>> {
      const seen: SeenCall = {
        model: call.model,
        ids: promptEstimateProblemIds(call.prompt),
        prompt: call.prompt,
      };
      calls.push(seen);
      const override = whole?.(seen, calls.length);
      if (override !== undefined && override !== null) {
        return Promise.resolve(override as AgentResult<T>);
      }
      const results = seen.ids.flatMap((problem) => {
        const a = answer(problem, seen, calls.length);
        return a === null ? [] : [{ problem, ...a }];
      });
      const raw = JSON.stringify({ results });
      const parsed = call.schema.safeParse({ results });
      return Promise.resolve(
        parsed.success
          ? {
              status: "ok",
              output: parsed.data,
              raw,
              usage: { inputTokens: 100, outputTokens: 20 },
            }
          : { status: "invalid-output", raw, error: parsed.error.message },
      );
    },
  };
}

function runEstimate(
  ctx: Ctx,
  runner: AgentRunner,
  extra: Partial<EstimateOptions> = {},
): Promise<EstimateReport> {
  return estimateDifficulties({
    db: ctx.db,
    dataDir: ctx.dataDir,
    taxonomy: TAXONOMY,
    runner,
    clock: fixedClock(NOW),
    model: "model-est",
    statement: (c) => Promise.resolve(c.problemId === "cf:200B" ? STATEMENT : null),
    ...extra,
  });
}

describe("estimateDifficulties", () => {
  it("estimate targets local, gempro, dmoj and unrated cf and atcoder, excluding cses and rated problems", async () => {
    // Arrange
    const ctx = await setup();
    const runner = fakeRunner();

    // Act
    const report = await runEstimate(ctx, runner);

    // Assert
    const ids = report.outcomes.map((o) => o.problemId);
    expect(ids).toEqual(["atcoder:abc2_h", "cf:200B", "dmoj:d1", "gempro:g1", "local:l1"]);
    expect(report.outcomes.find((o) => o.problemId === "atcoder:abc2_h")?.status).toBe("skipped");
    expect(report.outcomes.filter((o) => o.status === "estimated").map((o) => o.problemId)).toEqual(
      ["cf:200B", "dmoj:d1", "gempro:g1", "local:l1"],
    );
  });

  it("estimate records difficulty_estimate and reuses cache on second run", async () => {
    // Arrange
    const ctx = await setup();
    const firstRunner = fakeRunner();
    const secondRunner = fakeRunner();

    // Act
    await runEstimate(ctx, firstRunner);
    const second = await runEstimate(ctx, secondRunner);

    // Assert
    expect(firstRunner.calls).toHaveLength(1);
    expect(secondRunner.calls).toEqual([]);
    expect(second.outcomes.filter((o) => o.status === "cached")).toHaveLength(4);
    const rows = await ctx.db
      .selectFrom("difficulty_estimate")
      .selectAll()
      .orderBy("problem_id")
      .execute();
    expect(rows.map((r) => [r.problem_id, r.rating, r.confidence])).toEqual([
      ["cf:200B", 1500, 0.8],
      ["dmoj:d1", 1500, 0.8],
      ["gempro:g1", 1500, 0.8],
      ["local:l1", 1500, 0.8],
    ]);
    const runs = await ctx.db.selectFrom("agent_run").selectAll().execute();
    expect(runs).toMatchObject([{ prompt_id: PROMPT_ID, prompt_version: 1, status: "ok" }]);
  });

  it("estimate never writes to problem.difficulty and appends new row on force", async () => {
    // Arrange
    const ctx = await setup();
    await runEstimate(ctx, fakeRunner(), { only: ["local"] });

    // Act
    await runEstimate(
      ctx,
      fakeRunner(() => ({
        rating: 1700,
        confidence: 0.9,
        comparable: ["cf:101A"],
        reason: "harder",
      })),
      { only: ["local"], force: true },
    );

    // Assert
    const p = await ctx.db
      .selectFrom("problem")
      .select(["difficulty", "difficulty_scale"])
      .where("id", "=", "local:l1")
      .executeTakeFirstOrThrow();
    expect(p).toEqual({ difficulty: null, difficulty_scale: null });
    const rows = await ctx.db
      .selectFrom("difficulty_estimate")
      .select(["rating", "created_at"])
      .where("problem_id", "=", "local:l1")
      .orderBy("id")
      .execute();
    expect(rows.map((r) => r.rating)).toEqual([1500, 1700]);
  });

  it("estimate never writes a statement to disk or database", async () => {
    // Arrange
    const ctx = await setup();

    // Act
    await runEstimate(ctx, fakeRunner(), { only: ["cf"] });

    // Assert
    const tables = [
      "problem",
      "attempt",
      "agent_run",
      "agent_run_item",
      "difficulty_estimate",
    ] as const;
    const dump = JSON.stringify(
      await Promise.all(tables.map((t) => ctx.db.selectFrom(t).selectAll().execute())),
    );
    expect(dump).not.toContain(STATEMENT);
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const path = join(dir, entry.name);
        if (entry.isDirectory()) walk(path);
        else files.push(readFileSync(path, "utf8"));
      }
    };
    walk(ctx.dataDir);
    expect(files.join("\n")).not.toContain(STATEMENT);
  });

  it("estimate retries invalid output and skips problem without code or statement", async () => {
    // Arrange
    const ctx = await setup();
    const runner = fakeRunner((id, _call, n) =>
      id === "local:l1" && n === 1
        ? { rating: 1550, confidence: 0.8, comparable: ["cf:100A"], reason: "bad rating" }
        : { rating: 1500, confidence: 0.8, comparable: ["cf:100A"], reason: "ok" },
    );

    // Act
    const report = await runEstimate(ctx, runner, { only: ["local", "atcoder"] });

    // Assert
    expect(runner.calls).toHaveLength(2);
    expect(report.outcomes).toEqual([
      {
        problemId: "atcoder:abc2_h",
        site: "atcoder",
        status: "skipped",
        reason: "no AC code and no statement",
      },
      {
        problemId: "local:l1",
        site: "local",
        status: "estimated",
        rating: 1500,
        confidence: 0.8,
        comparable: ["cf:100A"],
        reason: "ok",
      },
    ]);
  });

  it("estimate stops at the usage limit and continues on the next run", async () => {
    // Arrange
    const ctx = await setup();
    const limited = fakeRunner(undefined, (_call, n) =>
      n === 2 ? { status: "quota", raw: "", error: "quota exceeded" } : null,
    );

    // Act
    const first = await runEstimate(ctx, limited, { only: ["local", "gempro"], batch: 1 });
    const secondRunner = fakeRunner();
    const second = await runEstimate(ctx, secondRunner, { only: ["local", "gempro"], batch: 1 });

    // Assert
    expect(first.stoppedByQuota).toBe(true);
    expect(first.outcomes).toContainEqual({
      problemId: "local:l1",
      site: "local",
      status: "pending",
    });
    expect(second.stoppedByQuota).toBe(false);
    expect(secondRunner.calls.map((c) => c.ids)).toEqual([["local:l1"]]);
  });

  it("estimate in dry run writes nothing and returns the estimates", async () => {
    // Arrange
    const ctx = await setup();

    // Act
    const report = await runEstimate(ctx, fakeRunner(), { only: ["local"], dryRun: true });

    // Assert
    expect(report.dryRun).toBe(true);
    expect(await ctx.db.selectFrom("difficulty_estimate").selectAll().execute()).toEqual([]);
    expect(await ctx.db.selectFrom("agent_run").selectAll().execute()).toEqual([]);
    expect(report.outcomes[0]).toMatchObject({
      problemId: "local:l1",
      status: "estimated",
      rating: 1500,
    });
  });

  it("estimate handles failed calls, missing items, double invalid answers, limit and skill center", async () => {
    // Arrange
    const ctx = await setup();
    await ctx.db
      .insertInto("contest")
      .values({ id: "cf:100", site: "cf", name: "Round 100", created_at: STAMP, updated_at: STAMP })
      .execute();
    await ctx.db
      .updateTable("problem")
      .set({ contest_id: "cf:100", idx: "A" })
      .where("id", "=", "cf:100A")
      .execute();
    await ctx.db
      .insertInto("problem_label")
      .values({
        problem_id: "local:l1",
        node_id: "dp",
        role: "primary",
        confidence: 0.9,
        source: "judge-tag",
        source_detail: "codeforces:dp",
        taxonomy_version: TAXONOMY.version,
        created_at: STAMP,
      })
      .execute();
    await ctx.db
      .insertInto("skill_estimate")
      .values({
        node_id: "dp",
        model_version: 1,
        computed_at: STAMP,
        value: 1700,
        uncertainty: 100,
        evidence_count: 5,
        taxonomy_version: TAXONOMY.version,
      })
      .execute();

    const failRunner = fakeRunner(undefined, () => ({
      status: "failed",
      raw: "",
      error: "boom",
    }));
    const missingTwice = fakeRunner(() => null);
    const badEnvelope = fakeRunner(undefined, () => ({
      status: "invalid-output",
      raw: "bad",
      error: "bad json",
    }));

    // Act
    const failed = await runEstimate(ctx, failRunner, { only: ["local"], limit: 1 });
    const missed = await runEstimate(ctx, missingTwice, { only: ["dmoj"] });
    const bad = await runEstimate(ctx, badEnvelope, { only: ["gempro"] });
    const empty = await runEstimate(ctx, fakeRunner(), { only: ["cses"] });

    // Assert
    expect(failed.outcomes[0]).toMatchObject({ status: "failed", reason: "boom" });
    expect(missed.outcomes[0]?.status).toBe("failed");
    expect(bad.outcomes[0]?.status).toBe("failed");
    expect(empty.outcomes).toEqual([]);

    const firstLimit = await runEstimate(ctx, fakeRunner(), {
      only: ["local", "gempro", "dmoj"],
      force: true,
      limit: 1,
    });
    const secondLimit = await runEstimate(ctx, fakeRunner(), {
      only: ["local", "gempro", "dmoj"],
      limit: 1,
    });
    expect(firstLimit.outcomes.filter((o) => o.status === "estimated")).toHaveLength(1);
    expect(secondLimit.outcomes.filter((o) => o.status === "estimated")).toHaveLength(1);
    expect(secondLimit.outcomes.filter((o) => o.status === "cached")).toHaveLength(1);
  });
});
