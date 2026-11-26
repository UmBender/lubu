import { describe, expect, it } from "vitest";
import { offending, sourceFiles } from "./source-files.ts";

// A focused or skipped test silently hides others; none may be committed.
const FOCUSED = /\b(?:it|test|describe)\s*\.\s*(?:only|skip|todo)\b|\b(?:fit|xit|xdescribe)\(/;

describe("focused or skipped tests", () => {
  it("no test file uses only, skip or todo", () => {
    // Arrange
    const files = [
      ...sourceFiles("src", (p) => p.endsWith(".test.ts")),
      ...sourceFiles("tests", (p) => p.endsWith(".test.ts")),
    ].filter((p) => p !== "tests/focused.test.ts");

    // Act
    const hits = files.flatMap((p) => offending(p, FOCUSED));

    // Assert
    expect(files.length).toBeGreaterThan(0);
    expect(hits).toEqual([]);
  });
});
