import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CommanderError } from "commander";
import { afterEach, describe, expect, it } from "vitest";
import { COMPANION_URLS } from "../../tests/fixtures/companion.ts";
import { hermeticGitEnv } from "../../tests/fixtures/comp-repo.ts";
import { fixtureGet } from "../../tests/fixtures/judges.ts";
import { fixedClock } from "../core/clock.ts";
import { buildProgram, type ProgramDeps } from "./program.ts";

const dirs: string[] = [];
function tempDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  dirs.push(dir);
  return dir;
}
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

async function runListen(
  args: string[],
  bodies?: readonly string[],
): Promise<{ code: number; out: string; err: string; ports: number[]; statuses: number[] }> {
  const io = { out: "", err: "" };
  const ports: number[] = [];
  const statuses: number[] = [];
  const deps: ProgramDeps = {
    clock: fixedClock(Date.UTC(2026, 11, 14, 19)),
    env: hermeticGitEnv(),
    cwd: tempDir("lubu-listen-cwd-"),
    judgeGet: fixtureGet(),
    sleep: () => Promise.resolve(),
    runner: { agent: "agy", run: () => Promise.reject(new Error("no agent")) },
    ...(bodies === undefined
      ? {}
      : {
          listenCompanion: (port, onBody) => {
            ports.push(port);
            for (const body of bodies) {
              const reply = onBody(body);
              statuses.push(reply.status);
              if (reply.stop) break;
            }
            return Promise.resolve();
          },
        }),
  };
  const program = buildProgram({ out: (t) => (io.out += t), err: (t) => (io.err += t) }, deps);
  program.exitOverride();
  let code = 0;
  try {
    await program.parseAsync(["node", "lubu", "listen", ...args]);
  } catch (error) {
    if (error instanceof CommanderError) code = error.exitCode;
    else throw error;
  }
  return { code, ...io, ports, statuses };
}

describe("lubu listen", () => {
  it("listen command writes received batch and stops after batch completes with once", async () => {
    // Arrange
    const repo = tempDir("lubu-listen-repo-");
    const batch = { id: "batch-1", size: 2 };
    const bodies = [
      JSON.stringify({
        name: "A. First",
        group: "Codeforces",
        url: COMPANION_URLS.cfContestA,
        tests: [{ input: "1\n", output: "2\n" }],
        batch,
      }),
      "{broken-json",
      JSON.stringify({
        name: "C1. Second",
        group: "Codeforces",
        url: COMPANION_URLS.cfContest,
        tests: [{ input: "3\n", output: "4\n" }],
        batch,
      }),
      JSON.stringify({
        name: "Should not be processed after once",
        group: "AtCoder",
        url: COMPANION_URLS.atcoderTask,
        tests: [{ input: "5\n", output: "6\n" }],
      }),
    ];

    // Act
    const res = await runListen(["--path", repo, "--port", "27121", "--once"], bodies);

    // Assert
    expect(res.code).toBe(0);
    expect(res.ports).toEqual([27121]);
    expect(res.statuses).toEqual([200, 400, 200]);
    expect(res.out).toContain("contest/cf/2292");
    expect(res.out).toContain("contest/cf/2293");
    expect(res.out).not.toContain("abc488");
    expect(readFileSync(join(repo, "contest/cf/2292/samples/a/1.in"), "utf8")).toBe("1\n");
    expect(readFileSync(join(repo, "contest/cf/2293/samples/c1/1.out"), "utf8")).toBe("4\n");
  });

  it("listen command given invalid port or missing listener fails cleanly", async () => {
    // Act
    const badPort = await runListen(["--port", "abc"], []);
    const outOfRange = await runListen(["--port", "0"], []);
    const noListener = await runListen([]);

    // Assert
    expect(badPort.code).not.toBe(0);
    expect(badPort.err).toContain("--port");
    expect(outOfRange.code).not.toBe(0);
    expect(outOfRange.err).toContain("--port");
    expect(noListener.code).not.toBe(0);
    expect(noListener.err).toContain("listener");
  });

  it("listen command uses default port, handles single-problem once and continuous mode", async () => {
    // Arrange
    const repo = tempDir("lubu-listen-single-");
    const one = JSON.stringify({
      name: "A. Solo",
      group: "Codeforces",
      url: COMPANION_URLS.cfProblemset,
      tests: [{ input: "1\n", output: "1\n" }],
    });

    // Act
    const single = await runListen(["--path", repo, "--once"], [one, one]);
    const continuous = await runListen(["--path", repo], [one, one]);

    // Assert
    expect(single.code).toBe(0);
    expect(single.ports).toEqual([10043]);
    expect(single.statuses).toEqual([200]);
    expect(continuous.code).toBe(0);
    expect(continuous.statuses).toEqual([200, 200]);
  });

  it("listen command with question saves a codeforces contest link as a question", async () => {
    // Arrange
    const repo = tempDir("lubu-listen-question-");
    const body = JSON.stringify({
      name: "C1. Two Movies",
      group: "Codeforces",
      url: COMPANION_URLS.cfContest,
      tests: [{ input: "1\n", output: "2\n" }],
    });

    // Act
    const res = await runListen(["--path", repo, "--question", "--once"], [body]);

    // Assert
    expect(res.code).toBe(0);
    expect(res.statuses).toEqual([200]);
    expect(res.out).toContain(
      "saved questions/two-movies/samples/main (1 sample(s)) + README.md + sketch.draw",
    );
    expect(readFileSync(join(repo, "questions/two-movies/samples/main/1.in"), "utf8")).toBe("1\n");
    expect(existsSync(join(repo, "questions/two-movies/README.md"))).toBe(true);
    expect(existsSync(join(repo, "contest/cf/2293"))).toBe(false);
  });
});
