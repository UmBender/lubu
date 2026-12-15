import type { Clock } from "../../core/clock.ts";
import type { Rng } from "../../core/rng.ts";
import type { Program } from "./programs.ts";
import type { Sample } from "./samples.ts";
import type { Counterexample } from "./stress-schema.ts";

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

export function runStress(_input: StressInput): Promise<StressRun> {
  throw new Error("todo");
}

/** Runs the solution on the input the agent says it fails. */
export function runDirect(_input: DirectInput): Promise<StressDone> {
  throw new Error("todo");
}
