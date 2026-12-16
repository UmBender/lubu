import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { runSandboxed, type SandboxExit } from "./sandbox.ts";
import {
  compileCpp,
  inTempFolder,
  localVerifier,
  type ToolchainProbe,
  type VerifierLimits,
  type VerifierOptions,
} from "./verify.ts";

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

export function programBench(options: VerifierOptions): ProgramBench {
  const limits = { ...STRESS_LIMITS, ...options.limits };
  return {
    probe: () => localVerifier(options).probe(),
    session: (work) =>
      inTempFolder((root) => {
        let count = 0;
        return work(async (source) => {
          count += 1;
          const workDir = join(root, String(count));
          mkdirSync(workDir);
          const built = await compileCpp(options, limits, workDir, source);
          if (!built.ok) return built;
          const run: Program["run"] = (args, stdin) =>
            runSandboxed(options, {
              command: ["./main", ...args],
              workDir,
              stdin,
              timeoutMs: limits.runMs,
              outputBytes: limits.outputBytes,
            });
          return { ok: true, program: { run } };
        });
      }),
  };
}
