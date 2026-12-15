import type { Sample } from "./samples.ts";
import type { SandboxOptions } from "./sandbox.ts";

// Local verification of an attempt (ADR-T07b-1): compiles the stored C++ with
// warnings and sanitizers and runs it on the samples, always in the sandbox.

export const CXX_FLAGS: readonly string[] = [
  "-std=gnu++20",
  "-O1",
  "-g",
  "-Wall",
  "-Wextra",
  "-fsanitize=address,undefined",
  "-fno-sanitize-recover=undefined",
];

export interface VerifierLimits {
  compileMs: number;
  runMs: number;
  outputBytes: number;
}

export const DEFAULT_LIMITS: VerifierLimits = {
  compileMs: 60_000,
  runMs: 10_000,
  outputBytes: 1024 * 1024,
};

/** What can run here: the compiler's version line, or why nothing can. */
export type ToolchainProbe =
  | { ok: true; compiler: string }
  | { ok: false; reason: "no-sandbox" | "no-compiler"; detail: string };

export type SampleStatus = "PASS" | "WA" | "RE" | "TLE";

export interface SampleResult {
  name: string;
  status: SampleStatus;
  timeMs: number;
  input: string;
  /** The short diff, the diagnostic or the limit; null when it passed. */
  detail: string | null;
}

export type CheckedVerification =
  | { status: "compile-error"; compiler: string; detail: string }
  | { status: "ran"; compiler: string; warnings: string | null; samples: SampleResult[] };

export interface SkippedVerification {
  status: "skipped";
  reason: "disabled" | "dry-run" | "not-cpp" | "no-sandbox" | "no-compiler";
  detail: string;
}

export type Verification = CheckedVerification | SkippedVerification;

export interface VerifyRequest {
  code: string;
  samples: readonly Sample[];
  /** The version line of the probe, repeated in the report. */
  compiler: string;
}

export interface LocalVerifier {
  probe(): Promise<ToolchainProbe>;
  verify(request: VerifyRequest): Promise<CheckedVerification>;
}

export interface VerifierOptions extends SandboxOptions {
  /** The C++ compiler, as seen inside the sandbox (only /usr is there). */
  cxx: string;
  limits?: Partial<VerifierLimits>;
}

/** The report as facts for the prompt, with what they do not prove. */
export function describeVerification(report: Verification): string {
  throw new Error(`todo: ${report.status}`);
}

export function localVerifier(options: VerifierOptions): LocalVerifier {
  return {
    probe: () => Promise.reject(new Error(`todo: ${options.cxx}`)),
    verify: (request) => Promise.reject(new Error(`todo: ${request.compiler}`)),
  };
}
