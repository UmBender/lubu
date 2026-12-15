import { spawn } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { z } from "zod";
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

/** Model ids that already name their effort level; agy refuses a second one. */
const LEVELED = /-(?:low|medium|high|xhigh|max)$/;

/** Messages of a usage limit (agy, and the Gemini and Claude errors it relays). */
const QUOTA = /quota|resource[_ ]exhausted|rate[ -]?limit|usage limit|too many requests/i;

const Envelope = z.object({
  status: z.string(),
  response: z.string().optional(),
  structured_output: z.unknown().optional(),
  usage: z.object({ input_tokens: z.number(), output_tokens: z.number() }).loose().optional(),
});

interface Exit {
  code: number | null;
  stdout: string;
  stderr: string;
  timedOut: boolean;
  spawnError: Error | null;
}

function runProcess(
  command: string,
  args: string[],
  options: { cwd: string; env: Env; timeoutMs: number },
): Promise<Exit> {
  return new Promise((resolve) => {
    let stdout = "";
    let stderr = "";
    let timedOut = false;
    let spawnError: Error | null = null;
    const child = spawn(command, args, {
      cwd: options.cwd,
      env: { ...options.env },
      stdio: ["ignore", "pipe", "pipe"],
    });
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill("SIGKILL");
    }, options.timeoutMs);
    child.stdout.on("data", (chunk: Buffer) => (stdout += chunk.toString("utf8")));
    child.stderr.on("data", (chunk: Buffer) => (stderr += chunk.toString("utf8")));
    child.on("error", (error) => {
      spawnError = error;
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve({ code, stdout, stderr, timedOut, spawnError });
    });
  });
}

/** The last characters of a text, for an error message. */
const tail = (text: string) => text.trim().slice(-500);

