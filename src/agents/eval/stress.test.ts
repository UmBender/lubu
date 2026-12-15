import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { seedAttempt } from "../../../tests/fixtures/capture.ts";
import { fixedClock } from "../../core/clock.ts";
import { seededRng } from "../../core/rng.ts";
import { storeCode } from "../../store/code-store.ts";
import { migrateToLatest, openDatabase } from "../../store/db.ts";
import type { AgentCall, AgentResult, AgentRunner } from "../runner.ts";
import type { ProgramBench } from "./programs.ts";
import type { SandboxExit } from "./sandbox.ts";
import { stressAttempt, type StressOptions } from "./stress.ts";
import type { StressProposal, StressQuestions } from "./stress-schema.ts";
import type { ToolchainProbe } from "./verify.ts";

const STATEMENT =
  "A lighthouse keeper owns n lamps in a row and may switch any two neighbours at once. Print the largest number of lamps that can shine together.";
const SOLUTION = "int main(){int s=0;} // solution\n";
const PROPOSAL: StressProposal = {
  unique_output: true,
  proposal: { generator_cpp: "// generator", brute_cpp: "// brute", max_tests: 20 },
};
const QUESTIONS: StressQuestions = { socratic_questions: ["What happens when the size is 2?"] };
const matching = (pattern: RegExp) => expect.stringMatching(pattern) as unknown;
const dirs: string[] = [];

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

/**
 * Plays the programs by the word in their source: the generator prints the
 * size, the brute force echoes it and the solution is wrong from `wrongFrom` on.
 */
function fakeBench(options: { wrongFrom?: number; probe?: ToolchainProbe } = {}) {
  const compiled: string[] = [];
  const exit = (stdout: string, code = 0): SandboxExit => ({
    code,
    stdout,
    stderr: "",
    truncated: false,
    timedOut: false,
    timeMs: 1,
  });
  const play = (source: string, args: readonly string[], stdin: string): SandboxExit => {
    if (source.includes("crash")) return exit("", 1);
    if (source.includes("generator")) return exit(`${args[1]}\n`);
    const wrong = source.includes("solution") && Number(stdin) >= (options.wrongFrom ?? Infinity);
    return exit(wrong ? "oops\n" : stdin);
  };
  const bench: ProgramBench = {
    probe: () => Promise.resolve(options.probe ?? { ok: true, compiler: "g++ 1" }),
    session: (work) =>
      work((source) => {
        compiled.push(source);
        return Promise.resolve(
          source.includes("broken")
            ? { ok: false, detail: "main.cpp:1:1: error" }
            : {
                ok: true,
                program: { run: (args, stdin) => Promise.resolve(play(source, args, stdin)) },
              },
        );
      }),
  };
  return { bench, compiled };
}

type Reply = { answer: unknown } | AgentResult<never>;

/** Gives the replies in order and keeps the prompts. */
function fakeRunner(replies: Reply[]) {
  const prompts: string[] = [];
  const runner: AgentRunner = {
    agent: "claude",
    run<T>(call: AgentCall<T>): Promise<AgentResult<T>> {
      prompts.push(call.prompt);
      const reply = replies[prompts.length - 1];
      if (reply === undefined) throw new Error("the agent was called once more than expected");
      if (!("answer" in reply)) return Promise.resolve(reply);
      const output = call.schema.parse(reply.answer);
      const raw = JSON.stringify(reply.answer);
      return Promise.resolve({ status: "ok", output, raw, usage: null });
    },
  };
  return { runner, prompts };
}

async function setup(
  over: Partial<StressOptions> = {},
  seed: { verdict?: string; code?: string } = {},
) {
  const dataDir = mkdtempSync(join(tmpdir(), "lubu-stress-"));
  dirs.push(dataDir);
  const db = openDatabase(":memory:");
  await migrateToLatest(db);
  const stored = storeCode(dataDir, Buffer.from(seed.code ?? SOLUTION), "cpp");
  const attemptId = await seedAttempt(db, {
    problem: "cf:2293B",
    verdict: seed.verdict ?? "WA",
    sha: stored.sha256,
  });
  const options: StressOptions = {
    db,
    dataDir,
    bench: fakeBench({ wrongFrom: 2 }).bench,
    runner: fakeRunner([{ answer: PROPOSAL }, { answer: QUESTIONS }]).runner,
    clock: fixedClock(Date.UTC(2026, 11, 15, 22)),
    rng: seededRng(1),
    attemptId,
    model: "opus",
    effort: "high",
    samples: [],
    statement: () => Promise.resolve(STATEMENT),
    ...over,
  };
  const rows = async () => ({
    runs: await db.selectFrom("agent_run").selectAll().orderBy("id").execute(),
    evaluations: await db.selectFrom("evaluation").selectAll().orderBy("id").execute(),
  });
  return { options, rows };
}

const expectNoStatement = (value: unknown) => {
  expect(JSON.stringify(value)).not.toContain("lighthouse keeper");
};

