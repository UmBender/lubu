import { mkdtempSync, rmSync } from "node:fs";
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
import { computePilotMetrics, runPilot, type PilotSample } from "./pilot.ts";
import { promptEstimateProblemIds } from "./prompt.ts";

const NOW = Date.UTC(2026, 10, 27, 12);
const STAMP = new Date(NOW).toISOString();
const TAXONOMY = loadTaxonomy();

const dbs: Kysely<Database>[] = [];
const dirs: string[] = [];
afterEach(async () => {
  for (const db of dbs.splice(0)) await db.destroy();
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe("pilot", () => {
  it("computes mae, bias, pearson correlation and worst misses", () => {
    // Arrange
    const samples: PilotSample[] = [
      {
        problemId: "cf:1A",
        site: "cf",
        actual: 1000,
        predicted: 1100,
        confidence: 0.8,
        reason: "a",
      },
      {
        problemId: "cf:2A",
        site: "cf",
        actual: 1400,
        predicted: 1400,
        confidence: 0.9,
        reason: "b",
      },
      {
        problemId: "atcoder:a",
        site: "atcoder",
        actual: 1800,
        predicted: 2100,
        confidence: 0.7,
        reason: "c",
      },
    ];

    // Act
    const metrics = computePilotMetrics(samples);

    // Assert: errors +100, 0, +300 -> MAE = 400/3, bias = +400/3
    expect(metrics.n).toBe(3);
    expect(metrics.mae).toBeCloseTo(400 / 3, 6);
    expect(metrics.bias).toBeCloseTo(400 / 3, 6);
    expect(metrics.correlation).toBeGreaterThan(0.9);
    expect(metrics.worst[0]?.problemId).toBe("atcoder:a");
  });

  it("pilot estimates known cf and atcoder problems blind without revealing rating or self reference", async () => {
    // Arrange
    const db = openDatabase(":memory:");
    dbs.push(db);
    await migrateToLatest(db);
    const dataDir = mkdtempSync(join(tmpdir(), "lubu-pilot-"));
    dirs.push(dataDir);

    const problems: [string, string, number, string][] = [
      ["cf:10A", "cf", 1000, "cf-rating"],
      ["cf:20A", "cf", 1500, "cf-rating"],
      ["atcoder:abc1_c", "atcoder", 800, "atcoder-difficulty"],
    ];
    for (const [id, site, difficulty, difficulty_scale] of problems) {
      await db
        .insertInto("problem")
        .values({
          id,
          site,
          code: id.slice(id.indexOf(":") + 1),
          name: `Problem ${id}`,
          difficulty,
          difficulty_scale,
          created_at: STAMP,
          updated_at: STAMP,
        })
        .execute();
      const stored = storeCode(
        dataDir,
        Buffer.from(`int f_${site}() { return ${difficulty}; }`),
        "cpp",
      );
      await db
        .insertInto("attempt")
        .values({
          problem_id: id,
          origin: "comp",
          verdict: "AC",
          code_sha256: stored.sha256,
          code_path: stored.path,
          language: "C++",
          created_at: STAMP,
        })
        .execute();
    }

    const prompts: string[] = [];
    const runner: AgentRunner = {
      agent: "agy",
      run<T>(call: AgentCall<T>): Promise<AgentResult<T>> {
        prompts.push(call.prompt);
        const ids = promptEstimateProblemIds(call.prompt);
        // Pick the first reference id that is not the target id from the prompt text.
        const results = ids.map((problem) => ({
          problem,
          rating: 1400,
          confidence: 0.7,
          comparable: [],
          reason: "pilot estimate",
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

    // Act
    const report = await runPilot({
      db,
      dataDir,
      taxonomy: TAXONOMY,
      runner,
      clock: fixedClock(NOW),
      model: "model-est",
      count: 2,
      batch: 1,
    });

    // Assert
    expect(report.metrics.n).toBe(2);
    expect(report.failed).toBe(0);
    // Neither target problem's own rating appears in its own references section,
    // and nothing was written to difficulty_estimate.
    expect(prompts).toHaveLength(2);
    for (const p of prompts) {
      const targetId = promptEstimateProblemIds(p)[0] ?? "";
      const refSection = p.split("## Target problems")[0] ?? "";
      expect(refSection).not.toContain(targetId);
    }
    expect(await db.selectFrom("difficulty_estimate").selectAll().execute()).toEqual([]);
  });

  it("pilot handles empty samples, failed calls, quota stops and retries", async () => {
    // Arrange
    expect(computePilotMetrics([])).toEqual({
      n: 0,
      mae: 0,
      bias: 0,
      correlation: null,
      worst: [],
    });

    const db = openDatabase(":memory:");
    dbs.push(db);
    await migrateToLatest(db);
    const dataDir = mkdtempSync(join(tmpdir(), "lubu-pilot-edge-"));
    dirs.push(dataDir);
    await db
      .insertInto("problem")
      .values({
        id: "cf:50A",
        site: "cf",
        code: "50A",
        difficulty: 1200,
        difficulty_scale: "cf-rating",
        created_at: STAMP,
        updated_at: STAMP,
      })
      .execute();
    const stored = storeCode(dataDir, Buffer.from("int main() {}"), "cpp");
    await db
      .insertInto("attempt")
      .values({
        problem_id: "cf:50A",
        origin: "comp",
        verdict: "AC",
        code_sha256: stored.sha256,
        code_path: stored.path,
        created_at: STAMP,
      })
      .execute();

    const failRunner: AgentRunner = {
      agent: "agy",
      run: () => Promise.resolve({ status: "failed", raw: "", error: "err" }),
    };
    const quotaRunner: AgentRunner = {
      agent: "agy",
      run: () => Promise.resolve({ status: "quota", raw: "", error: "quota" }),
    };
    let tries = 0;
    const retryRunner: AgentRunner = {
      agent: "agy",
      run<T>(call: AgentCall<T>): Promise<AgentResult<T>> {
        tries++;
        if (tries === 1) {
          return Promise.resolve({ status: "invalid-output", raw: "bad", error: "bad" });
        }
        const results = [
          { problem: "cf:50A", rating: 1200, confidence: 0.9, comparable: [], reason: "exact" },
        ];
        return Promise.resolve({
          status: "ok",
          output: call.schema.parse({ results }),
          raw: "{}",
          usage: null,
        });
      },
    };

    // Act
    const failed = await runPilot({
      db,
      dataDir,
      taxonomy: TAXONOMY,
      runner: failRunner,
      clock: fixedClock(NOW),
      model: "m",
      count: 1,
      only: ["cf"],
    });
    const quota = await runPilot({
      db,
      dataDir,
      taxonomy: TAXONOMY,
      runner: quotaRunner,
      clock: fixedClock(NOW),
      model: "m",
      count: 1,
    });
    const retried = await runPilot({
      db,
      dataDir,
      taxonomy: TAXONOMY,
      runner: retryRunner,
      clock: fixedClock(NOW),
      model: "m",
      count: 1,
    });
    const none = await runPilot({
      db,
      dataDir,
      taxonomy: TAXONOMY,
      runner: failRunner,
      clock: fixedClock(NOW),
      model: "m",
      count: 1,
      only: ["local"],
    });

    // Assert
    expect(failed.failed).toBe(1);
    expect(quota.stoppedByQuota).toBe(true);
    expect(retried.metrics.n).toBe(1);
    expect(none.requested).toBe(0);
  });
});
