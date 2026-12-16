import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { outputDiff, readSamples } from "./samples.ts";

const dirs: string[] = [];

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function repoWith(files: Record<string, string>): string {
  const repo = mkdtempSync(join(tmpdir(), "lubu-samples-"));
  dirs.push(repo);
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(repo, path)), { recursive: true });
    writeFileSync(join(repo, path), text);
  }
  return repo;
}

describe("sample reader", () => {
  it("sample reader finds the samples of L8, letter and question layouts", () => {
    // Arrange
    const repo = repoWith({
      "contest/cf/2293/samples/b/1.in": "cf",
      "contest/cf/2293/samples/b/1.out": "x",
      "contest/codechef/START1/samples/INCMEX/1.in": "codechef",
      "contest/codechef/START1/samples/INCMEX/1.out": "x",
      "contest/189/samples/a/1.in": "letter",
      "contest/189/samples/a/1.out": "x",
      "questions/foo/samples/main/1.in": "question",
      "questions/foo/samples/main/1.out": "x",
    });
    const inputs = (ref: string) => readSamples(repo, ref).map((s) => s.input);

    // Assert
    expect(inputs("contest/cf/2293/b.cpp")).toEqual(["cf"]);
    expect(inputs("contest/cf/2293/B.cpp")).toEqual(["cf"]);
    expect(inputs("contest/codechef/START1/INCMEX.cpp")).toEqual(["codechef"]);
    expect(inputs("contest/189/a.cpp")).toEqual(["letter"]);
    expect(inputs("questions/foo/main.cpp")).toEqual(["question"]);
  });

  it("sample reader ignores an input without output and orders by number", () => {
    // Arrange
    const repo = repoWith({
      "contest/cf/1/samples/a/10.in": "ten",
      "contest/cf/1/samples/a/10.out": "10",
      "contest/cf/1/samples/a/2.in": "two",
      "contest/cf/1/samples/a/2.out": "2",
      "contest/cf/1/samples/a/3.in": "no output",
      "contest/cf/1/samples/a/notes.txt": "",
    });

    // Act
    const samples = readSamples(repo, "contest/cf/1/a.cpp");

    // Assert
    expect(samples).toEqual([
      { name: "2", input: "two", expected: "2" },
      { name: "10", input: "ten", expected: "10" },
    ]);
  });

  it("sample reader given no unit or no folder returns nothing", () => {
    // Arrange
    const repo = repoWith({
      "contest/cf/1/samples/a/1.in": "1",
      "contest/cf/1/samples/a/1.out": "1",
    });

    // Assert
    expect(readSamples(repo, null)).toEqual([]);
    expect(readSamples(repo, "stray/file.cpp")).toEqual([]);
    expect(readSamples(repo, "contest/cf/1/b.cpp")).toEqual([]);
    expect(readSamples(repo, "contest/cf/2/a.cpp")).toEqual([]);
  });
});

describe("output comparison", () => {
  it("output comparison shows the first differing lines and counts the rest", () => {
    // Act
    const diff = outputDiff("1\n2\n3\n4\n5\n", "1\n0\n0\n0\n0\n");
    const short = outputDiff("1\n2\n", "1\n");
    const long = outputDiff("a".repeat(500), "b");

    // Assert
    expect(diff).toBe(
      [
        'line 2: expected "2", got "0"',
        'line 3: expected "3", got "0"',
        'line 4: expected "4", got "0"',
        "and 1 more line(s)",
      ].join("\n"),
    );
    expect(short).toBe('line 2: expected "2", got the end of the output');
    expect(outputDiff("1\n", "1\n2\n")).toBe('line 2: expected the end of the output, got "2"');
    expect(long?.length).toBeLessThan(200);
  });
});
