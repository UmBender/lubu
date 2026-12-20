import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { buildTaxonomy, type Taxonomy } from "../taxonomy/taxonomy.ts";
import {
  formatNoteRefs,
  formatNotesWarning,
  indexNotes,
  listVaultNotes,
  readVault,
} from "./vault.ts";

function taxonomy(): Taxonomy {
  const result = buildTaxonomy({
    version: 1,
    subjects: [
      {
        id: "graphs",
        name: "Grafos",
        description: "X.",
        children: [
          {
            id: "shortest-paths",
            name: "Caminhos mínimos",
            description: "X.",
            children: [
              { id: "dijkstra", name: "Dijkstra", description: "X." },
              {
                id: "old-dijkstra",
                name: "Dijkstra velho",
                description: "X.",
                deprecated: true,
                replaced_by: "dijkstra",
              },
            ],
          },
        ],
      },
    ],
    ideas: [{ id: "idea-reverse", name: "Ao contrário", description: "X." }],
    pitfalls: [{ id: "pit-overflow", name: "Overflow", description: "X." }],
    mappings: { codeforces: {}, cses: {}, atcoder: {} },
  });
  if (!result.ok) throw new Error(result.errors.join("\n"));
  return result.taxonomy;
}

const TAXONOMY = taxonomy();
const note = (ids: string): string => `---\nlubu: ${ids}\n---\n# Nota\n`;

const dirs: string[] = [];

function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "lubu-vault-"));
  dirs.push(dir);
  return dir;
}

function put(root: string, path: string, text: string): void {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), text);
}

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

const VAULT_FILES = ["Notas/Técnicas/Dijkstra.md", "Notas/Grafos.md", "README.md"];
const VAULT_DIRS = ["Notas/Técnicas", "Notas", ""];

/** Files first, then folders from the deepest, so the tree stays reachable. */
function chmodVault(root: string, dirMode: number, fileMode: number): void {
  if (dirMode & 0o200)
    for (const dir of [...VAULT_DIRS].reverse()) chmodSync(join(root, dir), dirMode);
  for (const path of VAULT_FILES) chmodSync(join(root, path), fileMode);
  if (!(dirMode & 0o200)) for (const dir of VAULT_DIRS) chmodSync(join(root, dir), dirMode);
}

function snapshot(root: string): (readonly [string, number])[] {
  return VAULT_FILES.map((path) => {
    const file = join(root, path);
    return [readFileSync(file, "utf8"), statSync(file).mtimeMs] as const;
  });
}

describe("notes vault index", () => {
  it("index notes maps each node to its notes sorted by path", () => {
    // Arrange
    const files = [
      { path: "b.md", text: note("[dijkstra, graphs]") },
      { path: "a.md", text: note("dijkstra") },
      { path: "c.md", text: "# no frontmatter\n" },
      { path: "d.md", text: note("[idea-reverse, idea-reverse]") },
    ];

    // Act
    const index = indexNotes(files, TAXONOMY);

    // Assert
    expect([...index.byNode.entries()]).toEqual([
      ["graphs", ["b.md"]],
      ["dijkstra", ["a.md", "b.md"]],
      ["idea-reverse", ["d.md"]],
    ]);
    expect(index.linked).toBe(3);
    expect(index.warnings).toEqual([]);
  });

  it("index notes given an unknown id warns with the note and the id", () => {
    // Arrange
    const files = [
      { path: "z.md", text: note("[nope, graphs, also-nope]") },
      { path: "y.md", text: note("missing") },
    ];

    // Act
    const index = indexNotes(files, TAXONOMY);

    // Assert
    expect([...index.byNode.entries()]).toEqual([["graphs", ["z.md"]]]);
    expect(index.linked).toBe(1);
    expect(index.warnings).toEqual([
      { path: "y.md", message: 'unknown taxonomy id "missing"' },
      { path: "z.md", message: 'unknown taxonomy id "also-nope"' },
      { path: "z.md", message: 'unknown taxonomy id "nope"' },
    ]);
    expect(formatNotesWarning(index.warnings[0]!)).toBe(
      'warning: notes: y.md: unknown taxonomy id "missing"',
    );
  });

  it("index notes given an obsolete id warns and links its replacement", () => {
    // Act
    const index = indexNotes([{ path: "old.md", text: note("old-dijkstra") }], TAXONOMY);

    // Assert
    expect([...index.byNode.entries()]).toEqual([["dijkstra", ["old.md"]]]);
    expect(index.warnings).toEqual([
      { path: "old.md", message: 'taxonomy id "old-dijkstra" is obsolete, linked to "dijkstra"' },
    ]);
  });

  it("index notes given an obsolete id without replacement only warns", () => {
    // Arrange: a valid taxonomy always names a replacement, so build one by hand.
    const bare: Taxonomy = {
      version: 1,
      nodes: new Map([
        [
          "idea-gone",
          {
            id: "idea-gone",
            dimension: "idea",
            level: null,
            parent: null,
            name: "Gone",
            description: "X.",
            deprecated: true,
            replacedBy: null,
          },
        ],
      ]),
      mappings: { codeforces: new Map(), cses: new Map(), atcoder: new Map() },
    };

    // Act
    const index = indexNotes([{ path: "g.md", text: note("idea-gone") }], bare);

    // Assert
    expect(index.byNode.size).toBe(0);
    expect(index.linked).toBe(0);
    expect(index.warnings).toEqual([
      { path: "g.md", message: 'taxonomy id "idea-gone" is obsolete' },
    ]);
  });

  it("index notes given invalid frontmatter warns and skips the note", () => {
    // Arrange
    const files = [
      { path: "list.md", text: "---\n- graphs\n---\n" },
      { path: "type.md", text: "---\nlubu: 3\n---\n" },
      { path: "ok.md", text: note("graphs") },
    ];

    // Act
    const index = indexNotes(files, TAXONOMY);

    // Assert
    expect([...index.byNode.entries()]).toEqual([["graphs", ["ok.md"]]]);
    expect(index.warnings).toEqual([
      { path: "list.md", message: "frontmatter is not a mapping" },
      { path: "type.md", message: "lubu: expected an id or a list of ids" },
    ]);
  });

  it("format note refs names one note or several", () => {
    // Act & Assert
    expect(formatNoteRefs(["Notas/A.md"])).toBe("nota: Notas/A.md");
    expect(formatNoteRefs(["Notas/A.md", "Notas/B.md"])).toBe("notas: Notas/A.md · Notas/B.md");
  });
});

