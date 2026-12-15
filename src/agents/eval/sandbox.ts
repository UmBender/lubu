import type { Clock } from "../../core/clock.ts";

// The sandbox of every local compile and run (ADR-T07b-1): bwrap with no
// network, a read-only system, no home folder and one writable folder. There
// is no way to run anything here without it.

export interface SandboxOptions {
  /** The bwrap executable (node for the fake in tests). */
  bwrap: string;
  /** Arguments before bwrap's own (the fake's script path in tests). */
  prefixArgs?: string[];
  /** The PATH used to find bwrap, the only variable it gets. */
  path?: string;
  clock: Clock;
}

export interface SandboxRun {
  command: readonly string[];
  /** The folder mounted at /work, the only writable one that persists. */
  workDir: string;
  stdin: string;
  timeoutMs: number;
  /** The most kept of each of stdout and stderr; the rest is dropped. */
  outputBytes: number;
}

export interface SandboxExit {
  code: number | null;
  stdout: string;
  stderr: string;
  /** True when stdout went over the limit. */
  truncated: boolean;
  timedOut: boolean;
  timeMs: number;
}

/** The arguments of bwrap for one command. */
export function sandboxArgs(workDir: string, command: readonly string[]): string[] {
  throw new Error(`todo: ${workDir} ${command.join(" ")}`);
}

/** Runs one command in the sandbox; rejects when bwrap itself cannot start. */
export function runSandboxed(options: SandboxOptions, run: SandboxRun): Promise<SandboxExit> {
  return Promise.reject(new Error(`todo: ${options.bwrap} ${run.workDir}`));
}
