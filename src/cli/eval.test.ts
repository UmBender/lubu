import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CommanderError } from "commander";
import { afterEach, describe, expect, it } from "vitest";
import { seedAttempt } from "../../tests/fixtures/capture.ts";
import { hermeticGitEnv } from "../../tests/fixtures/comp-repo.ts";
import { fixtureGet } from "../../tests/fixtures/judges.ts";
import type { EvalAnswer } from "../agents/eval/schema.ts";
import type { AgentCall, AgentRunner } from "../agents/runner.ts";
import { fixedClock } from "../core/clock.ts";
import { storeCode } from "../store/code-store.ts";
import { migrateToLatest, openDatabase } from "../store/db.ts";
import { buildProgram, type ProgramDeps } from "./program.ts";

const dirs: string[] = [];
function tempDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  dirs.push(dir);
  return dir;
}
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

const ANSWER: EvalAnswer = {
  summary: "Check overflow on the prefix sum.",
  time_complexity: "O(N)",
  space_complexity: "O(N)",
  bottlenecks: ["Vector reallocation inside loop"],
  pitfalls: [{ node_id: "pit-overflow", evidence: "int sum overflows" }],
  writeup_review: {
    logical_gaps: ["Missing proof of monotonicity."],
    unclear_points: ["Base case is omitted."],
  },
  socratic_questions: ["Can the sum exceed 2^31 - 1?"],
};

function makeRunner(
  agent: "agy" | "claude",
  calls: { agent: string; model: string; effort: string }[],
): AgentRunner {
  return {
    agent,
    run<T>(call: AgentCall<T>) {
      calls.push({ agent, model: call.model, effort: call.effort });
      const parsed = call.schema.parse(ANSWER);
      return Promise.resolve({
        status: "ok",
        output: parsed,
        raw: JSON.stringify(parsed),
        usage: { inputTokens: 100, outputTokens: 40 },
      });
    },
  };
}

async function setupEnv() {
  const home = tempDir("lubu-eval-cli-home-");
  const comp = tempDir("lubu-eval-cli-comp-");
  const db = openDatabase(join(home, "lubu.db"));
  await migrateToLatest(db);
  const stored = storeCode(home, Buffer.from("#include <iostream>\nint main(){}\n"), "cpp");
  const attemptId = await seedAttempt(db, {
    problem: "cf:2293B",
    origin: "commit",
    verdict: "AC",
    sha: stored.sha256,
    sourceRef: "contest/cf/2293/b.cpp",
  });
  await db.destroy();
  mkdirSync(join(comp, "contest/cf/2293"), { recursive: true });
  writeFileSync(join(comp, "contest/cf/2293/writeup.md"), "# Writeup\nMonotonic by intuition.\n");
  return { home, comp, attemptId };
}

async function runEval(
  home: string,
  comp: string,
  args: string[],
  calls: { agent: string; model: string; effort: string }[],
  withClaude = true,
) {
  const io = { out: "", err: "" };
  const deps: ProgramDeps = {
    clock: fixedClock(Date.UTC(2026, 11, 14, 22)),
    env: { ...hermeticGitEnv(), LUBU_HOME: home },
    cwd: comp,
    judgeGet: fixtureGet(),
    sleep: () => Promise.resolve(),
    runner: makeRunner("agy", calls),
    ...(withClaude ? { claudeRunner: makeRunner("claude", calls) } : {}),
  };
  const program = buildProgram({ out: (t) => (io.out += t), err: (t) => (io.err += t) }, deps);
  program.exitOverride();
  let code = 0;
  try {
    await program.parseAsync(["node", "lubu", "eval", ...args]);
  } catch (error) {
    if (error instanceof CommanderError) code = error.exitCode;
    else throw error;
  }
  return { code, ...io };
}

