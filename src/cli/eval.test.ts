import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CommanderError } from "commander";
import { afterEach, describe, expect, it } from "vitest";
import { seedAttempt } from "../../tests/fixtures/capture.ts";
import { hermeticGitEnv } from "../../tests/fixtures/comp-repo.ts";
import { fixtureGet } from "../../tests/fixtures/judges.ts";
import type { ProgramBench } from "../agents/eval/programs.ts";
import type { EvalAnswer } from "../agents/eval/schema.ts";
import type { StressProposal } from "../agents/eval/stress-schema.ts";
import type { CheckedVerification, LocalVerifier, VerifyRequest } from "../agents/eval/verify.ts";
import type { AgentCall, AgentResult, AgentRunner } from "../agents/runner.ts";
import { fixedClock, type Clock } from "../core/clock.ts";
import { seededRng } from "../core/rng.ts";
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
  verifier?: LocalVerifier,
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
    ...(verifier === undefined ? {} : { verifier }),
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

/** A verifier that runs nothing: it answers the given report (or no sandbox). */
function fakeVerifier(report: CheckedVerification | null) {
  const requests: VerifyRequest[] = [];
  const verifier: LocalVerifier = {
    probe: () =>
      Promise.resolve(
        report === null
          ? { ok: false, reason: "no-sandbox", detail: "bwrap cannot start" }
          : { ok: true, compiler: "g++ 1" },
      ),
    verify(request) {
      requests.push(request);
      if (report === null) throw new Error("must not run without the sandbox");
      return Promise.resolve(report);
    },
  };
  return { verifier, requests };
}

const CLEAN: CheckedVerification = {
  status: "ran",
  compiler: "g++ 1",
  warnings: null,
  samples: [{ name: "1", status: "PASS", timeMs: 12, input: "1\n", detail: null }],
};