describe("stressAttempt", () => {
  it("stress with a proven counterexample stores it with the questions and the programs", async () => {
    // Arrange
    const { options, rows } = await setup();

    // Act
    const out = await stressAttempt(options);

    // Assert
    const result = {
      ...PROPOSAL,
      samples_checked: 0,
      tests: 2,
      stopped: "counterexample",
      counterexample: {
        failure: "WA",
        detail: 'line 1: expected "2", got "oops"',
        input: "2\n",
        expected: "2\n",
        actual: "oops\n",
        seed: expect.any(Number) as number,
        size: 2,
      },
      ...QUESTIONS,
    };
    expect(out).toMatchObject({ status: "stressed", problemId: "cf:2293B", result });
    const { runs, evaluations } = await rows();
    expect(runs).toMatchObject([
      { prompt_id: "attempt-stress-proposal", status: "ok", agent: "claude", model: "opus" },
      { prompt_id: "attempt-stress", status: "ok", agent: "claude", model: "opus" },
    ]);
    expect(evaluations).toMatchObject([
      { schema_id: "attempt-stress", schema_version: 1, agent_run_id: runs[1]?.id },
    ]);
    expect(JSON.parse(evaluations[0]?.result_json ?? "")).toEqual(result);
    expectNoStatement([runs, evaluations]);
  });

  it("stress without a counterexample stores a normal result and asks no questions", async () => {
    // Arrange
    const loop = await setup({
      bench: fakeBench().bench,
      runner: fakeRunner([{ answer: PROPOSAL }]).runner,
    });
    const answer = { unique_output: true, proposal: { input: "7\n", expected_output: "7\n" } };
    const direct = await setup({
      bench: fakeBench().bench,
      runner: fakeRunner([{ answer }]).runner,
    });

    for (const [{ options, rows }, tests] of [
      [loop, 20],
      [direct, 1],
    ] as const) {
      // Act
      const out = await stressAttempt(options);

      // Assert
      const result = { tests, stopped: "tests", counterexample: null, socratic_questions: [] };
      expect(out).toMatchObject({ status: "stressed", result });
      const { runs, evaluations } = await rows();
      expect(runs).toMatchObject([{ prompt_id: "attempt-stress-proposal", status: "ok" }]);
      expect(evaluations).toMatchObject([
        { schema_id: "attempt-stress", agent_run_id: runs[0]?.id },
      ]);
    }
  });

  it("stress question prompt has the counterexample, forbids code and leaves the statement out", async () => {
    // Arrange
    const { runner, prompts } = fakeRunner([{ answer: PROPOSAL }, { answer: QUESTIONS }]);
    const { options } = await setup({ runner });

    // Act
    await stressAttempt(options);

    // Assert
    expect(prompts).toHaveLength(2);
    expect(prompts[0]).toContain(STATEMENT);
    expect(prompts[0]).toContain(SOLUTION.trim());
    expect(prompts[1]).toContain('line 1: expected "2", got "oops"');
    expect(prompts[1]).toContain(SOLUTION.trim());
    expect(prompts[1]).toMatch(/do not write any code/i);
    expectNoStatement(prompts[1]);
  });

  it("stress given questions with code keeps the counterexample and fails", async () => {
    // Arrange
    const fence = "```";
    const coded = { socratic_questions: [`Why not ${fence}\nlong long s;\n${fence}?`] };
    const quoted = { socratic_questions: [`Is this the goal: ${STATEMENT}`] };
    const quota: Reply = { status: "quota", raw: "", error: "usage limit" };
    const cases: [Reply, string, RegExp, string][] = [
      [{ answer: coded }, "failed", /code block/, "invalid-output"],
      [{ answer: quoted }, "failed", /statement/, "invalid-output"],
      [quota, "quota", /usage limit/, "failed"],
    ];

    for (const [reply, status, error, stored] of cases) {
      const { options, rows } = await setup({
        runner: fakeRunner([{ answer: PROPOSAL }, reply]).runner,
      });

      // Act
      const out = await stressAttempt(options);

      // Assert
      expect(out).toMatchObject({
        status,
        error: matching(error),
        unfinished: { counterexample: { failure: "WA", size: 2 }, socratic_questions: [] },
      });
      const { runs, evaluations } = await rows();
      expect(runs.map((r) => r.status)).toEqual(["ok", stored]);
      expect(evaluations).toEqual([]);
      expectNoStatement(runs);
    }
  });

  it("stress given a rejected proposal records invalid output and no evaluation", async () => {
    // Arrange
    const bad: [Partial<{ generator_cpp: string; brute_cpp: string }>, RegExp][] = [
      [{ generator_cpp: "// broken generator" }, /generator does not compile/],
      [{ brute_cpp: "// broken brute" }, /brute force does not compile/],
      [{ brute_cpp: "// crash" }, /brute force/],
    ];

    for (const [over, error] of bad) {
      const answer = { ...PROPOSAL, proposal: { ...PROPOSAL.proposal, ...over } };
      const { options, rows } = await setup({ runner: fakeRunner([{ answer }]).runner });

      // Act
      const out = await stressAttempt(options);

      // Assert
      expect(out).toMatchObject({
        status: "failed",
        error: matching(error),
        unfinished: null,
      });
      const { runs, evaluations } = await rows();
      expect(runs).toMatchObject([
        { status: "invalid-output", output_json: null, error: matching(error) },
      ]);
      expect(runs[0]?.raw_output).toContain("max_tests");
      expect(evaluations).toEqual([]);
    }
  });

  it("stress given an answer that quotes the statement rejects it and stores none of it", async () => {
    // Arrange
    const answer = {
      ...PROPOSAL,
      proposal: { ...PROPOSAL.proposal, brute_cpp: `// brute\n// ${STATEMENT}` },
    };
    const { options, rows } = await setup({ runner: fakeRunner([{ answer }]).runner });

    // Act
    const out = await stressAttempt(options);

    // Assert
    expect(out).toMatchObject({ status: "failed", error: matching(/statement/) });
    const { runs, evaluations } = await rows();
    expect(runs).toMatchObject([{ status: "invalid-output", raw_output: null, output_json: null }]);
    expect(evaluations).toEqual([]);
    expectNoStatement([out, runs]);
  });

  it("stress given a failing agent stores only the kind of failure", async () => {
    // Arrange
    const echo = `prompt: ${STATEMENT}`;
    for (const status of ["failed", "invalid-output", "quota"] as const) {
      const { options, rows } = await setup({
        runner: fakeRunner([{ status, raw: echo, error: echo }]).runner,
      });

      // Act
      const out = await stressAttempt(options);

      // Assert
      expect(out).toMatchObject({ status: status === "quota" ? "quota" : "failed", error: echo });
      const { runs, evaluations } = await rows();
      expect(runs).toMatchObject([
        { status: status === "invalid-output" ? status : "failed", raw_output: null },
      ]);
      expect(runs[0]?.error).toContain(status);
      expect(evaluations).toEqual([]);
      expectNoStatement(runs);
    }
  });

  it("stress fails before the agent when it cannot run", async () => {
    // Arrange: a runner without replies throws when it is called.
    const none = fakeRunner([]).runner;
    const noSandbox: ToolchainProbe = { ok: false, reason: "no-sandbox", detail: "no bwrap here" };
    const ac = await setup({ runner: none }, { verdict: "AC" });
    const sandbox = await setup({ runner: none, bench: fakeBench({ probe: noSandbox }).bench });
    const statement = await setup({ runner: none, statement: () => Promise.resolve(null) });
    const broken = await setup({ runner: none }, { code: "// broken solution" });
    const missing = await setup({ runner: none, attemptId: 999 });
    const python = await setup({ runner: none });
    const stored = storeCode(python.options.dataDir, Buffer.from("print(1)\n"), "py");
    await python.options.db
      .updateTable("attempt")
      .set({ code_sha256: stored.sha256, code_path: stored.path })
      .execute();

    for (const [{ options, rows }, error] of [
      [ac, /WA, RE or TLE.*AC/],
      [sandbox, /no bwrap here/],
      [statement, /statement/],
      [broken, /does not compile/],
      [missing, /attempt 999 not found/],
      [python, /C\+\+.*\.py/],
    ] as const) {
      // Act
      const out = await stressAttempt(options);

      // Assert
      expect(out).toMatchObject({ status: "failed", error: matching(error) });
      expect(await rows()).toEqual({ runs: [], evaluations: [] });
    }
  });

  it("stress on a dry run builds the prompt and compiles nothing", async () => {
    // Arrange
    const { bench, compiled } = fakeBench();
    const { options, rows } = await setup({ bench, runner: fakeRunner([]).runner, dryRun: true });

    // Act
    const out = await stressAttempt(options);

    // Assert
    expect(out).toMatchObject({ status: "dry-run", prompt: matching(new RegExp(STATEMENT)) });
    expect(compiled).toEqual([]);
    expect(await rows()).toEqual({ runs: [], evaluations: [] });
  });

  it("stress given the same inputs answers from the cache, and force runs again", async () => {
    // Arrange
    const replies = [1, 2, 3].flatMap(() => [{ answer: PROPOSAL }, { answer: QUESTIONS }]);
    const { runner, prompts } = fakeRunner(replies);
    const { options } = await setup({ runner });

    // Act
    const first = await stressAttempt(options);
    const offline = { ...options, statement: () => Promise.resolve(null), rng: seededRng(9) };
    const again = await stressAttempt(offline);
    const calls = prompts.length;
    const samples = [{ name: "1", input: "1\n", expected: "1\n" }];
    const otherSamples = await stressAttempt({ ...options, samples });
    const forced = await stressAttempt({ ...options, force: true });

    // Assert
    expect(again).toEqual({ ...first, status: "cached" });
    expect(calls).toBe(2);
    expect(otherSamples).toMatchObject({ status: "stressed", result: { samples_checked: 1 } });
    expect(forced.status).toBe("stressed");
    expect(prompts).toHaveLength(6);
  });
});