export function agyRunner(options: AgyOptions): AgentRunner {
  return {
    agent: "agy",
    async run<T>(call: AgentCall<T>): Promise<AgentResult<T>> {
      const dir = mkdtempSync(join(tmpdir(), "lubu-agent-"));
      try {
        const schemaPath = join(dir, "schema.json");
        writeFileSync(schemaPath, JSON.stringify(z.toJSONSchema(call.schema)));
        const args = [
          ...(options.prefixArgs ?? []),
          "-p",
          call.prompt,
          "--model",
          call.model,
          ...(LEVELED.test(call.model) ? [] : ["--effort", call.effort]),
          "--output-format",
          "json",
          "--json-schema",
          schemaPath,
          "--print-timeout",
          `${Math.ceil(call.timeoutMs / 1000)}s`,
          "--sandbox",
          "--disable-slash-commands",
        ];
        const exit = await runProcess(options.command, args, {
          cwd: dir,
          env: options.env ?? {},
          timeoutMs: call.timeoutMs,
        });
        return interpret(exit, call);
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    },
  };
}

const ClaudeEnvelope = z.object({
  type: z.string().optional(),
  subtype: z.string().optional(),
  is_error: z.boolean().optional(),
  result: z.string().optional(),
  structured_output: z.unknown().optional(),
  usage: z.object({ input_tokens: z.number(), output_tokens: z.number() }).loose().optional(),
});

export function claudeRunner(options: AgyOptions): AgentRunner {
  return {
    agent: "claude",
    async run<T>(call: AgentCall<T>): Promise<AgentResult<T>> {
      const dir = mkdtempSync(join(tmpdir(), "lubu-claude-"));
      try {
        const args = [
          ...(options.prefixArgs ?? []),
          "-p",
          call.prompt,
          "--model",
          call.model,
          "--effort",
          call.effort,
          "--output-format",
          "json",
          "--json-schema",
          JSON.stringify(z.toJSONSchema(call.schema)),
          "--tools",
          "",
          "--no-session-persistence",
        ];
        const exit = await runProcess(options.command, args, {
          cwd: dir,
          env: options.env ?? {},
          timeoutMs: call.timeoutMs,
        });
        return interpretClaude(exit, call);
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    },
  };
}

function interpretClaude<T>(exit: Exit, call: AgentCall<T>): AgentResult<T> {
  const raw = exit.stdout;
  if (exit.spawnError !== null) return { status: "failed", raw, error: exit.spawnError.message };
  if (exit.timedOut) {
    return { status: "failed", raw, error: `time limit of ${call.timeoutMs} ms reached` };
  }
  if (exit.code !== 0) {
    const text = `${exit.stderr}\n${exit.stdout}`;
    if (QUOTA.test(text)) return { status: "quota", raw, error: tail(text) };
    return { status: "failed", raw, error: `exit code ${exit.code}: ${tail(exit.stderr)}` };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { status: "invalid-output", raw, error: "the agent did not answer JSON" };
  }
  const envelope = ClaudeEnvelope.safeParse(parsed);
  if (!envelope.success) {
    return { status: "invalid-output", raw, error: "unexpected claude envelope" };
  }
  const {
    is_error: isError,
    result: textResult,
    structured_output: structured,
    usage,
  } = envelope.data;
  if (isError === true) {
    const text = `${textResult ?? ""}\n${exit.stderr}`;
    if (QUOTA.test(text)) return { status: "quota", raw, error: tail(text) };
    return { status: "failed", raw, error: `claude error: ${tail(textResult ?? "")}` };
  }
  let answer: unknown = structured;
  if (answer === undefined) {
    try {
      answer = JSON.parse(textResult ?? "");
    } catch {
      return { status: "invalid-output", raw, error: "the answer is not JSON" };
    }
  }
  const answerText = JSON.stringify(answer);
  const result = call.schema.safeParse(answer);
  if (!result.success) {
    return { status: "invalid-output", raw: answerText, error: result.error.message };
  }
  return {
    status: "ok",
    output: result.data,
    raw: answerText,
    usage:
      usage === undefined
        ? null
        : { inputTokens: usage.input_tokens, outputTokens: usage.output_tokens },
  };
}

function interpret<T>(exit: Exit, call: AgentCall<T>): AgentResult<T> {
  const raw = exit.stdout;
  if (exit.spawnError !== null) return { status: "failed", raw, error: exit.spawnError.message };
  if (exit.timedOut) {
    return { status: "failed", raw, error: `time limit of ${call.timeoutMs} ms reached` };
  }
  if (exit.code !== 0) {
    const text = `${exit.stderr}\n${exit.stdout}`;
    if (QUOTA.test(text)) return { status: "quota", raw, error: tail(text) };
    return { status: "failed", raw, error: `exit code ${exit.code}: ${tail(exit.stderr)}` };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { status: "invalid-output", raw, error: "the agent did not answer JSON" };
  }
  const envelope = Envelope.safeParse(parsed);
  if (!envelope.success) {
    return { status: "invalid-output", raw, error: "unexpected agent envelope" };
  }
  const { status, response, structured_output: structured, usage } = envelope.data;
  if (status !== "SUCCESS") {
    const text = `${response ?? ""}\n${exit.stderr}`;
    if (QUOTA.test(text)) return { status: "quota", raw, error: tail(text) };
    return { status: "failed", raw, error: `agent status ${status}: ${tail(response ?? "")}` };
  }
  let answer: unknown = structured;
  if (answer === undefined) {
    try {
      answer = JSON.parse(response ?? "");
    } catch {
      return { status: "invalid-output", raw, error: "the answer is not JSON" };
    }
  }
  const answerText = JSON.stringify(answer);
  const result = call.schema.safeParse(answer);
  if (!result.success) {
    return { status: "invalid-output", raw: answerText, error: result.error.message };
  }
  return {
    status: "ok",
    output: result.data,
    raw: answerText,
    usage:
      usage === undefined
        ? null
        : { inputTokens: usage.input_tokens, outputTokens: usage.output_tokens },
  };
}