describe("lubu eval", () => {
  it("eval command evaluates by problem id, attempt id and path using selected agent", async () => {
    // Arrange
    const { home, comp, attemptId } = await setupEnv();
    const calls: { agent: string; model: string; effort: string }[] = [];

    // Act
    const byProblem = await runEval(
      home,
      comp,
      ["cf:2293B", "--agent", "claude", "--model", "opus", "--effort", "high", "--path", comp],
      calls,
    );
    const byAttemptCached = await runEval(
      home,
      comp,
      [
        String(attemptId),
        "--agent",
        "claude",
        "--model",
        "opus",
        "--effort",
        "high",
        "--path",
        comp,
      ],
      calls,
    );
    const byPathAgy = await runEval(
      home,
      comp,
      ["contest/cf/2293/b.cpp", "--agent", "agy", "--path", comp],
      calls,
    );

    // Assert
    expect(byProblem.code).toBe(0);
    expect(byProblem.out).toContain("pit-overflow");
    expect(byProblem.out).toContain("Missing proof of monotonicity.");
    expect(byProblem.out).toContain("Can the sum exceed 2^31 - 1?");
    expect(byAttemptCached.code).toBe(0);
    expect(byAttemptCached.out).toContain("cached");
    expect(byPathAgy.code).toBe(0);
    expect(calls).toEqual([
      { agent: "claude", model: "opus", effort: "high" },
      { agent: "agy", model: "gemini-4-neon-high", effort: "high" },
    ]);
  });

  it("eval command fails cleanly on unknown target or invalid agent options", async () => {
    // Arrange
    const { home, comp } = await setupEnv();
    const calls: { agent: string; model: string; effort: string }[] = [];

    // Act
    const missing = await runEval(home, comp, ["cf:9999Z", "--path", comp], calls);
    const badAgent = await runEval(home, comp, ["cf:2293B", "--agent", "other"], calls);
    const badEffort = await runEval(home, comp, ["cf:2293B", "--effort", "turbo"], calls);
    const noClaude = await runEval(home, comp, ["cf:2293B", "--agent", "claude"], calls, false);

    // Assert
    expect(missing.code).not.toBe(0);
    expect(missing.err).toContain("no attempt");
    expect(badAgent.code).not.toBe(0);
    expect(badAgent.err).toContain("--agent");
    expect(badEffort.code).not.toBe(0);
    expect(badEffort.err).toContain("--effort");
    expect(noClaude.code).not.toBe(0);
    expect(noClaude.err).toContain("claude");
  });

  it("eval command covers dry-run, force, explicit writeup, config defaults and error paths", async () => {
    // Arrange
    const { home, comp, attemptId } = await setupEnv();
    const calls: { agent: string; model: string; effort: string }[] = [];
    const customWriteup = join(comp, "custom.md");
    writeFileSync(customWriteup, "# Custom\n");
    writeFileSync(
      join(home, "config.yaml"),
      "agents:\n  eval:\n    agent: claude\n    model: opus\n    effort: medium\n",
    );

    // Act
    const dry = await runEval(
      home,
      comp,
      [String(attemptId), "--dry-run", "--writeup", customWriteup],
      calls,
    );
    const forced = await runEval(home, comp, [String(attemptId), "--force", "--path", comp], calls);
    const missingId = await runEval(home, comp, ["99999"], calls);
    const missingPath = await runEval(home, comp, ["contest/cf/2293/z.cpp", "--path", comp], calls);

    // Assert
    expect(dry.code).toBe(0);
    expect(dry.out).toContain("dry run:");
    expect(forced.code).toBe(0);
    expect(calls).toEqual([{ agent: "claude", model: "opus", effort: "medium" }]);
    expect(missingId.code).not.toBe(0);
    expect(missingPath.code).not.toBe(0);

    // Also cover minimal answer (empty bottlenecks/pitfalls, null writeup_review) and failed outcome
    const home2 = tempDir("lubu-eval-cli-min-");
    const db2 = openDatabase(join(home2, "lubu.db"));
    await migrateToLatest(db2);
    const stored2 = storeCode(home2, Buffer.from("int main(){}\n"), "cpp");
    const id2 = await seedAttempt(db2, {
      problem: "cf:1A",
      origin: "submit",
      verdict: "AC",
      sha: stored2.sha256,
    });
    const id3 = await seedAttempt(db2, {
      problem: "cf:1B",
      origin: "submit",
      verdict: "AC",
      sha: stored2.sha256,
      sourceRef: "stray/file.cpp",
    });
    const id4 = await seedAttempt(db2, {
      problem: "cf:1C",
      origin: "submit",
      verdict: "AC",
      sha: stored2.sha256,
      sourceRef: "contest/cf/2294/a.cpp",
    });
    await db2.destroy();
    const io2 = { out: "", err: "" };
    const minimal: EvalAnswer = {
      summary: "Clean.",
      time_complexity: "O(1)",
      space_complexity: "O(1)",
      bottlenecks: [],
      pitfalls: [],
      writeup_review: null,
      socratic_questions: ["Does it handle n=1?"],
    };
    const deps2: ProgramDeps = {
      clock: fixedClock(Date.UTC(2026, 11, 14, 22)),
      env: { ...hermeticGitEnv(), LUBU_HOME: home2 },
      cwd: comp,
      judgeGet: fixtureGet(),
      sleep: () => Promise.resolve(),
      runner: {
        agent: "agy",
        run<T>(call: AgentCall<T>) {
          const parsed = call.schema.parse(minimal);
          return Promise.resolve({
            status: "ok",
            output: parsed,
            raw: JSON.stringify(parsed),
            usage: null,
          });
        },
      },
      claudeRunner: {
        agent: "claude",
        run() {
          return Promise.resolve({ status: "quota", raw: "", error: "quota exceeded" });
        },
      },
    };
    const prog2 = buildProgram({ out: (t) => (io2.out += t), err: (t) => (io2.err += t) }, deps2);
    prog2.exitOverride();
    await prog2.parseAsync(["node", "lubu", "eval", String(id2), "--path", comp]);
    await prog2.parseAsync(["node", "lubu", "eval", String(id3), "--path", comp]);
    await prog2.parseAsync(["node", "lubu", "eval", String(id4), "--path", comp]);
    expect(io2.out).toContain("Clean.");
    let failCode = 0;
    try {
      await prog2.parseAsync([
        "node",
        "lubu",
        "eval",
        String(id2),
        "--agent",
        "claude",
        "--path",
        comp,
      ]);
    } catch (e) {
      if (e instanceof CommanderError) failCode = e.exitCode;
    }
    expect(failCode).not.toBe(0);
    expect(io2.err).toContain("quota exceeded");
  });
});

