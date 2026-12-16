import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { seedAttempt } from "../../../tests/fixtures/capture.ts";
import { fixedClock } from "../../core/clock.ts";
import { storeCode } from "../../store/code-store.ts";
import { migrateToLatest, openDatabase } from "../../store/db.ts";
import { loadTaxonomy } from "../../taxonomy/load.ts";
import type { AgentCall, AgentResult, AgentRunner } from "../runner.ts";
import { evaluateAttempt } from "./evaluate.ts";
import { hintAttempt, type HintOptions } from "./hint.ts";
import type { HintAnswer } from "./hint-schema.ts";
import type { EvalAnswer } from "./schema.ts";

const TAXONOMY = loadTaxonomy();
const CLOCK = fixedClock(Date.UTC(2026, 11, 15, 22));
const dirs: string[] = [];

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

async function setup() {
  const dataDir = mkdtempSync(join(tmpdir(), "lubu-hint-"));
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

function answerFor(level: 1 | 2 | 3): HintAnswer {
  return {
    level,
    hint: `Level ${level}: look at what the accumulator can hold.`,
    follow_up_question: `Level ${level}: what is the largest value it reaches?`,
  };
}

function runnerOf(
  respond: (call: AgentCall<unknown>) => AgentResult<unknown>,
  prompts: string[],
  agent: "agy" | "claude" = "claude",
): AgentRunner {
  return {
    agent,
    run<T>(call: AgentCall<T>) {
      prompts.push(call.prompt);
      return Promise.resolve(respond(call as AgentCall<unknown>) as AgentResult<T>);
    },
  };
}

function okRunner(answer: (prompt: string) => unknown, prompts: string[]): AgentRunner {
  return runnerOf((call) => {
    const parsed = call.schema.parse(answer(call.prompt));
    return { status: "ok", output: parsed, raw: JSON.stringify(parsed), usage: null };
  }, prompts);
}

async function base(runner: AgentRunner): Promise<HintOptions> {
  const { db, dataDir, attemptId } = await setup();
  return {
    db,
    dataDir,
    taxonomy: TAXONOMY,
    runner,
    clock: CLOCK,
    attemptId,
    model: "opus",
    effort: "high",
    writeup: null,
    level: 1,
    previous: null,
  };
}

describe("hintAttempt", () => {
  it("hint prompt for each level states the level goal and forbids code", async () => {
    // Arrange
    const options = await base(okRunner(() => answerFor(1), []));
    const goals = { 1: /invariant/i, 2: /edge case|pitfall/i, 3: /sketch/i } as const;

    for (const level of [1, 2, 3] as const) {
      // Act
      const out = await hintAttempt({ ...options, level, dryRun: true });

      // Assert
      expect(out.status).toBe("dry-run");
      if (out.status !== "dry-run") continue;
      expect(out.prompt).toContain(`Level ${level}`);
      expect(out.prompt).toMatch(goals[level]);
      expect(out.prompt).toMatch(/do not (write|include|provide) any code/i);
      expect(out.prompt).toContain("int main(){int s=0;}");
      for (const other of [1, 2, 3].filter((l) => l !== level)) {
        expect(out.prompt).not.toContain(`Level ${other}`);
      }
    }
  });

  it("hint prompt carries the previous question and my answer", async () => {
    // Arrange
    const options = await base(okRunner(() => answerFor(2), []));

    // Act
    const out = await hintAttempt({
      ...options,
      level: 2,
      dryRun: true,
      previous: { question: "What bounds s?", answer: "The sum of N values up to 1e9." },
    });

    // Assert
    expect(out.status).toBe("dry-run");
    if (out.status !== "dry-run") return;
    expect(out.prompt).toContain("What bounds s?");
    expect(out.prompt).toContain("The sum of N values up to 1e9.");
  });

  it("hint answer with a fenced code block is rejected as invalid output", async () => {
    // Arrange
    const fence = "```";
    const inHint = { ...answerFor(1), hint: `Try this:\n${fence}cpp\nlong long s;\n${fence}` };
    const inQuestion = {
      ...answerFor(1),
      follow_up_question: `Why not ${fence}\nlong long s;\n${fence}?`,
    };

    for (const bad of [inHint, inQuestion]) {
      const options = await base(okRunner(() => bad, []));

      // Act
      const out = await hintAttempt(options);

      // Assert
      expect(out.status).toBe("failed");
      if (out.status !== "failed") continue;
      expect(out.error).toMatch(/code block/i);
      const runs = await options.db.selectFrom("agent_run").selectAll().execute();
      expect(runs).toHaveLength(1);
      expect(runs[0]?.status).toBe("invalid-output");
      expect(runs[0]?.output_json).toBeNull();
      expect(await options.db.selectFrom("evaluation").selectAll().execute()).toHaveLength(0);
    }
  });

  it("hint answer with a different level is rejected as invalid output", async () => {
    // Arrange
    const options = await base(okRunner(() => answerFor(3), []));

    // Act
    const out = await hintAttempt({ ...options, level: 1 });

    // Assert
    expect(out.status).toBe("failed");
    if (out.status !== "failed") return;
    expect(out.error).toMatch(/level/i);
    const runs = await options.db.selectFrom("agent_run").selectAll().execute();
    expect(runs.map((r) => r.status)).toEqual(["invalid-output"]);
    expect(await options.db.selectFrom("evaluation").selectAll().execute()).toHaveLength(0);
  });

  it("hint stores attempt-hint rows and leaves attempt-eval cache untouched", async () => {
    // Arrange
    const evalAnswer: EvalAnswer = {
      summary: "Overflow.",
      time_complexity: "O(N)",
      space_complexity: "O(1)",
      bottlenecks: [],
      pitfalls: [],
      writeup_review: null,
      socratic_questions: ["What bounds s?"],
    };
    const prompts: string[] = [];
    const runner = okRunner(
      (prompt) => (prompt.includes("Level ") ? answerFor(1) : evalAnswer),
      prompts,
    );
    const options = await base(runner);
    const evalOptions = {
      db: options.db,
      dataDir: options.dataDir,
      taxonomy: TAXONOMY,
      runner,
      clock: CLOCK,
      attemptId: options.attemptId,
      model: "opus",
      effort: "high" as const,
      writeup: null,
    };
    await evaluateAttempt(evalOptions);

    // Act
    const hinted = await hintAttempt(options);
    const reEvaluated = await evaluateAttempt(evalOptions);

    // Assert
    expect(hinted.status).toBe("hinted");
    if (hinted.status !== "hinted") return;
    expect(hinted.result).toEqual({
      ...answerFor(1),
      previous_question: null,
      previous_answer: null,
    });
    expect(reEvaluated.status).toBe("cached");
    const rows = await options.db
      .selectFrom("evaluation")
      .select(["schema_id", "schema_version", "result_json"])
      .orderBy("id")
      .execute();
    expect(rows.map((r) => [r.schema_id, r.schema_version])).toEqual([
      ["attempt-eval", 1],
      ["attempt-hint", 1],
    ]);
    const runs = await options.db
      .selectFrom("agent_run")
      .select(["prompt_id", "prompt_version", "agent", "model"])
      .orderBy("id")
      .execute();
    expect(runs.map((r) => r.prompt_id)).toEqual(["attempt-eval", "attempt-hint"]);
    expect(runs[1]).toMatchObject({ prompt_version: 1, agent: "claude", model: "opus" });
  });

  it("hint caches per level, previous question and answer", async () => {
    // Arrange
    const prompts: string[] = [];
    const level = (p: string): 1 | 2 | 3 => (p.includes("Level 2") ? 2 : 1);
    const options = await base(okRunner((p) => answerFor(level(p)), prompts));
    const previous = { question: "What bounds s?", answer: "1e14" };

    // Act
    const first = await hintAttempt(options);
    const again = await hintAttempt(options);
    const otherLevel = await hintAttempt({ ...options, level: 2 });
    const withAnswer = await hintAttempt({ ...options, level: 2, previous });
    const withAnswerAgain = await hintAttempt({ ...options, level: 2, previous });
    const otherAnswer = await hintAttempt({
      ...options,
      level: 2,
      previous: { ...previous, answer: "2e9" },
    });
    const skipped = await hintAttempt({
      ...options,
      level: 2,
      previous: { question: previous.question, answer: null },
    });

    // Assert
    expect(first.status).toBe("hinted");
    expect(again.status).toBe("cached");
    expect(otherLevel.status).toBe("hinted");
    expect(withAnswer.status).toBe("hinted");
    expect(withAnswerAgain.status).toBe("cached");
    expect(otherAnswer.status).toBe("hinted");
    expect(skipped.status).toBe("hinted");
    expect(prompts).toHaveLength(5);
    if (withAnswerAgain.status === "cached") {
      expect(withAnswerAgain.result.previous_answer).toBe("1e14");
    }
    if (skipped.status === "hinted") {
      expect(skipped.result.previous_answer).toBeNull();
      expect(skipped.result.previous_question).toBe("What bounds s?");
    }
  });

  it("hint force and dry run behave like the static evaluation", async () => {
    // Arrange
    const prompts: string[] = [];
    const options = await base(okRunner(() => answerFor(1), prompts));
    await hintAttempt(options);

    // Act
    const dry = await hintAttempt({ ...options, dryRun: true });
    const forced = await hintAttempt({ ...options, force: true });

    // Assert
    expect(dry.status).toBe("dry-run");
    expect(forced.status).toBe("hinted");
    expect(prompts).toHaveLength(2);
    expect(await options.db.selectFrom("evaluation").selectAll().execute()).toHaveLength(2);
  });

  it("hint failure and quota outcomes are recorded without evaluation row", async () => {
    // Arrange
    const failing = await base(
      runnerOf(() => ({ status: "failed", raw: "boom", error: "exit code 1" }), []),
    );
    const quota = await base(
      runnerOf(() => ({ status: "quota", raw: "", error: "quota exceeded" }), []),
    );
    const garbled = await base(
      runnerOf(() => ({ status: "invalid-output", raw: "x", error: "not JSON" }), []),
    );

    // Act
    const failed = await hintAttempt(failing);
    const limited = await hintAttempt(quota);
    const invalid = await hintAttempt(garbled);

    // Assert
    expect(failed).toMatchObject({ status: "failed", error: "exit code 1" });
    expect(limited).toMatchObject({ status: "quota", error: "quota exceeded" });
    expect(invalid).toMatchObject({ status: "failed", error: "not JSON" });
    const runs = await garbled.db.selectFrom("agent_run").select("status").execute();
    expect(runs.map((r) => r.status)).toEqual(["invalid-output"]);
    for (const o of [failing, quota, garbled]) {
      expect(await o.db.selectFrom("evaluation").selectAll().execute()).toHaveLength(0);
    }
  });

  it("hint reports a missing attempt, missing code and a missing code file", async () => {
    // Arrange
    const options = await base(okRunner(() => answerFor(1), []));
    const noCode = await seedAttempt(options.db, {
      problem: "cf:1A",
      origin: "submit",
      verdict: "WA",
    });
    const lost = await seedAttempt(options.db, {
      problem: "cf:1B",
      origin: "submit",
      verdict: "WA",
      sha: storeCode(options.dataDir, Buffer.from("x\n"), "cpp").sha256,
    });
    await options.db
      .updateTable("attempt")
      .set({ code_path: "code/missing.cpp" })
      .where("id", "=", lost)
      .execute();

    // Act
    const missing = await hintAttempt({ ...options, attemptId: 9999 });
    const withoutCode = await hintAttempt({ ...options, attemptId: noCode });
    const withoutFile = await hintAttempt({ ...options, attemptId: lost });

    // Assert
    expect(missing).toMatchObject({ status: "failed", error: "attempt 9999 not found" });
    expect(withoutCode).toMatchObject({ status: "failed" });
    expect(withoutFile).toMatchObject({ status: "failed" });
    if (withoutFile.status === "failed") expect(withoutFile.error).toContain("missing");
  });
});
