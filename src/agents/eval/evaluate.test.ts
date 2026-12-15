import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { seedAttempt } from "../../../tests/fixtures/capture.ts";
import { fixedClock } from "../../core/clock.ts";
import { storeCode } from "../../store/code-store.ts";
import { migrateToLatest, openDatabase } from "../../store/db.ts";
import { loadTaxonomy } from "../../taxonomy/load.ts";
import type { AgentCall, AgentRunner } from "../runner.ts";
import { evaluateAttempt } from "./evaluate.ts";
import type { EvalAnswer } from "./schema.ts";

const TAXONOMY = loadTaxonomy();
const CLOCK = fixedClock(Date.UTC(2026, 11, 14, 22));
const dirs: string[] = [];

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

async function setup() {
  const dataDir = mkdtempSync(join(tmpdir(), "lubu-eval-"));
  dirs.push(dataDir);
  const db = openDatabase(":memory:");
  await migrateToLatest(db);
  const stored = storeCode(
    dataDir,
    Buffer.from("#include <iostream>\nint main(){int s=0;}\n"),
    "cpp",
  );
  const attemptId = await seedAttempt(db, {
    problem: "cf:2293B",
    origin: "submit",
    verdict: "WA",
    sha: stored.sha256,
    sourceRef: "contest/cf/2293/b.cpp",
  });
  return { db, dataDir, attemptId };
}

function fakeRunner(answer: EvalAnswer, seenPrompts: string[]): AgentRunner {
  return {
    agent: "claude",
    run<T>(call: AgentCall<T>) {
      seenPrompts.push(call.prompt);
      const parsed = call.schema.parse(answer);
      return Promise.resolve({
        status: "ok",
        output: parsed,
        raw: JSON.stringify(parsed),
        usage: { inputTokens: 200, outputTokens: 80 },
      });
    },
  };
}

const SAMPLE_ANSWER: EvalAnswer = {
  summary: "WA likely caused by 32-bit integer overflow in accumulator.",
  time_complexity: "O(N)",
  space_complexity: "O(1)",
  bottlenecks: [],
  pitfalls: [{ node_id: "pit-overflow", evidence: "int s accumulates up to 1e14" }],
  writeup_review: null,
  socratic_questions: ["What is the largest value s can reach under the problem constraints?"],
};

describe("evaluateAttempt", () => {
  it("evaluate records evaluation in sqlite and reuses cache on second run", async () => {
    // Arrange
    const { db, dataDir, attemptId } = await setup();
    const prompts: string[] = [];
    const runner = fakeRunner(SAMPLE_ANSWER, prompts);

    // Act
    const first = await evaluateAttempt({
      db,
      dataDir,
      taxonomy: TAXONOMY,
      runner,
      clock: CLOCK,
      attemptId,
      model: "opus",
      effort: "high",
      writeup: null,
    });
    const second = await evaluateAttempt({
      db,
      dataDir,
      taxonomy: TAXONOMY,
      runner,
      clock: CLOCK,
      attemptId,
      model: "opus",
      effort: "high",
      writeup: null,
    });

    // Assert
    expect(first.status).toBe("evaluated");
    expect(second.status).toBe("cached");
    expect(prompts).toHaveLength(1);
    expect(prompts[0]).toMatch(/socratic|never.*fixed code|do not.*corrected code/i);
    const evalRows = await db.selectFrom("evaluation").selectAll().execute();
    expect(evalRows).toHaveLength(1);
    expect(evalRows[0]?.attempt_id).toBe(attemptId);
    const runRows = await db.selectFrom("agent_run").selectAll().execute();
    expect(runRows).toHaveLength(1);
    expect(runRows[0]?.agent).toBe("claude");
    expect(runRows[0]?.model).toBe("opus");
    await db.destroy();
  });

  it("evaluate includes writeup review and respects dry-run and force", async () => {
    // Arrange
    const { db, dataDir, attemptId } = await setup();
    const prompts: string[] = [];
    const withWriteup: EvalAnswer = {
      ...SAMPLE_ANSWER,
      writeup_review: {
        logical_gaps: ["Claims greedy choice is optimal without an exchange argument."],
        unclear_points: ["Loop invariant is not stated."],
      },
    };
    const runner = fakeRunner(withWriteup, prompts);

    // Act
    const dry = await evaluateAttempt({
      db,
      dataDir,
      taxonomy: TAXONOMY,
      runner,
      clock: CLOCK,
      attemptId,
      model: "opus",
      effort: "high",
      writeup: "# Writeup\nGreedy works because it is obvious.\n",
      dryRun: true,
    });
    const first = await evaluateAttempt({
      db,
      dataDir,
      taxonomy: TAXONOMY,
      runner,
      clock: CLOCK,
      attemptId,
      model: "opus",
      effort: "high",
      writeup: "# Writeup\nGreedy works because it is obvious.\n",
    });
    const forced = await evaluateAttempt({
      db,
      dataDir,
      taxonomy: TAXONOMY,
      runner,
      clock: CLOCK,
      attemptId,
      model: "opus",
      effort: "high",
      writeup: "# Writeup\nGreedy works because it is obvious.\n",
      force: true,
    });

    // Assert
    expect(dry.status).toBe("dry-run");
    expect(prompts).toHaveLength(2);
    expect(prompts[0]).toContain("Greedy works because it is obvious.");
    expect(first.status).toBe("evaluated");
    expect(forced.status).toBe("evaluated");
    if (first.status === "evaluated") {
      expect(first.result.writeup_review?.logical_gaps).toHaveLength(1);
    }
    const evalRows = await db.selectFrom("evaluation").selectAll().execute();
    expect(evalRows).toHaveLength(2);
    await db.destroy();
  });
});
