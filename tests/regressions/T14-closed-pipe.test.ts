// When the reader of stdout closed the pipe early (`lubu ... | head`), the CLI
// died with an unhandled `write EPIPE` and exit code 1; it should end quietly,
// while any other stdout write error must still fail.
import { spawn } from "node:child_process";
import { closeSync, mkdtempSync, openSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { ROOT } from "../source-files.ts";

const BIN = join(ROOT, "bin", "lubu.js");
const dirs: string[] = [];

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

/**
 * Runs the real `lubu` in a temporary home. With "closed-pipe" the read end of
 * stdout is closed before the command can write; a number is used as stdout.
 */
function lubu(
  args: string[],
  stdout: "closed-pipe" | number,
): Promise<{ code: number | null; stderr: string }> {
  const home = mkdtempSync(join(tmpdir(), "lubu-pipe-"));
  dirs.push(home);
  const child = spawn(process.execPath, [BIN, ...args], {
    cwd: home,
    env: { ...process.env, HOME: home, LUBU_HOME: join(home, "data") },
    stdio: ["ignore", stdout === "closed-pipe" ? "pipe" : stdout, "pipe"],
  });
  child.stdout?.destroy();
  let stderr = "";
  child.stderr?.setEncoding("utf8").on("data", (chunk: string) => (stderr += chunk));
  return new Promise((resolve, reject) => {
    child.once("error", reject);
    child.once("close", (code) => resolve({ code, stderr }));
  });
}

describe("regression T14 closed-pipe", () => {
  it("lubu given a closed stdout pipe exits quietly", async () => {
    // Act
    const result = await lubu(["skills", "--dry-run"], "closed-pipe");

    // Assert
    expect(result).toEqual({ code: 0, stderr: "" });
  });

  it("lubu given another stdout write error still fails", async () => {
    // Arrange: every write to /dev/full fails with ENOSPC.
    const full = openSync("/dev/full", "w");

    // Act
    const result = await lubu(["taxonomy"], full);
    closeSync(full);

    // Assert
    expect(result.code).not.toBe(0);
    expect(result.stderr).toContain("ENOSPC");
  });
});
