import { describe, expect, it } from "vitest";
import { lubuIds, readFrontmatter } from "./frontmatter.ts";

describe("frontmatter", () => {
  it("frontmatter given no leading dashes is none", () => {
    // Act
    const result = readFrontmatter("# Fenwick\n---\nlubu: [ds-fenwick]\n---\n");

    // Assert
    expect(result).toEqual({ kind: "none" });
  });

  it("frontmatter given an unclosed block is none", () => {
    // Act
    const result = readFrontmatter("---\nlubu: [ds-fenwick]\n# Fenwick\n");

    // Assert
    expect(result).toEqual({ kind: "none" });
  });

  it("frontmatter given a block reads the mapping", () => {
    // Act
    const result = readFrontmatter("---\ntitle: Fenwick\nlubu: [a, b]\n---\n# Body\n---\n");

    // Assert
    expect(result).toEqual({ kind: "mapping", data: { title: "Fenwick", lubu: ["a", "b"] } });
  });

  it("frontmatter given a BOM and CRLF reads the mapping", () => {
    // Act
    const result = readFrontmatter("\uFEFF---\r\nlubu: dijkstra\r\n---  \r\nbody\r\n");

    // Assert
    expect(result).toEqual({ kind: "mapping", data: { lubu: "dijkstra" } });
  });

  it("frontmatter given an empty block is an empty mapping", () => {
    // Act
    const result = readFrontmatter("---\n---\nbody\n");

    // Assert
    expect(result).toEqual({ kind: "mapping", data: {} });
  });

  it("frontmatter given invalid YAML is invalid", () => {
    // Act
    const result = readFrontmatter("---\nlubu: [a, b\ntitle: x\n---\n");

    // Assert
    expect(result.kind).toBe("invalid");
    if (result.kind === "invalid") expect(result.message).toMatch(/^invalid YAML: \S/);
  });

  it("frontmatter given a list instead of a mapping is invalid", () => {
    // Act
    const list = readFrontmatter("---\n- a\n- b\n---\n");
    const scalar = readFrontmatter("---\njust text\n---\n");

    // Assert
    expect(list).toEqual({ kind: "invalid", message: "frontmatter is not a mapping" });
    expect(scalar).toEqual({ kind: "invalid", message: "frontmatter is not a mapping" });
  });

  it("lubu ids given a string returns one id", () => {
    // Act
    const result = lubuIds("---\nlubu: dijkstra\n---\n");

    // Assert
    expect(result).toEqual({ kind: "ids", ids: ["dijkstra"] });
  });

  it("lubu ids given a list returns the ids without repeats", () => {
    // Act
    const result = lubuIds("---\nlubu:\n  - graphs\n  - dijkstra\n  - graphs\n---\n");
    const empty = lubuIds("---\nlubu: []\n---\n");

    // Assert
    expect(result).toEqual({ kind: "ids", ids: ["graphs", "dijkstra"] });
    expect(empty).toEqual({ kind: "ids", ids: [] });
  });

  it("lubu ids given no lubu key is none", () => {
    // Act
    const noKey = lubuIds("---\ntitle: x\n---\n");
    const noFrontmatter = lubuIds("# just a note\n");

    // Assert
    expect(noKey).toEqual({ kind: "none" });
    expect(noFrontmatter).toEqual({ kind: "none" });
  });

  it("lubu ids given a fenced block in the body is none", () => {
    // Arrange
    const readme = [
      "# Vault",
      "",
      "Uma nota ligada ao lubu começa assim:",
      "",
      "```yaml",
      "---",
      "lubu: [ds-fenwick]",
      "---",
      "```",
      "",
    ].join("\n");

    // Act
    const result = lubuIds(readme);

    // Assert
    expect(result).toEqual({ kind: "none" });
  });

  it("lubu ids given a number or a mixed list is invalid", () => {
    // Act
    const number = lubuIds("---\nlubu: 3\n---\n");
    const mixed = lubuIds("---\nlubu: [graphs, 2]\n---\n");
    const nothing = lubuIds("---\nlubu:\n---\n");
    const broken = lubuIds("---\n- a\n---\n");

    // Assert
    const message = "lubu: expected an id or a list of ids";
    expect(number).toEqual({ kind: "invalid", message });
    expect(mixed).toEqual({ kind: "invalid", message });
    expect(nothing).toEqual({ kind: "invalid", message });
    expect(broken).toEqual({ kind: "invalid", message: "frontmatter is not a mapping" });
  });
});
