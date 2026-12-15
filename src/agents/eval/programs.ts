import type { SandboxExit } from "./sandbox.ts";
import type { ToolchainProbe, VerifierLimits, VerifierOptions } from "./verify.ts";

// Several programs compiled and run in the sandbox of ADR-T07b-1, for the
// stress test (ADR-T07c-1).

export const STRESS_LIMITS: VerifierLimits = {
  compileMs: 60_000,
  runMs: 2_000,
  outputBytes: 1024 * 1024,
};

export interface Program {
  run(args: readonly string[], stdin: string): Promise<SandboxExit>;
}

export type Built = { ok: true; program: Program } | { ok: false; detail: string };

export type Compile = (source: string) => Promise<Built>;

export interface ProgramBench {
  probe(): Promise<ToolchainProbe>;
  /** The compiled programs live, each in its own folder, until `work` ends. */
  session<T>(work: (compile: Compile) => Promise<T>): Promise<T>;
}

export function programBench(_options: VerifierOptions): ProgramBench {
  throw new Error("todo");
}