type HintCall = { agent: string; model: string; effort: string; prompt: string };

function hintRunner(agent: "agy" | "claude", calls: HintCall[], failWith?: string): AgentRunner {
  return {
    agent,
    run<T>(call: AgentCall<T>) {
      calls.push({ agent, model: call.model, effort: call.effort, prompt: call.prompt });
      if (failWith !== undefined) {
        return Promise.resolve({ status: "failed", raw: "", error: failWith });
      }
      const level = Number(/Level ([123])/.exec(call.prompt)?.[1]);
      const parsed = call.schema.parse({
        level,
        hint: `hint L${level}`,
        follow_up_question: `question L${level}?`,
      });
      return Promise.resolve({
        status: "ok",
        output: parsed,
        raw: JSON.stringify(parsed),
        usage: null,
      });
    },
  };
}

async function runHint(
  home: string,
  comp: string,
  args: string[],
  options: { answers?: string[]; failWith?: string } = {},
) {
  const calls: HintCall[] = [];
  const asked: string[] = [];
  const answers = [...(options.answers ?? [])];
  const io = { out: "", err: "" };
  const deps: ProgramDeps = {
    clock: fixedClock(Date.UTC(2026, 11, 15, 22)),
    env: { ...hermeticGitEnv(), LUBU_HOME: home },
    cwd: comp,
    judgeGet: fixtureGet(),
    sleep: () => Promise.resolve(),
    runner: hintRunner("agy", calls, options.failWith),
    claudeRunner: hintRunner("claude", calls, options.failWith),
    ...(options.answers === undefined
      ? {}
      : {
          ask: (question: string) => {
            asked.push(question);
            return Promise.resolve(answers.shift() ?? "");
          },
        }),
  };
  const program = buildProgram({ out: (t) => (io.out += t), err: (t) => (io.err += t) }, deps);
  program.exitOverride();
  let code = 0;
  try {
    await program.parseAsync(["node", "lubu", "eval", ...args, "--path", comp]);
  } catch (error) {
    if (error instanceof CommanderError) code = error.exitCode;
    else throw error;
  }
  return { code, calls, asked, ...io };
}

async function hintRows(home: string) {
  const db = openDatabase(join(home, "lubu.db"));
  try {
    const rows = await db
      .selectFrom("evaluation")
      .select(["schema_id", "result_json"])
      .orderBy("id")
      .execute();
    return rows.map((r) => ({
      schemaId: r.schema_id,
      result: JSON.parse(r.result_json) as Record<string, unknown>,
    }));
  } finally {
    await db.destroy();
  }
}

