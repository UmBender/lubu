import { spawn } from "node:child_process";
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

/**
 * Memory is limited by ASan itself: `prlimit --as` breaks it. Leaks are normal
 * in contest code and must not fail a run.
 */
const ASAN_OPTIONS = "hard_rss_limit_mb=1024:detect_leaks=0";

/** The arguments of bwrap for one command. */
export function sandboxArgs(workDir: string, command: readonly string[]): string[] {
  return [
    "--unshare-all",
    "--die-with-parent",
    "--new-session",
    ...["--ro-bind", "/usr", "/usr"],
    ...["--symlink", "usr/lib", "/lib"],
    ...["--symlink", "usr/lib", "/lib64"],
    ...["--symlink", "usr/bin", "/bin"],
    ...["--proc", "/proc"],
    ...["--dev", "/dev"],
    ...["--tmpfs", "/tmp"],
    ...["--bind", workDir, "/work"],
    ...["--chdir", "/work"],
    "--clearenv",
    ...["--setenv", "PATH", "/usr/bin"],
    ...["--setenv", "ASAN_OPTIONS", ASAN_OPTIONS],
    ...command,
  ];
}

/** Keeps the first bytes of a stream and drops the rest. */
function keepFirst(limit: number) {
  const chunks: Buffer[] = [];
  let size = 0;
  return {
    add(chunk: Buffer): void {
      if (size < limit) chunks.push(chunk.subarray(0, limit - size));
      size += chunk.length;
    },
    text: () => Buffer.concat(chunks).toString("utf8"),
    over: () => size > limit,
  };
}

/** Runs one command in the sandbox; rejects when bwrap itself cannot start. */
export function runSandboxed(options: SandboxOptions, run: SandboxRun): Promise<SandboxExit> {
  return new Promise((resolve, reject) => {
    const stdout = keepFirst(run.outputBytes);
    const stderr = keepFirst(run.outputBytes);
    let timedOut = false;
    const startedAt = options.clock.now();
    const child = spawn(
      options.bwrap,
      [...(options.prefixArgs ?? []), ...sandboxArgs(run.workDir, run.command)],
      {
        cwd: run.workDir,
        // Only PATH: the rest of my environment may hold credentials.
        env: options.path === undefined ? {} : { PATH: options.path },
        stdio: ["pipe", "pipe", "pipe"],
        // A process group of its own, so that a timeout can kill all of it.
        detached: true,
      },
    );
    const timer = setTimeout(() => {
      timedOut = true;
      try {
        process.kill(-(child.pid as number), "SIGKILL");
      } catch {
        // The group ended just before the limit.
      }
    }, run.timeoutMs);
    child.stdout.on("data", (chunk: Buffer) => stdout.add(chunk));
    child.stderr.on("data", (chunk: Buffer) => stderr.add(chunk));
    // A program may end without reading its input.
    child.stdin.on("error", () => undefined);
    child.stdin.end(run.stdin);
    child.on("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve({
        code,
        stdout: stdout.text(),
        stderr: stderr.text(),
        truncated: stdout.over(),
        timedOut,
        timeMs: options.clock.now() - startedAt,
      });
    });
  });
}
