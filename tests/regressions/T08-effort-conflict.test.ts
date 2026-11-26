// The runner passed --effort together with a model id that already names
// its effort level (gemini-3.8-flash-medium), and agy refused the call as a
// conflict; it should leave --effort out for such ids.
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { z } from "zod";
import { agyRunner } from "../../src/agents/runner.ts";

const FAKE = join(import.meta.dirname, "..", "fixtures", "fake-agy.mjs");
const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe("regression T08 effort-conflict", () => {
  it("agy runner given a model id with an effort level leaves out --effort", async () => {
    // Arrange
    const dir = mkdtempSync(join(tmpdir(), "lubu-agy-"));
    dirs.push(dir);
    const argsFile = join(dir, "args.json");
    const runner = agyRunner({
      command: process.execPath,
      prefixArgs: [FAKE],
      env: { FAKE_AGY_MODE: "ok", FAKE_AGY_ARGS: argsFile },
    });

    // Act
    await runner.run({
      model: "gemini-3.8-flash-medium",
      effort: "low",
      prompt: "What is 2+3?",
      schema: z.object({ answer: z.number() }),
      timeoutMs: 20_000,
    });

    // Assert
    const { args } = JSON.parse(readFileSync(argsFile, "utf8")) as { args: string[] };
    expect(args).not.toContain("--effort");
    expect(args).toEqual(expect.arrayContaining(["--model", "gemini-3.8-flash-medium"]));
  });
});
