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

  it("taxonomy command prints the subject tree indented by level", () => {
    // Act
    const result = run(["taxonomy"]);
    const lines = result.out.split("\n");

    // Assert
    expect(result.code).toBe(0);
    expect(lines).toContain("graphs  Grafos");
    expect(lines).toContain("  shortest-paths  Caminhos mínimos");
    expect(lines).toContain("    dijkstra  Dijkstra");
    expect(lines).toContain("      bfs-01  0-1 BFS");
    expect(lines.some((l) => l.startsWith("idea-"))).toBe(false);
  });

  it("taxonomy command filtered by dimension prints only that dimension", () => {
    // Act
    const ideas = run(["taxonomy", "--dimension", "idea"]);
    const pitfalls = run(["taxonomy", "--dimension", "pitfall"]);
    const bad = run(["taxonomy", "--dimension", "nope"]);

    // Assert
    const nonEmpty = (text: string) => text.split("\n").filter((l) => l !== "");
    expect(nonEmpty(ideas.out).every((l) => l.startsWith("idea-"))).toBe(true);
    expect(nonEmpty(pitfalls.out).every((l) => l.startsWith("pit-"))).toBe(true);
    expect(nonEmpty(ideas.out).length).toBeGreaterThan(0);
    expect(bad.code).not.toBe(0);
    expect(bad.err).toContain("subject, idea, pitfall");
  });
});