describe("notes vault files", () => {
  it("list vault notes skips dot folders and the top analysis and proposal folders", () => {
    // Arrange
    const root = tempDir();
    put(root, "README.md", "# Vault\n");
    put(root, "Notas/Técnicas/Fenwick.md", note("graphs"));
    put(root, "Notas/Análises/kept.md", "");
    put(root, "Notas/.trash/old.md", "");
    put(root, "Notas/imagem.png", "");
    put(root, ".obsidian/workspace.md", "");
    put(root, "Análises/cf/1A.md", note("graphs"));
    put(root, "Propostas/2026-12-19.md", note("graphs"));

    // Act
    const paths = listVaultNotes(root);

    // Assert
    expect(paths).toEqual(["Notas/Análises/kept.md", "Notas/Técnicas/Fenwick.md", "README.md"]);
  });

  it("list vault notes skips symbolic links", () => {
    // Arrange
    const root = tempDir();
    const outside = tempDir();
    put(outside, "Secret.md", note("graphs"));
    put(root, "Real.md", note("graphs"));
    symlinkSync(join(outside, "Secret.md"), join(root, "Link.md"));
    symlinkSync(outside, join(root, "Linked"));

    // Act
    const paths = listVaultNotes(root);

    // Assert
    expect(paths).toEqual(["Real.md"]);
  });

  it("list vault notes normalizes names to NFC", () => {
    // Arrange: decomposed accents, as some file systems store them.
    const root = tempDir();
    put(root, "Notas/Te\u0301cnicas/Dijkstra.md", note("dijkstra"));
    put(root, "Ana\u0301lises/cf/1A.md", note("graphs"));

    // Act
    const paths = listVaultNotes(root);
    const index = readVault(root, TAXONOMY);

    // Assert
    expect(paths).toEqual(["Notas/T\u00e9cnicas/Dijkstra.md"]);
    expect([...index.byNode.entries()]).toEqual([
      ["dijkstra", ["Notas/T\u00e9cnicas/Dijkstra.md"]],
    ]);
  });

  it("read vault given a missing folder throws naming it", () => {
    // Arrange
    const missing = join(tempDir(), "vault");

    // Act & Assert
    expect(() => readVault(missing, TAXONOMY)).toThrow(`notes folder not found: ${missing}`);
  });

  it("read vault given a file instead of a folder throws naming it", () => {
    // Arrange
    const file = join(tempDir(), "vault.md");
    writeFileSync(file, "");

    // Act & Assert
    expect(() => readVault(file, TAXONOMY)).toThrow(`notes folder is not a folder: ${file}`);
  });

  it("read vault given a read-only vault reads it twice and leaves it unchanged", () => {
    // Arrange
    const root = tempDir();
    put(root, "Notas/Técnicas/Dijkstra.md", note("[dijkstra, nope]"));
    put(root, "Notas/Grafos.md", note("graphs"));
    put(root, "README.md", "# Vault\n\n```yaml\n---\nlubu: [graphs]\n---\n```\n");
    const before = snapshot(root);
    chmodVault(root, 0o555, 0o444);

    // Act
    const [first, second] = (() => {
      try {
        return [readVault(root, TAXONOMY), readVault(root, TAXONOMY)] as const;
      } finally {
        chmodVault(root, 0o755, 0o644);
      }
    })();

    // Assert
    expect(second).toEqual(first);
    expect([...first.byNode.entries()]).toEqual([
      ["graphs", ["Notas/Grafos.md"]],
      ["dijkstra", ["Notas/Técnicas/Dijkstra.md"]],
    ]);
    expect(first.linked).toBe(2);
    expect(first.warnings).toEqual([
      { path: "Notas/Técnicas/Dijkstra.md", message: 'unknown taxonomy id "nope"' },
    ]);
    expect(snapshot(root)).toEqual(before);
  });
});
