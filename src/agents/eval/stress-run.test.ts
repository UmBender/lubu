import { describe, expect, it } from "vitest";
import { fixedClock, type Clock } from "../../core/clock.ts";
import { seededRng } from "../../core/rng.ts";
import type { Program } from "./programs.ts";
import type { SandboxExit } from "./sandbox.ts";
import { MAX_SHOWN_CHARS, runDirect, runStress, type StressInput } from "./stress-run.ts";

const matching = (pattern: RegExp) => expect.stringMatching(pattern) as unknown;

type Play = (args: readonly string[], stdin: string) => string | Partial<SandboxExit>;

function exitOf(result: string | Partial<SandboxExit>): SandboxExit {
  const base = { code: 0, stdout: "", stderr: "", truncated: false, timedOut: false, timeMs: 1 };
  return typeof result === "string" ? { ...base, stdout: result } : { ...base, ...result };
}

const program = (play: Play): Program => ({
  run: (args, stdin) => Promise.resolve(exitOf(play(args, stdin))),
});

/** The generator prints the size; the right answer is its double. */
const GENERATOR = program((args) => `${args[1]}\n`);
const BRUTE = program((_args, stdin) => `${2 * Number(stdin)}\n`);
const TIMEOUT: Partial<SandboxExit> = { code: null, timedOut: true };

function input(over: Partial<StressInput>): StressInput {
  return {
    solution: BRUTE,
    generator: GENERATOR,
    brute: BRUTE,
    uniqueOutput: true,
    maxTests: 40,
    samples: [],
    rng: seededRng(5),
    clock: fixedClock(0),
    ...over,
  };
}

/** Right up to size 2, then it plays the given failure. */
const failsFrom3 = (failure: string | Partial<SandboxExit>) =>
  program((_args, stdin) => (Number(stdin) < 3 ? `${2 * Number(stdin)}\n` : failure));

describe("stress loop", () => {
  it("stress loop given a wrong answer reports the case, the seed and the size", async () => {
    // Arrange
    const seeds: string[] = [];
    const generator = program((args) => {
      seeds.push(args[0] ?? "");
      return `${args[1]}\n`;
    });

    // Act
    const run = await runStress(input({ generator, solution: failsFrom3("5\n") }));

    // Assert: 40 cases over 20 sizes are two cases of each size.
    expect(run).toEqual({
      status: "done",
      samplesChecked: 0,
      tests: 5,
      stopped: "counterexample",
      counterexample: {
        failure: "WA",
        detail: 'line 1: expected "6", got "5"',
        input: "3\n",
        expected: "6\n",
        actual: "5\n",
        seed: Number(seeds[4]),
        size: 3,
      },
    });
    expect(new Set(seeds).size).toBe(5);
  });

  it("stress loop given a crash or a timeout of the solution reports RE or TLE", async () => {
    // Act
    const crash = await runStress(
      input({
        solution: failsFrom3({ code: 1, stderr: "==1==ERROR: AddressSanitizer: overflow" }),
      }),
    );
    const slow = await runStress(input({ solution: failsFrom3(TIMEOUT), uniqueOutput: false }));

    // Assert
    expect(crash).toMatchObject({
      counterexample: {
        failure: "RE",
        size: 3,
        detail: "==1==ERROR: AddressSanitizer: overflow",
      },
    });
    expect(slow).toMatchObject({
      counterexample: {
        failure: "TLE",
        size: 3,
        detail: "stopped at the local time limit of 2000 ms",
      },
    });
  });

  it("stress loop without a unique output ignores a different answer", async () => {
    // Act
    const run = await runStress(input({ solution: failsFrom3("5\n"), uniqueOutput: false }));

    // Assert
    expect(run).toEqual({
      status: "done",
      samplesChecked: 0,
      tests: 40,
      stopped: "tests",
      counterexample: null,
    });
  });

  it("stress loop given a broken generator or brute force rejects the proposal", async () => {
    // Arrange: my solution would fail too, and that must not count.
    const broken: [Partial<StressInput>, RegExp][] = [
      [{ generator: program(() => ({ code: 1, stderr: "boom" })) }, /generator.*exit code 1/s],
      [{ generator: program(() => TIMEOUT) }, /generator.*time limit/],
      [{ generator: program(() => ({ stdout: "1", truncated: true })) }, /generator.*output/],
      [{ generator: program(() => " \n") }, /generator.*empty/],
      [{ brute: program(() => ({ code: 139 })) }, /brute force.*exit code 139/s],
      [{ brute: program(() => TIMEOUT) }, /brute force.*time limit/],
      [{ brute: program(() => ({ stdout: "1", truncated: true })) }, /brute force.*output/],
    ];

    for (const [over, message] of broken) {
      // Act
      const run = await runStress(input({ ...over, solution: program(() => TIMEOUT) }));

      // Assert
      expect(run).toMatchObject({ status: "rejected", error: matching(message) });
    }
  });

  it("stress loop given a brute force that disagrees with a sample rejects the proposal", async () => {
    // Arrange
    const samples = [
      { name: "1", input: "4\n", expected: "8\n" },
      { name: "2", input: "5\n", expected: "11\n" },
    ];

    // Act
    const unique = await runStress(input({ samples }));
    const several = await runStress(input({ samples, uniqueOutput: false }));
    const crash = await runStress(
      input({ samples, uniqueOutput: false, brute: program(() => ({ code: 1 })) }),
    );

    // Assert
    expect(unique).toMatchObject({
      status: "rejected",
      error: matching(/brute force.*sample 2.*expected "11", got "10"/s),
    });
    expect(several).toMatchObject({ status: "done", samplesChecked: 2, tests: 40 });
    expect(crash).toMatchObject({ status: "rejected", error: matching(/sample 1/) });
  });

  it("stress loop stops at the total time limit", async () => {
    // Arrange: each reading of the clock is 50 s after the one before.
    let now = 0;
    const clock: Clock = { now: () => (now += 50_000) };

    // Act
    const run = await runStress(input({ clock }));

    // Assert
    expect(run).toMatchObject({ status: "done", stopped: "time", counterexample: null });
    expect(run).toHaveProperty("tests", 2);
  });

  it("direct counterexample counts only when the solution fails on it", async () => {
    // Arrange
    const direct = { input: "3\n", expected: "6\n", uniqueOutput: true };
    const long = "9".repeat(MAX_SHOWN_CHARS + 10);

    // Act
    const wrong = await runDirect({ ...direct, solution: failsFrom3("5\n") });
    const right = await runDirect({ ...direct, solution: BRUTE });
    const several = await runDirect({
      ...direct,
      uniqueOutput: false,
      solution: failsFrom3("5\n"),
    });
    const cut = await runDirect({ ...direct, solution: failsFrom3(long) });

    // Assert
    expect(wrong).toMatchObject({
      tests: 1,
      stopped: "counterexample",
      counterexample: { failure: "WA", input: "3\n", expected: "6\n", seed: null, size: null },
    });
    for (const run of [right, several]) {
      expect(run).toMatchObject({ tests: 1, stopped: "tests", counterexample: null });
    }
    expect(cut).toHaveProperty("counterexample.actual", `${"9".repeat(MAX_SHOWN_CHARS)}\n[cut]`);
  });
});
