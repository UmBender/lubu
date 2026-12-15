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