describe("lubu eval local check", () => {
  it("eval prints the local check and reads the samples of the unit", async () => {
    // Arrange
    const { home, comp } = await setupEnv();
    const folder = join(comp, "contest/cf/2293/samples/b");
    mkdirSync(folder, { recursive: true });
    writeFileSync(join(folder, "1.in"), "1\n");
    writeFileSync(join(folder, "1.out"), "2\n");
    const { verifier, requests } = fakeVerifier(CLEAN);

    // Act
    const res = await runEval(home, comp, ["cf:2293B", "--path", comp], [], true, verifier);

    // Assert
    expect(res.code).toBe(0);
    expect(res.err).toBe("");
    expect(requests).toEqual([
      {
        code: "#include <iostream>\nint main(){}\n",
        samples: [{ name: "1", input: "1\n", expected: "2\n" }],
        compiler: "g++ 1",
      },
    ]);
    expect(res.out).toContain("Local check (g++ 1");
    expect(res.out).toContain("sample 1: PASS (12 ms)");
    expect(res.out).toContain("pit-overflow");
  });

  it("eval given a cached answer does not check again nor prints a local report", async () => {
    // Arrange
    const { home, comp } = await setupEnv();
    const { verifier, requests } = fakeVerifier(CLEAN);
    const args = ["cf:2293B", "--path", comp];

    // Act
    await runEval(home, comp, args, [], true, verifier);
    const again = await runEval(home, comp, args, [], true, verifier);

    // Assert
    expect(again.code).toBe(0);
    expect(again.err).toBe("");
    expect(requests).toHaveLength(1);
    expect(again.out).toContain("cached");
    expect(again.out).not.toContain("Local check");
  });

  it("eval --no-verify skips the local check", async () => {
    // Arrange
    const { home, comp } = await setupEnv();
    const { verifier, requests } = fakeVerifier(CLEAN);

    // Act
    const args = ["cf:2293B", "--no-verify", "--path", comp];
    const res = await runEval(home, comp, args, [], true, verifier);

    // Assert
    expect(res.code).toBe(0);
    expect(res.err).toBe("");
    expect(requests).toEqual([]);
    expect(res.out).not.toContain("Local check");
    expect(res.out).toContain("pit-overflow");
  });

  it("eval without the sandbox warns and still evaluates", async () => {
    // Arrange
    const { home, comp } = await setupEnv();
    const { verifier, requests } = fakeVerifier(null);

    // Act
    const res = await runEval(home, comp, ["cf:2293B", "--path", comp], [], true, verifier);

    // Assert
    expect(res.code).toBe(0);
    expect(res.err).toContain("warning: local check skipped: bwrap cannot start");
    expect(requests).toEqual([]);
    expect(res.out).toContain("pit-overflow");
  });

  it("eval prints every kind of local report", async () => {
    // Arrange
    const { home, comp } = await setupEnv();
    const check = (report: CheckedVerification) =>
      runEval(
        home,
        comp,
        ["cf:2293B", "--force", "--path", comp],
        [],
        true,
        fakeVerifier(report).verifier,
      );

    // Act
    const broken = await check({
      status: "compile-error",
      compiler: "g++ 1",
      detail: "main.cpp:1: error: bad",
    });
    const noSamples = await check({ ...CLEAN, samples: [] });
    const failing = await check({
      ...CLEAN,
      warnings: "main.cpp:2: warning: odd",
      samples: [{ name: "2", status: "RE", timeMs: 5, input: "", detail: "line a\nline b" }],
    });

    // Assert
    expect(broken.out).toContain("does not compile:\n    main.cpp:1: error: bad\n");
    expect(noSamples.out).toContain("compiled; no samples in the unit folder, nothing was run");
    expect(failing.out).toContain("compiled with warnings:\n    main.cpp:2: warning: odd\n");
    expect(failing.out).toContain("sample 2: RE (5 ms)\n    line a\n    line b\n");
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
    expect(direct.asked).toEqual([]);
    expect(direct.out).toContain("hint L3");
    expect(stepped.asked).toHaveLength(2);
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

/** A WA on a problem whose statement is among the fixtures, with one sample. */
async function setupStress() {
  const home = tempDir("lubu-stress-cli-home-");
  const comp = tempDir("lubu-stress-cli-comp-");
  const db = openDatabase(join(home, "lubu.db"));
  await migrateToLatest(db);
  const stored = storeCode(home, Buffer.from("int main(){} // solution\n"), "cpp");
  await seedAttempt(db, {
    problem: "cf:2171A",
    verdict: "WA",
    sha: stored.sha256,
    sourceRef: "contest/cf/2171/a.cpp",
  });
  await db.destroy();
  const folder = join(comp, "contest/cf/2171/samples/a");
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, "1.in"), "1\n");
  writeFileSync(join(folder, "1.out"), "1\n");
  return { home, comp };
}

const SOURCES: StressProposal = {
  unique_output: true,
  proposal: { generator_cpp: "// generator", brute_cpp: "// brute", max_tests: 20 },
};

interface StressPlay {
  proposal?: StressProposal;
  /** The solution is wrong from this input on. */
  wrongFrom?: number;
  /** How the solution exits when it is wrong (default 0). */
  exitCode?: number;
  /** The message of the agent when it fails at the questions. */
  failQuestions?: string;
  clock?: Clock;
  wired?: boolean;
}

async function runStressEval(home: string, comp: string, args: string[], play: StressPlay = {}) {
  const io = { out: "", err: "" };
  const prompts: string[] = [];
  const runner: AgentRunner = {
    agent: "agy",
    run<T>(call: AgentCall<T>): Promise<AgentResult<T>> {
      prompts.push(call.prompt);
      if (prompts.length === 2 && play.failQuestions !== undefined) {
        return Promise.resolve({ status: "failed", raw: "", error: play.failQuestions });
      }
      const answer =
        prompts.length === 1
          ? (play.proposal ?? SOURCES)
          : { socratic_questions: ["What changes at 3?"] };
      const raw = JSON.stringify(answer);
      return Promise.resolve({
        status: "ok",
        output: call.schema.parse(answer),
        raw,
        usage: null,
      });
    },
  };
  const answer = (source: string, programArgs: readonly string[], stdin: string) => {
    if (source.includes("generator")) return `${programArgs[1]}\n`;
    const wrong = source.includes("solution") && Number(stdin) >= (play.wrongFrom ?? Infinity);
    return wrong ? "oops\n" : stdin;
  };
  const bench: ProgramBench = {
    probe: () => Promise.resolve({ ok: true, compiler: "g++ 1" }),
    session: (work) =>
      work((source) =>
        Promise.resolve({
          ok: true,
          program: {
            run: (programArgs, stdin) => {
              const stdout = answer(source, programArgs, stdin);
              return Promise.resolve({
                code: stdout === "oops\n" ? (play.exitCode ?? 0) : 0,
                stdout,
                stderr: "",
                truncated: false,
                timedOut: false,
                timeMs: 1,
              });
            },
          },
        }),
      ),
  };
  const deps: ProgramDeps = {
    clock: play.clock ?? fixedClock(Date.UTC(2026, 11, 15, 22)),
    env: { ...hermeticGitEnv(), LUBU_HOME: home },
    cwd: comp,
    judgeGet: fixtureGet(),
    sleep: () => Promise.resolve(),
    runner,
    ...(play.wired === false ? {} : { stress: { bench, rng: seededRng(3) } }),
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
  return { code, prompts, ...io };
}

describe("lubu eval --stress", () => {
  it("eval --stress prints the counterexample, where it comes from and the questions", async () => {
    // Arrange
    const direct: StressProposal = {
      unique_output: true,
      proposal: { input: "5\n", expected_output: "5\n" },
    };
    const loop = await setupStress();
    const agent = await setupStress();

    // Act
    const args = ["cf:2171A", "--stress"];
    const viaLoop = await runStressEval(loop.home, loop.comp, args, { wrongFrom: 3 });
    const cached = await runStressEval(loop.home, loop.comp, args, { wrongFrom: 3 });
    const viaAgent = await runStressEval(agent.home, agent.comp, args, {
      wrongFrom: 3,
      proposal: direct,
    });

    // Assert
    expect(viaLoop.err).toBe("");
    expect(viaLoop.code).toBe(0);
    expect(viaLoop.prompts[0]).toContain("Synthetic sentence 1 for the fixture.");
    expect(viaLoop.out).toContain("cf:2171A (attempt #1, stress test, evaluated)");
    expect(viaLoop.out).toMatch(/Counterexample: WA on case 3 \(size 3, seed \d+\)/);
    expect(viaLoop.out).toContain("Input:\n    3\n");
    expect(viaLoop.out).toContain("Expected output:\n    3\n");
    expect(viaLoop.out).toContain("Your output:\n    oops\n");
    expect(viaLoop.out).toMatch(/brute force.*agreed with 1 sample/);
    expect(viaLoop.out).toContain("  - What changes at 3?");
    expect(cached.prompts).toEqual([]);
    expect(cached.out).toBe(viaLoop.out.replace("evaluated", "cached"));
    expect(viaAgent.out).toContain("Counterexample: WA on the input given by the agent");
    expect(viaAgent.out).toMatch(/expected output is what the agent says/);
  });

  it("eval --stress on a problem with several answers shows one valid output", async () => {
    // Arrange
    const { home, comp } = await setupStress();

    // Act
    const res = await runStressEval(home, comp, ["cf:2171A", "--stress"], {
      proposal: { ...SOURCES, unique_output: false },
      wrongFrom: 3,
      exitCode: 1,
    });

    // Assert
    expect(res.code).toBe(0);
    expect(res.out).toContain("Counterexample: RE on case 3");
    expect(res.out).toContain("One valid output:\n    3\n");
    expect(res.out).not.toContain("Expected output:");
    expect(res.out).toContain("only RE and TLE count");
  });

  it("eval --stress without a counterexample says so and succeeds", async () => {
    // Arrange: the second clock spends the whole time limit at once.
    let now = 0;
    const slow: Clock = { now: () => (now += 200_000) };
    const several = { ...SOURCES, unique_output: false };
    const direct: StressProposal = {
      unique_output: true,
      proposal: { input: "5\n", expected_output: "5\n" },
    };
    const plays: [StressPlay, RegExp[]][] = [
      [{}, [/No counterexample in 20 case\(s\)/]],
      [{ clock: slow }, [/No counterexample in 0 case\(s\)/, /total time limit/]],
      [{ proposal: several, wrongFrom: 1 }, [/No counterexample/, /only RE and TLE/]],
      [{ proposal: direct }, [/did not fail on the input given by the agent/]],
    ];

    for (const [play, expected] of plays) {
      const { home, comp } = await setupStress();

      // Act
      const res = await runStressEval(home, comp, ["cf:2171A", "--stress"], play);

      // Assert
      expect(res.err).toBe("");
      expect(res.code).toBe(0);
      expect(res.prompts).toHaveLength(1);
      for (const text of expected) expect(res.out).toMatch(text);
      expect(res.out).not.toContain("Socratic questions");
    }
  });

  it("eval --stress prints the counterexample even when the questions fail", async () => {
    // Arrange
    const { home, comp } = await setupStress();
    rmSync(join(comp, "contest/cf/2171/samples"), { recursive: true });

    // Act
    const res = await runStressEval(home, comp, ["cf:2171A", "--stress"], {
      wrongFrom: 3,
      failQuestions: "agent exploded",
    });

    // Assert
    expect(res.code).not.toBe(0);
    expect(res.out).toContain("cf:2171A (attempt #1, stress test, unfinished)");
    expect(res.out).toContain("Counterexample: WA on case 3");
    expect(res.out).toMatch(/brute force.*not checked against any sample/);
    expect(res.out).not.toContain("Socratic questions");
    expect(res.err).toContain("agent exploded");
  });

  it("eval --stress rejects --hint and --no-verify", async () => {
    // Arrange
    const { home, comp } = await setupStress();

    for (const other of [["--hint", "1"], ["--no-verify"]]) {
      // Act
      const res = await runStressEval(home, comp, ["cf:2171A", "--stress", ...other]);

      // Assert
      expect(res.code).not.toBe(0);
      expect(res.err).toContain(`--stress cannot be used with ${other[0]}`);
      expect(res.prompts).toEqual([]);
    }
  });

  it("eval --stress without a compiler, a statement or a failed attempt stops before the agent", async () => {
    // Arrange: cf:2293B is an AC, and its statement is not among the fixtures.
    const { home, comp } = await setupStress();
    const ac = await setupEnv();
    const db = openDatabase(join(ac.home, "lubu.db"));

    // Act
    const unwired = await runStressEval(home, comp, ["cf:2171A", "--stress"], { wired: false });
    const accepted = await runStressEval(ac.home, ac.comp, ["cf:2293B", "--stress"]);
    await db.updateTable("attempt").set({ verdict: "WA" }).execute();
    await db.destroy();
    const unread = await runStressEval(ac.home, ac.comp, ["cf:2293B", "--stress"]);

    // Assert
    expect(unwired.err).toContain("--stress is not available here");
    expect(accepted.err).toContain("WA, RE or TLE");
    expect(unread.err).toContain("statement");
    for (const res of [unwired, accepted, unread]) {
      expect(res.code).not.toBe(0);
      expect(res.out).toBe("");
      expect(res.prompts).toEqual([]);
    }
  });

  it("eval --stress --dry-run asks no agent and writes nothing", async () => {
    // Arrange
    const { home, comp } = await setupStress();

    // Act
    const res = await runStressEval(home, comp, ["cf:2171A", "--stress", "--dry-run"]);

    // Assert
    expect(res.code).toBe(0);
    expect(res.out).toBe(
      "dry run: cf:2171A (attempt #1, agy/gemini-4-neon-high/high, stress test)\n",
    );
    expect(res.prompts).toEqual([]);
    const db = openDatabase(join(home, "lubu.db"));
    const runs = await db.selectFrom("agent_run").selectAll().execute();
    await db.destroy();
    expect(runs).toEqual([]);
  });
});

describe("lubu eval vault export", () => {
  it("eval given notes configured writes the problem analysis note", async () => {
    // Arrange
    const { home, comp } = await setupEnv();
    const vault = tempDir("lubu-eval-vault-");
    mkdirSync(join(vault, "Notas"), { recursive: true });
    writeFileSync(join(vault, "Notas/Overflow.md"), "---\nlubu: [pit-overflow]\n---\n# O\n");
    writeFileSync(join(vault, "Notas/Bad.md"), "---\nlubu: [nope]\n---\n");
    writeFileSync(join(home, "config.yaml"), `notes: ${vault}\n`);
    const calls: { agent: string; model: string; effort: string }[] = [];

    // Act
    const res = await runEval(home, comp, ["cf:2293B", "--no-verify"], calls);

    // Assert
    expect(res.code).toBe(0);
    expect(res.err).toContain('unknown taxonomy id "nope"');
    const notePath = join(vault, "Análises/cf/2293B.md");
    expect(existsSync(notePath)).toBe(true);
    const md = readFileSync(notePath, "utf8");
    expect(md).toContain("generated_by: lubu");
    expect(md).toContain("problem: cf:2293B");
    expect(md).toContain("[[Notas/Overflow|pit-overflow]]");
    expect(md).toContain("Check overflow on the prefix sum.");
  });

  it("eval without notes configured writes no vault file", async () => {
    // Arrange
    const { home, comp } = await setupEnv();
    const calls: { agent: string; model: string; effort: string }[] = [];

    // Act
    const res = await runEval(home, comp, ["cf:2293B", "--no-verify"], calls);

    // Assert
    expect(res.code).toBe(0);
    expect(res.err).toBe("");
    expect(existsSync(join(home, "Análises"))).toBe(false);
  });

  it("eval dry-run with notes configured writes no vault file", async () => {
    // Arrange
    const { home, comp } = await setupEnv();
    const vault = tempDir("lubu-eval-vault-");
    writeFileSync(join(home, "config.yaml"), `notes: ${vault}\n`);
    const calls: { agent: string; model: string; effort: string }[] = [];

    // Act
    const res = await runEval(home, comp, ["cf:2293B", "--dry-run", "--no-verify"], calls);

    // Assert
    expect(res.code).toBe(0);
    expect(res.err).toBe("");
    expect(existsSync(join(vault, "Análises"))).toBe(false);
  });

  it("eval given a missing vault folder keeps the saved evaluation and warns", async () => {
    // Arrange
    const { home, comp } = await setupEnv();
    const missing = join(home, "missing-vault");
    writeFileSync(join(home, "config.yaml"), `notes: ${missing}\n`);
    const calls: { agent: string; model: string; effort: string }[] = [];

    // Act
    const res = await runEval(home, comp, ["cf:2293B", "--no-verify"], calls);

    // Assert
    expect(res.code).toBe(0);
    expect(res.out).toContain("cf:2293B (attempt #1, evaluated)");
    expect(res.err).toContain("warning:");
    expect(res.err).toContain("lubu vault export");
    const db = openDatabase(join(home, "lubu.db"));
    const rows = await db.selectFrom("evaluation").select("id").execute();
    await db.destroy();
    expect(rows).toHaveLength(1);
  });

  it("eval hint and stress export analyses and warn on write failure", async () => {
    // Arrange: hint
    const hintEnv = await setupEnv();
    const hintVault = tempDir("lubu-eval-hint-vault-");
    writeFileSync(join(hintEnv.home, "config.yaml"), `notes: ${hintVault}\n`);

    // Act: hint
    const hintRes = await runHint(hintEnv.home, hintEnv.comp, ["cf:2293B", "--hint", "1"]);

    // Assert: hint
    expect(hintRes.code).toBe(0);
    expect(hintRes.err).toBe("");
    expect(readFileSync(join(hintVault, "Análises/cf/2293B.md"), "utf8")).toContain(
      "### Dica nível 1",
    );

    // Arrange: stress with missing vault (tests warning path)
    const stressEnv = await setupStress();
    const missing = join(stressEnv.home, "missing-vault");
    writeFileSync(join(stressEnv.home, "config.yaml"), `notes: ${missing}\n`);

    // Act: stress
    const stressRes = await runStressEval(
      stressEnv.home,
      stressEnv.comp,
      ["cf:2171A", "--stress"],
      { wrongFrom: 2 },
    );

    // Assert: stress saved and warned
    expect(stressRes.code).toBe(0);
    expect(stressRes.err).toContain("warning:");
    expect(stressRes.err).toContain("lubu vault export");
    const db = openDatabase(join(stressEnv.home, "lubu.db"));
    const rows = await db.selectFrom("evaluation").select("id").execute();
    await db.destroy();
    expect(rows).toHaveLength(1);
  });
});

describe("lubu eval contest timing", () => {
  it("eval command prints contest timing in output and dry-run when available", async () => {
    // Arrange
    const { home, comp, attemptId } = await setupEnv();
    const start = Date.parse("2026-10-01T12:00:00.000Z");
    const db = openDatabase(join(home, "lubu.db"));
    await db
      .insertInto("contest")
      .values({
        id: "cf:2293",
        site: "cf",
        name: "cf:2293",
        created_at: new Date(start).toISOString(),
        updated_at: new Date(start).toISOString(),
      })
      .execute();
    const part = await db
      .insertInto("participation")
      .values({
        contest_id: "cf:2293",
        mode: "live",
        started_at: new Date(start).toISOString(),
        source: "test",
        created_at: new Date(start).toISOString(),
      })
      .returning("id")
      .executeTakeFirstOrThrow();
    await db
      .updateTable("attempt")
      .set({
        participation_id: part.id,
        submitted_at: new Date(start + 48 * 60_000).toISOString(),
        submitted_at_precision: "exact",
      })
      .where("id", "=", attemptId)
      .execute();
    await db.destroy();
    const calls: { agent: string; model: string; effort: string }[] = [];

    // Act
    const dry = await runEval(home, comp, [String(attemptId), "--dry-run", "--no-verify"], calls);
    const full = await runEval(home, comp, [String(attemptId), "--no-verify"], calls);

    // Assert
    expect(dry.code).toBe(0);
    expect(dry.out).toContain("time: 48 min (from start)");
    expect(full.code).toBe(0);
    expect(full.out).toContain("time: 48 min (from start)");
  });

  it("eval command prints peer benchmarks in output and dry-run when available", async () => {
    // Arrange
    const { home, comp, attemptId } = await setupEnv();
    const start = Date.parse("2026-10-01T12:00:00.000Z");
    const db = openDatabase(join(home, "lubu.db"));
    await db
      .insertInto("contest")
      .values({
        id: "cf:2293",
        site: "cf",
        name: "cf:2293",
        created_at: new Date(start).toISOString(),
        updated_at: new Date(start).toISOString(),
      })
      .execute();
    const part = await db
      .insertInto("participation")
      .values({
        contest_id: "cf:2293",
        mode: "live",
        started_at: new Date(start).toISOString(),
        source: "test",
        created_at: new Date(start).toISOString(),
      })
      .returning("id")
      .executeTakeFirstOrThrow();
    await db
      .updateTable("attempt")
      .set({
        participation_id: part.id,
        submitted_at: new Date(start + 35 * 60_000).toISOString(),
        submitted_at_precision: "exact",
      })
      .where("id", "=", attemptId)
      .execute();
    await db
      .insertInto("contest_peer_benchmark")
      .values([
        {
          problem_id: "cf:2293B",
          contest_id: "cf:2293",
          band: "peer",
          p25_minutes: 12,
          median_minutes: 18,
          p75_minutes: 27,
          sample_size: 140,
          rating_low: 1800,
          rating_high: 2000,
          source: "cf-api",
          fetched_at: new Date(start).toISOString(),
        },
        {
          problem_id: "cf:2293B",
          contest_id: "cf:2293",
          band: "higher",
          p25_minutes: 8,
          median_minutes: 11,
          p75_minutes: 16,
          sample_size: 65,
          rating_low: 2100,
          rating_high: 2300,
          source: "cf-api",
          fetched_at: new Date(start).toISOString(),
        },
      ])
      .execute();
    await db.destroy();
    const calls: { agent: string; model: string; effort: string }[] = [];

    // Act
    const dry = await runEval(home, comp, [String(attemptId), "--dry-run", "--no-verify"], calls);
    const full = await runEval(home, comp, [String(attemptId), "--no-verify"], calls);

    // Assert
    const expectedLine =
      "benchmarks: peers (1900±100): med 18m / p75 27m (n=140); higher (2100–2300): med 11m / p75 16m (n=65)";
    expect(dry.code).toBe(0);
    expect(dry.out).toContain(expectedLine);
    expect(full.code).toBe(0);
    expect(full.out).toContain(expectedLine);
  });
});