describe("lubu eval --hint", () => {
  it("eval --hint without a terminal prints only the requested level", async () => {
    // Arrange
    const { home, comp, attemptId } = await setupEnv();

    // Act
    const res = await runHint(home, comp, [String(attemptId), "--hint", "2"]);

    // Assert
    expect(res.code).toBe(0);
    expect(res.out).toContain("level 2");
    expect(res.out).toContain("hint L2");
    expect(res.out).toContain("question L2?");
    expect(res.calls).toHaveLength(1);
    expect(res.asked).toEqual([]);
    const rows = await hintRows(home);
    expect(rows.map((r) => r.schemaId)).toEqual(["attempt-hint"]);
    expect(rows[0]?.result).toMatchObject({ level: 2, previous_question: null });
  });

  it("eval --hint rejects a level outside 1 to 3", async () => {
    // Arrange
    const { home, comp, attemptId } = await setupEnv();

    // Act
    const bad = [];
    for (const level of ["0", "4", "x", "1.5"]) {
      bad.push(await runHint(home, comp, [String(attemptId), "--hint", level]));
    }

    // Assert
    for (const res of bad) {
      expect(res.code).not.toBe(0);
      expect(res.err).toContain("--hint");
      expect(res.calls).toHaveLength(0);
    }
  });

  it("eval --hint with a terminal asks the answer and offers the next level", async () => {
    // Arrange
    const { home, comp, attemptId } = await setupEnv();

    // Act
    const res = await runHint(home, comp, [String(attemptId), "--hint", "1"], {
      answers: ["It overflows int", "y", "", "n"],
    });

    // Assert
    expect(res.code).toBe(0);
    expect(res.asked).toHaveLength(4);
    expect(res.asked[0]).toMatch(/answer/i);
    expect(res.asked[1]).toMatch(/level 2/i);
    expect(res.out).toContain("hint L1");
    expect(res.out).toContain("hint L2");
    expect(res.calls).toHaveLength(2);
    expect(res.calls[1]?.prompt).toContain("question L1?");
    expect(res.calls[1]?.prompt).toContain("It overflows int");
    const rows = await hintRows(home);
    expect(rows.map((r) => r.result["level"])).toEqual([1, 2]);
    expect(rows[1]?.result).toMatchObject({
      previous_question: "question L1?",
      previous_answer: "It overflows int",
    });
  });

  it("eval --hint with a terminal ends when the next level is declined", async () => {
    // Arrange
    const { home, comp, attemptId } = await setupEnv();

    // Act
    const res = await runHint(home, comp, [String(attemptId), "--hint", "1"], {
      answers: ["maybe", "no"],
    });

    // Assert
    expect(res.code).toBe(0);
    expect(res.asked).toHaveLength(2);
    expect(res.calls).toHaveLength(1);
    expect(res.out).not.toContain("hint L2");
  });

  it("eval --hint with an empty answer skips to the next level offer", async () => {
    // Arrange
    const { home, comp, attemptId } = await setupEnv();

    // Act
    const res = await runHint(home, comp, [String(attemptId), "--hint", "1"], {
      answers: ["", "YES", "", "n"],
    });

    // Assert
    expect(res.code).toBe(0);
    expect(res.calls).toHaveLength(2);
    const rows = await hintRows(home);
    expect(rows[1]?.result).toMatchObject({
      previous_question: "question L1?",
      previous_answer: null,
    });
  });

  it("eval --hint at level 3 ends without offering another level", async () => {
    // Arrange
    const { home, comp, attemptId } = await setupEnv();

    // Act
    const direct = await runHint(home, comp, [String(attemptId), "--hint", "3"], {
      answers: ["my idea"],
    });
    const stepped = await runHint(home, comp, [String(attemptId), "--hint", "2", "--force"], {
      answers: ["a", "y", "b"],
    });

    // Assert
    expect(direct.code).toBe(0);
    expect(direct.asked).toHaveLength(1);
    expect(direct.out).toContain("hint L3");
    expect(stepped.asked).toHaveLength(3);
    expect(stepped.calls).toHaveLength(2);
    expect(stepped.out).toContain("hint L3");
  });

  it("eval --hint --dry-run prints once and asks nothing", async () => {
    // Arrange
    const { home, comp, attemptId } = await setupEnv();

    // Act
    const res = await runHint(home, comp, [String(attemptId), "--hint", "1", "--dry-run"], {
      answers: ["never read"],
    });

    // Assert
    expect(res.code).toBe(0);
    expect(res.out).toContain("dry run:");
    expect(res.out).toContain("level 1");
    expect(res.asked).toEqual([]);
    expect(res.calls).toHaveLength(0);
    expect(await hintRows(home)).toEqual([]);
  });

  it("eval --hint prints the failure of the agent as an error", async () => {
    // Arrange
    const { home, comp, attemptId } = await setupEnv();

    // Act
    const res = await runHint(home, comp, [String(attemptId), "--hint", "1"], {
      failWith: "agent exploded",
    });

    // Assert
    expect(res.code).not.toBe(0);
    expect(res.err).toContain("agent exploded");
  });

  it("eval --hint uses the claude runner and the agents.eval defaults", async () => {
    // Arrange
    const { home, comp, attemptId } = await setupEnv();
    writeFileSync(
      join(home, "config.yaml"),
      "agents:\n  eval:\n    agent: claude\n    model: opus\n    effort: medium\n",
    );

    // Act
    const viaConfig = await runHint(home, comp, [String(attemptId), "--hint", "1"]);
    const viaFlags = await runHint(home, comp, [
      String(attemptId),
      "--hint",
      "1",
      "--agent",
      "agy",
      "--model",
      "gemini-4-neon-low",
      "--effort",
      "low",
    ]);

    // Assert
    expect(viaConfig.calls.map((c) => [c.agent, c.model, c.effort])).toEqual([
      ["claude", "opus", "medium"],
    ]);
    expect(viaFlags.calls.map((c) => [c.agent, c.model, c.effort])).toEqual([
      ["agy", "gemini-4-neon-low", "low"],
    ]);
  });
});
