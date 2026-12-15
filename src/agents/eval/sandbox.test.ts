import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { fixedClock } from "../../core/clock.ts";
import { runSandboxed, sandboxArgs } from "./sandbox.ts";

const dirs: string[] = [];

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe("sandbox", () => {
  it("sandbox arguments isolate network, home and environment", () => {
    // Act
    const args = sandboxArgs("/tmp/lubu-verify-x", ["g++", "--version"]);

    // Assert
    expect(args).toEqual([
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
      ...["--bind", "/tmp/lubu-verify-x", "/work"],
      ...["--chdir", "/work"],
      "--clearenv",
      ...["--setenv", "PATH", "/usr/bin"],
      ...["--setenv", "ASAN_OPTIONS", "hard_rss_limit_mb=1024:detect_leaks=0"],
      "g++",
      "--version",
    ]);
    expect(args).not.toContain("--share-net");
    expect(args.filter((a) => /^\/(?:home|root|etc|var)?$|^\/(?:home|root)\//.test(a))).toEqual([]);
  });

  it("sandbox passes only PATH to the sandbox process", async () => {
    // Arrange
    const dir = mkdtempSync(join(tmpdir(), "lubu-sandbox-"));
    dirs.push(dir);
    const script = join(dir, "env.mjs");
    writeFileSync(script, "process.stdout.write(JSON.stringify(Object.keys(process.env)));\n");

    // Act
    const exit = await runSandboxed(
      { bwrap: process.execPath, prefixArgs: [script], path: "/usr/bin", clock: fixedClock(0) },
      { command: ["true"], workDir: dir, stdin: "", timeoutMs: 20_000, outputBytes: 1024 },
    );

    // Assert
    expect(exit).toMatchObject({ code: 0, timedOut: false, truncated: false });
    expect(JSON.parse(exit.stdout)).toEqual(["PATH"]);
  });

  it("sandbox given a program that ends without reading a large input still ends normally", async () => {
    // Arrange: more input than a pipe holds, so the write itself fails.
    const dir = mkdtempSync(join(tmpdir(), "lubu-sandbox-"));
    dirs.push(dir);
    const script = join(dir, "deaf.mjs");
    writeFileSync(script, 'process.stdout.write("done");\n');

    // Act
    const exit = await runSandboxed(
      { bwrap: process.execPath, prefixArgs: [script], clock: fixedClock(0) },
      {
        command: ["true"],
        workDir: dir,
        stdin: "x".repeat(8 * 1024 * 1024),
        timeoutMs: 20_000,
        outputBytes: 1024,
      },
    );

    // Assert
    expect(exit).toMatchObject({ code: 0, stdout: "done", timedOut: false });
  });
});
