import type { Clock } from "../../core/clock.ts";
import type { Rng } from "../../core/rng.ts";
import { STRESS_LIMITS, type Program } from "./programs.ts";
import type { SandboxExit } from "./sandbox.ts";
import type { Sample } from "./samples.ts";
import type { Counterexample } from "./stress-schema.ts";
import { judge } from "./verify.ts";

// The stress loop: generator, brute force and solution on growing cases until
// the solution fails (ADR-T07c-1). No agent and no database here.

/** The most cases of a run, whatever the agent asks for. */
export const MAX_TESTS = 500;
/** The sizes given to the generator go from 1 to this. */
export const MAX_SIZE = 20;
/** For the samples and the cases together. */
export const TOTAL_MS = 120_000;
/** What is kept of each text of a counterexample. */
export const MAX_SHOWN_CHARS = 2048;
/** Seeds fit a signed 32-bit integer, so that any generator can parse them. */
const MAX_SEED = 2 ** 31 - 1;

export interface StressInput {
  solution: Program;
  generator: Program;
  brute: Program;
  /** False when the problem accepts several answers: only RE and TLE count. */
  uniqueOutput: boolean;
  maxTests: number;
  samples: readonly Sample[];
  rng: Rng;
  clock: Clock;
}

export interface DirectInput {
  solution: Program;
  input: string;
  expected: string;
  uniqueOutput: boolean;
}

export interface StressDone {
  status: "done";
  samplesChecked: number;
  tests: number;
  stopped: "counterexample" | "tests" | "time";
  counterexample: Counterexample | null;
}

/** "rejected": the programs of the agent are wrong, so nothing was proven. */
export type StressRun = StressDone | { status: "rejected"; error: string };

const shown = (text: string) =>
  text.length > MAX_SHOWN_CHARS ? `${text.slice(0, MAX_SHOWN_CHARS)}\n[cut]` : text;

/** Why a run of the agent's own program cannot be used, or null when it can. */
function unusable(exit: SandboxExit): string | null {
  if (exit.timedOut) return `reached the time limit of ${STRESS_LIMITS.runMs} ms`;
  if (exit.truncated) return `went over the output limit of ${STRESS_LIMITS.outputBytes} bytes`;
  if (exit.code !== 0) return `failed: ${judge({ expected: "" }, exit, STRESS_LIMITS).detail}`;
  return null;
}

/** Runs the solution on one case; null when it did not fail. */
async function tryCase(
  solution: Program,
  uniqueOutput: boolean,
  test: Pick<Counterexample, "input" | "expected" | "seed" | "size">,
): Promise<Counterexample | null> {
  const exit = await solution.run([], test.input);
  const { status, detail } = judge(test, exit, STRESS_LIMITS);
  if (status === "PASS" || (status === "WA" && !uniqueOutput)) return null;
  return {
    failure: status,
    detail: detail ?? "",
    input: shown(test.input),
    expected: shown(test.expected),
    actual: shown(exit.stdout),
    seed: test.seed,
    size: test.size,
  };
}

export async function runStress(input: StressInput): Promise<StressRun> {
  const { solution, generator, brute, uniqueOutput, samples, rng, clock } = input;
  const startedAt = clock.now();
  const reject = (error: string): StressRun => ({ status: "rejected", error });
  const done = (
    tests: number,
    stopped: StressDone["stopped"],
    counterexample: Counterexample | null = null,
  ): StressRun => ({
    status: "done",
    samplesChecked: samples.length,
    tests,
    stopped,
    counterexample,
  });

  for (const sample of samples) {
    const exit = await brute.run([], sample.input);
    const bad = unusable(exit);
    if (bad !== null) return reject(`the brute force ${bad} (sample ${sample.name})`);
    const { detail } = judge(sample, exit, STRESS_LIMITS);
    if (detail !== null && uniqueOutput) {
      return reject(`the brute force is wrong on sample ${sample.name}: ${detail}`);
    }
  }

  const tests = Math.min(input.maxTests, MAX_TESTS);
  for (let i = 0; i < tests; i++) {
    if (clock.now() - startedAt >= TOTAL_MS) return done(i, "time");
    const size = 1 + Math.floor((i * MAX_SIZE) / tests);
    const seed = rng.int(1, MAX_SEED);
    const label = `seed ${seed}, size ${size}`;
    const made = await generator.run([String(seed), String(size)], "");
    const badCase = unusable(made) ?? (made.stdout.trim() === "" ? "printed an empty case" : null);
    if (badCase !== null) return reject(`the generator ${badCase} (${label})`);
    const answer = await brute.run([], made.stdout);
    const badAnswer = unusable(answer);
    if (badAnswer !== null) return reject(`the brute force ${badAnswer} (${label})`);
    const found = await tryCase(solution, uniqueOutput, {
      input: made.stdout,
      expected: answer.stdout,
      seed,
      size,
    });
    if (found !== null) return done(i + 1, "counterexample", found);
  }
  return done(tests, "tests");
}

/** Runs the solution on the input the agent says it fails. */
export async function runDirect(input: DirectInput): Promise<StressDone> {
  const { solution, uniqueOutput, input: text, expected } = input;
  const found = await tryCase(solution, uniqueOutput, {
    input: text,
    expected,
    seed: null,
    size: null,
  });
  return {
    status: "done",
    samplesChecked: 0,
    tests: 1,
    stopped: found === null ? "tests" : "counterexample",
    counterexample: found,
  };
}
