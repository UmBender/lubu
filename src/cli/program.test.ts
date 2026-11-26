import { CommanderError } from "commander";
import { describe, expect, it } from "vitest";
import { buildProgram, packageVersion } from "./program.ts";
import { read } from "../../tests/source-files.ts";

function run(args: string[]): { out: string; err: string; code: number } {
  const io = { out: "", err: "" };
  const program = buildProgram({ out: (t) => (io.out += t), err: (t) => (io.err += t) });
  try {
    program.parse(args, { from: "user" });
    return { ...io, code: 0 };
  } catch (error) {
    if (!(error instanceof CommanderError)) throw error;
    return { ...io, code: error.exitCode };
  }
}

describe("lubu program", () => {
  it("package version matches package.json", () => {
    // Arrange
    const pkg = JSON.parse(read("package.json")) as { version: string };

    // Act and Assert
    expect(packageVersion()).toBe(pkg.version);
  });

  it("version flag prints the package version and exits zero", () => {
    // Act
    const long = run(["--version"]);
    const short = run(["-v"]);

    // Assert
    expect(long).toEqual({ out: `${packageVersion()}\n`, err: "", code: 0 });
    expect(short.out).toBe(long.out);
  });

  it("unknown option reports an error and exits non-zero", () => {
    // Act
    const result = run(["--nope"]);

    // Assert
    expect(result.code).not.toBe(0);
    expect(result.err).toContain("unknown option");
  });
});
