import { describe, expect, it } from "vitest";
import { offending, sourceFiles } from "./source-files.ts";

// Time and randomness come only from src/core/, so every test can pin them
// (AGENTS.md, "Determinismo").
const IMPURE = /Math\.random|Date\.now|performance\.now|new Date\(\s*\)/;

describe("purity", () => {
  it("no randomness or time source outside src/core", () => {
    // Arrange
    const files = sourceFiles("src", (p) => p.endsWith(".ts")).filter(
      (p) => !p.startsWith("src/core/"),
    );

    // Act
    const hits = files.flatMap((p) => offending(p, IMPURE));

    // Assert
    expect(files.length).toBeGreaterThan(0);
    expect(hits).toEqual([]);
  });

  it("src/core provides the clock and the rng", () => {
    // Act
    const files = sourceFiles("src/core", () => true);

    // Assert
    expect(files).toContain("src/core/clock.ts");
    expect(files).toContain("src/core/rng.ts");
  });
});
