import type { z } from "zod";
import type { Env } from "../store/data-dir.ts";

// The common runner of the agents (ADR-0002, ADR-T08-1): `agy -p` as a
// subprocess, in an empty folder of its own, with the JSON schema of the
// answer. The answer is validated again here; an invalid one is reported,
// never repaired.

export type Effort = "low" | "medium" | "high";

export interface AgentCall<T> {
  model: string;
  effort: Effort;
  prompt: string;
  schema: z.ZodType<T>;
  timeoutMs: number;
}

export interface AgentUsage {
  inputTokens: number;
  outputTokens: number;
}

export type AgentResult<T> =
  | { status: "ok"; output: T; raw: string; usage: AgentUsage | null }
  | { status: "invalid-output"; raw: string; error: string }
  | { status: "failed"; raw: string; error: string }
  | { status: "quota"; raw: string; error: string };

export interface AgentRunner {
  readonly agent: "agy" | "claude";
  run<T>(call: AgentCall<T>): Promise<AgentResult<T>>;
}

export interface AgyOptions {
  /** The executable (`agy`, or node for the fake in tests). */
  command: string;
  /** Arguments before agy's own (the fake's script path in tests). */
  prefixArgs?: string[];
  /** The environment of the subprocess. */
  env?: Env;
}

export function agyRunner(options: AgyOptions): AgentRunner {
  void options;
  throw new Error("todo");
}
