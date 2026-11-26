import { describe, expect, it } from "vitest";
import { offending, sourceFiles } from "./source-files.ts";

// Tests never touch the network: API answers and HTML are recorded fixtures
// under tests/fixtures/ (AGENTS.md, "Testes").
const NETWORK = /\bfetch\(|from "node:(?:http|https|net)"|from "undici"|https?:\/\/(?!example\.)/;

describe("no network in tests", () => {
  it("no test file calls fetch, opens sockets or names a real URL", () => {
    // Arrange
    const files = [
      ...sourceFiles("src", (p) => p.endsWith(".test.ts")),
      ...sourceFiles("tests", (p) => p.endsWith(".test.ts")),
    ].filter((p) => p !== "tests/network.test.ts");

    // Act
    const hits = files.flatMap((p) => offending(p, NETWORK));

    // Assert
    expect(files.length).toBeGreaterThan(0);
    expect(hits).toEqual([]);
  });
});
