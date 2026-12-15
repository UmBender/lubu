import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { z } from "zod";
import { agyRunner, claudeRunner, type AgentCall } from "./runner.ts";

const FAKE = join(import.meta.dirname, "..", "..", "tests", "fixtures", "fake-agy.mjs");
const FAKE_CLAUDE = join(import.meta.dirname, "..", "..", "tests", "fixtures", "fake-claude.mjs");
const Answer = z.object({ answer: z.number().int() });
const dirs: string[] = [];

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function runner(env: Record<string, string>) {
  return agyRunner({ command: process.execPath, prefixArgs: [FAKE], env: { ...env } });
}

const CALL: AgentCall<z.infer<typeof Answer>> = {
  model: "fake-model",
  effort: "low",
  prompt: "What is 2+3?",
  schema: Answer,
  timeoutMs: 20_000,
};

describe("agy runner", () => {
  it("agy runner passes model, effort, schema and json output flags", async () => {
    // Arrange
    const dir = mkdtempSync(join(tmpdir(), "lubu-agy-"));
    dirs.push(dir);
    const argsFile = join(dir, "args.json");

    // Act
    const result = await runner({ FAKE_AGY_MODE: "ok", FAKE_AGY_ARGS: argsFile }).run(CALL);

    // Assert
    expect(result.status).toBe("ok");
    const seen = JSON.parse(readFileSync(argsFile, "utf8")) as {
      args: string[];
      cwd: string;
      schema: { type: string; properties: Record<string, unknown> };
    };
    const schemaAt = seen.args.indexOf("--json-schema");
    expect(seen.args.slice(0, 2)).toEqual(["-p", "What is 2+3?"]);
    expect(seen.args).toEqual(
      expect.arrayContaining([
        "--model",
        "fake-model",
        "--effort",
        "low",
        "--output-format",
        "json",
        "--print-timeout",
        "20s",
        "--sandbox",
        "--disable-slash-commands",
      ]),
    );
    expect(schemaAt).toBeGreaterThan(0);
    expect(seen.schema.type).toBe("object");
    expect(Object.keys(seen.schema.properties)).toEqual(["answer"]);
    // The agent runs in an empty folder of its own, never in the repository.
    expect(seen.cwd.startsWith(tmpdir())).toBe(true);
  });

  it("agy runner given a valid structured output returns it with the usage", async () => {
    // Act
    const result = await runner({ FAKE_AGY_MODE: "ok" }).run(CALL);

    // Assert
    expect(result).toMatchObject({
      status: "ok",
      output: { answer: 5 },
      usage: { inputTokens: 100, outputTokens: 10 },
    });
  });

  it("agy runner given only a json response parses it", async () => {
    // Act
    const result = await runner({ FAKE_AGY_MODE: "response-only" }).run(CALL);

    // Assert
    expect(result).toMatchObject({ status: "ok", output: { answer: 5 } });
  });

  it("agy runner given output outside the schema reports invalid output with the raw text", async () => {
    // Act
    const result = await runner({ FAKE_AGY_MODE: "ok", FAKE_AGY_OUTPUT: '{"answer":"five"}' }).run(
      CALL,
    );

    // Assert
    expect(result.status).toBe("invalid-output");
    expect(result.raw).toContain("five");
  });

  it("agy runner given an output that is not json reports invalid output", async () => {
    // Act
    const result = await runner({ FAKE_AGY_MODE: "garbage" }).run(CALL);

    // Assert
    expect(result).toMatchObject({ status: "invalid-output", raw: "not json at all" });
  });

  it("agy runner given a non-zero exit or an error status fails", async () => {
    // Act
    const exit = await runner({ FAKE_AGY_MODE: "exit" }).run(CALL);
    const status = await runner({ FAKE_AGY_MODE: "error-status" }).run(CALL);

    // Assert
    expect(exit.status).toBe("failed");
    expect(exit.status === "failed" ? exit.error : "").toMatch(/exit code 3.*something broke/s);
    expect(status.status).toBe("failed");
  });

  it("agy runner given a usage limit message reports quota", async () => {
    // Act
    const result = await runner({ FAKE_AGY_MODE: "quota" }).run(CALL);

    // Assert
    expect(result.status).toBe("quota");
  });

  it("agy runner past its time limit kills the agent and fails", async () => {
    // Act
    const result = await runner({ FAKE_AGY_MODE: "sleep" }).run({ ...CALL, timeoutMs: 300 });

    // Assert
    expect(result.status).toBe("failed");
    expect(result.status === "failed" ? result.error : "").toMatch(/time limit/);
  });

  it("agy runner given a missing executable fails", async () => {
    // Act
    const result = await agyRunner({ command: "/nonexistent/agy" }).run(CALL);

    // Assert
    expect(result.status).toBe("failed");
  });
});

describe("claude runner", () => {
  function claude(env: Record<string, string>) {
    return claudeRunner({ command: process.execPath, prefixArgs: [FAKE_CLAUDE], env: { ...env } });
  }

  it("claude runner passes model, effort and json schema and validates structured output", async () => {
    // Arrange
    const dir = mkdtempSync(join(tmpdir(), "lubu-claude-"));
    dirs.push(dir);
    const argsFile = join(dir, "args.json");

    // Act
    const result = await claude({ FAKE_CLAUDE_MODE: "ok", FAKE_CLAUDE_ARGS: argsFile }).run({
      ...CALL,
      model: "opus",
      effort: "high",
    });
    const resultOnly = await claude({ FAKE_CLAUDE_MODE: "result-only" }).run(CALL);

    // Assert
    expect(result).toMatchObject({
      status: "ok",
      output: { answer: 5 },
      usage: { inputTokens: 120, outputTokens: 15 },
    });
    expect(resultOnly).toMatchObject({ status: "ok", output: { answer: 5 }, usage: null });
    const seen = JSON.parse(readFileSync(argsFile, "utf8")) as {
      args: string[];
      cwd: string;
      schema: { type: string; properties: Record<string, unknown> };
    };
    expect(seen.args.slice(0, 2)).toEqual(["-p", "What is 2+3?"]);
    expect(seen.args).toEqual(
      expect.arrayContaining([
        "--model",
        "opus",
        "--effort",
        "high",
        "--output-format",
        "json",
        "--tools",
        "",
        "--no-session-persistence",
      ]),
    );
    expect(seen.schema.type).toBe("object");
    expect(Object.keys(seen.schema.properties)).toEqual(["answer"]);
    expect(seen.cwd.startsWith(tmpdir())).toBe(true);
  });

  it("claude runner reports quota, error envelopes and invalid schema outputs", async () => {
    // Act
    const quota = await claude({ FAKE_CLAUDE_MODE: "quota" }).run(CALL);
    const errEnv = await claude({ FAKE_CLAUDE_MODE: "error-envelope" }).run(CALL);
    const badSchema = await claude({
      FAKE_CLAUDE_MODE: "ok",
      FAKE_CLAUDE_OUTPUT: '{"answer":"nope"}',
    }).run(CALL);
    const garbage = await claude({ FAKE_CLAUDE_MODE: "garbage" }).run(CALL);
    const exit = await claude({ FAKE_CLAUDE_MODE: "exit" }).run(CALL);

    // Assert
    expect(quota.status).toBe("quota");
    expect(errEnv.status).toBe("failed");
    expect(badSchema.status).toBe("invalid-output");
    expect(garbage.status).toBe("invalid-output");
    expect(exit.status).toBe("failed");
  });
});
