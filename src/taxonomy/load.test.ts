import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { loadTaxonomy, parseTaxonomy, readIdLock } from "./load.ts";

const dirs: string[] = [];

function tempFile(name: string, text: string): string {
  const dir = mkdtempSync(join(tmpdir(), "lubu-taxonomy-"));
  dirs.push(dir);
  const path = join(dir, name);
  writeFileSync(path, text);
  return path;
}

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

const VALID = `
version: 1
subjects:
  - id: graphs
    name: Grafos
    description: Vértices e arestas.
ideas: []
pitfalls: []
mappings: { codeforces: { graphs: [graphs] }, cses: {}, atcoder: {} }
`;

describe("taxonomy loader", () => {
  it("parse given malformed yaml reports it", () => {
    // Act
    const result = parseTaxonomy("subjects: [unclosed");

    // Assert
    expect(result.ok).toBe(false);
    expect(result.ok ? [] : result.errors[0]).toMatch(/^invalid YAML: /);
  });

  it("parse given a wrong shape reports each issue with its path", () => {
    // Arrange: version 0, a missing description, an unknown field
    const text = VALID.replace("version: 1", "version: 0").replace(
      "    description: Vértices e arestas.\n",
      "    color: blue\n",
    );

    // Act
    const result = parseTaxonomy(text);

    // Assert
    const errors = result.ok ? [] : result.errors;
    expect(errors).toEqual(
      expect.arrayContaining([
        expect.stringMatching(/^version: /),
        expect.stringMatching(/^subjects\.0\.description: /),
        expect.stringMatching(/^subjects\.0: .*color/),
      ]),
    );
  });

  it("parse given a document that is not a mapping reports the root", () => {
    // Act
    const result = parseTaxonomy("just text");

    // Assert
    expect(result.ok ? [] : result.errors[0]).toMatch(/^\(root\): /);
  });

  it("load given an invalid file throws with every error", () => {
    // Arrange
    const path = tempFile("t.yaml", VALID.replace("[graphs] }", "[nope] }"));

    // Act and Assert
    expect(() => loadTaxonomy(path)).toThrow(/points to "nope", which does not exist/);
  });

  it("load given a valid file returns the taxonomy", () => {
    // Act
    const taxonomy = loadTaxonomy(tempFile("t.yaml", VALID));

    // Assert
    expect([...taxonomy.nodes.keys()]).toEqual(["graphs"]);
  });

  it("id lock ignores comments, blank lines and surrounding spaces", () => {
    // Arrange
    const path = tempFile("ids.txt", "# header\n\ngraphs\n  dp  \n# note\n");

    // Act and Assert
    expect(readIdLock(path)).toEqual(["graphs", "dp"]);
  });
});
