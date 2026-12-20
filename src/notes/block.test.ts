import { createHash } from "node:crypto";
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  symlinkSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { EvalAnswer } from "../agents/eval/schema.ts";
import { configPath, loadUserConfig, resolveNotesBlockConfig } from "../store/config.ts";
import { migrateToLatest, openDatabase } from "../store/db.ts";
import { loadTaxonomy } from "../taxonomy/load.ts";
import {
  BLOCK_END_MARKER,
  BLOCK_START_MARKER,
  exportNoteBlocks,
  loadNoteBlockData,
  renderNoteBlock,
  spliceLubuBlock,
  writeOwnerNote,
  type NodeBlockData,
} from "./block.ts";

const taxonomy = loadTaxonomy();
const dirs: string[] = [];

function tempDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  dirs.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function makeEval(pitfalls: { node_id: string; evidence: string }[]): string {
  const answer: EvalAnswer = {
    summary: "Checked.",
    time_complexity: "O(N log N)",
    space_complexity: "O(N)",
    bottlenecks: [],
    pitfalls,
    writeup_review: null,
    socratic_questions: ["Why?"],
  };
  return JSON.stringify(answer);
}

describe("spliceLubuBlock", () => {
  it("spliceLubuBlock appends a blank line and block preserving LF, CRLF, BOM and final newline", () => {
    // Arrange
    const lfWithNewline = "---\nlubu: [dijkstra]\n---\n# Dijkstra\n";
    const lfNoNewline = "---\nlubu: [dijkstra]\n---\n# Dijkstra";
    const crlfBom = "\uFEFF---\r\nlubu: [dijkstra]\r\n---\r\n# Dijkstra\r\n";
    const crlfNoNewline = "---\r\nlubu: [dijkstra]\r\n---\r\n# Dijkstra";
    const emptyBom = "\uFEFF";

    // Act
    const r1 = spliceLubuBlock(lfWithNewline, ["line 1", "line 2"]);
    const r2 = spliceLubuBlock(lfNoNewline, ["line 1"]);
    const r3 = spliceLubuBlock(crlfBom, ["line 1", "line 2"]);
    const r4 = spliceLubuBlock(crlfNoNewline, ["line 1"]);
    const r5 = spliceLubuBlock(emptyBom, ["only"]);

    // Assert
    expect(r1).toEqual({
      ok: true,
      text: `${lfWithNewline}\n${BLOCK_START_MARKER}\nline 1\nline 2\n${BLOCK_END_MARKER}\n`,
    });
    expect(r2).toEqual({
      ok: true,
      text: `${lfNoNewline}\n\n${BLOCK_START_MARKER}\nline 1\n${BLOCK_END_MARKER}`,
    });
    expect(r3).toEqual({
      ok: true,
      text: `${crlfBom}\r\n${BLOCK_START_MARKER}\r\nline 1\r\nline 2\r\n${BLOCK_END_MARKER}\r\n`,
    });
    expect(r4).toEqual({
      ok: true,
      text: `${crlfNoNewline}\r\n\r\n${BLOCK_START_MARKER}\r\nline 1\r\n${BLOCK_END_MARKER}`,
    });
    expect(r5).toEqual({
      ok: true,
      text: `\uFEFF${BLOCK_START_MARKER}\nonly\n${BLOCK_END_MARKER}`,
    });
  });

  it("spliceLubuBlock replaces only the text between markers leaving outside bytes identical", () => {
    // Arrange
    const before = "\uFEFF---\r\ntitle: Técnica\r\nlubu: [dijkstra]\r\n---\r\n# Texto\r\n";
    const startLine = `  ${BLOCK_START_MARKER}  \r\n`;
    const middle = "hand edit by owner\r\nwith extra lines\r\n";
    const after = `  ${BLOCK_END_MARKER}\t\r\n\r\n## Minhas notas depois`;
    const original = before + startLine + middle + after;

    // Act
    const replaced = spliceLubuBlock(original, ["nova linha 1", "nova linha 2"]);
    const cleared = spliceLubuBlock(original, []);

    // Assert
    expect(replaced).toEqual({
      ok: true,
      text: `${before}${startLine}nova linha 1\r\nnova linha 2\r\n${after}`,
    });
    expect(cleared).toEqual({
      ok: true,
      text: `${before}${startLine}${after}`,
    });
    // Inline markers and markers with extra text on the same line are not whole-line markers.
    const inline = "# Note\nUse `<!-- lubu:start -->` in docs.\n";
    const withInline = spliceLubuBlock(inline, ["body"]);
    expect(withInline.ok).toBe(true);
    if (withInline.ok) {
      expect(withInline.text.startsWith(inline)).toBe(true);
    }
  });

  it("spliceLubuBlock refuses duplicate, unmatched, reversed, frontmatter and fenced-code markers", () => {
    // Arrange
    const cases: [string, string, RegExp][] = [
      [
        "duplicate start",
        `${BLOCK_START_MARKER}\na\n${BLOCK_START_MARKER}\n${BLOCK_END_MARKER}\n`,
        /duplicate/i,
      ],
      [
        "duplicate end",
        `${BLOCK_START_MARKER}\na\n${BLOCK_END_MARKER}\n${BLOCK_END_MARKER}\n`,
        /duplicate/i,
      ],
      ["unmatched start", `# Hi\n${BLOCK_START_MARKER}\na\n`, /unmatched/i],
      ["unmatched end", `# Hi\n${BLOCK_END_MARKER}\n`, /unmatched/i],
      ["reversed", `${BLOCK_END_MARKER}\n${BLOCK_START_MARKER}\n`, /before/i],
      [
        "inside backtick fence",
        `# Hi\n\`\`\`md\n${BLOCK_START_MARKER}\n${BLOCK_END_MARKER}\n\`\`\`\n`,
        /fenced code/i,
      ],
      [
        "inside tilde fence",
        `# Hi\n~~~\n${BLOCK_START_MARKER}\n~~~\n`,
        /fenced code/i,
      ],
      [
        "inside frontmatter",
        `---\nnote: |\n  ${BLOCK_START_MARKER}\n---\n# Hi\n`,
        /frontmatter/i,
      ],
      [
        "unclosed fence when appending",
        `---\nlubu: [dijkstra]\n---\n\`\`\`cpp\nint x = 1;\n`,
        /unclosed fenced code/i,
      ],
    ];

    // Act and Assert
    for (const [label, input, pattern] of cases) {
      const result = spliceLubuBlock(input, ["body"]);
      expect(result.ok, label).toBe(false);
      if (!result.ok) expect(result.reason, label).toMatch(pattern);
    }
  });
});

describe("renderNoteBlock", () => {
  it("renderNoteBlock renders estimate, solved problems with analysis links and pitfalls", () => {
    // Arrange
    const nodes: NodeBlockData[] = [
      {
        nodeId: "dijkstra",
        nodeName: "Dijkstra",
        estimate: {
          value: 1652.4,
          uncertainty: 84.6,
          evidenceCount: 12,
          computedAt: "2026-12-10T10:00:00.000Z",
        },
        problems: [
          {
            id: "cf:20C",
            site: "cf",
            code: "20C",
            name: "Dijkstra?\nExtra",
            solvedAt: "2026-12-08T12:00:00.000Z",
            analysisPath: "Análises/cf/20C.md",
          },
          {
            id: "cses:1671",
            site: "cses",
            code: "1671",
            name: null,
            solvedAt: "2026-12-01T00:00:00.000Z",
            analysisPath: null,
          },
        ],
        totalSolved: 5,
        pitfalls: [
          { nodeId: "pit-overflow", count: 2 },
          { nodeId: "pit-off-by-one", count: 1 },
        ],
      },
    ];
    const notesByNode = new Map<string, readonly string[]>([
      ["pit-overflow", ["Notas/Overflow.md"]],
    ]);

    // Act
    const lines = renderNoteBlock(nodes, notesByNode);

    // Assert
    expect(lines).toEqual([
      "> Gerado pelo lubu. Regerar com `lubu vault export --notes`.",
      "",
      "### Dijkstra (`dijkstra`)",
      "",
      "- **Estimativa:** 1652 ± 85 (12 problemas, em 2026-12-10)",
      "- **Problemas resolvidos (2 de 5):**",
      "  - `cf:20C` — Dijkstra? Extra (2026-12-08) · [[Análises/cf/20C|análise]]",
      "  - `cses:1671` (2026-12-01)",
      "- **Armadilhas:**",
      "  - [[Notas/Overflow|pit-overflow]] (2)",
      "  - pit-off-by-one (1)",
    ]);
  });

  it("renderNoteBlock renders sem estimativa and empty sections when absent", () => {
    // Arrange
    const nodes: NodeBlockData[] = [
      {
        nodeId: "bfs",
        nodeName: "BFS",
        estimate: null,
        problems: [],
        totalSolved: 0,
        pitfalls: [],
      },
      {
        nodeId: "dfs",
        nodeName: "DFS",
        estimate: {
          value: 1400,
          uncertainty: null,
          evidenceCount: 1,
          computedAt: "2026-12-11T00:00:00.000Z",
        },
        problems: [
          {
            id: "cf:1A",
            site: "cf",
            code: "1A",
            name: "One",
            solvedAt: "2026-12-05T00:00:00.000Z",
            analysisPath: null,
          },
        ],
        totalSolved: 1,
        pitfalls: [],
      },
    ];

    // Act
    const lines = renderNoteBlock(nodes);

    // Assert
    expect(lines).toEqual([
      "> Gerado pelo lubu. Regerar com `lubu vault export --notes`.",
      "",
      "### BFS (`bfs`)",
      "",
      "- **Estimativa:** sem estimativa",
      "- **Problemas resolvidos:** nenhum",
      "- **Armadilhas:** nenhuma",
      "",
      "### DFS (`dfs`)",
      "",
      "- **Estimativa:** 1400 (1 problema, em 2026-12-11)",
      "- **Problemas resolvidos (1):**",
      "  - `cf:1A` — One (2026-12-05)",
      "- **Armadilhas:** nenhuma",
    ]);
  });
});

describe("loadNoteBlockData", () => {
  it("loadNoteBlockData picks latest skill estimate, effective labels, newest N solved problems and attempt pitfalls", async () => {
    // Arrange
    const vault = tempDir("lubu-block-vault-");
    mkdirSync(join(vault, "Análises/cf"), { recursive: true });
    writeFileSync(join(vault, "Análises/cf/20C.md"), "# Analysis\n");
    const db = openDatabase(":memory:");
    await migrateToLatest(db);
    try {
      const now = "2026-12-10T00:00:00.000Z";
      await db
        .insertInto("skill_estimate")
        .values([
          {
            node_id: "dijkstra",
            model_version: 1,
            computed_at: "2026-12-01T00:00:00.000Z",
            value: 1500,
            uncertainty: 120,
            evidence_count: 5,
            taxonomy_version: taxonomy.version,
          },
          {
            node_id: "dijkstra",
            model_version: 1,
            computed_at: "2026-12-10T00:00:00.000Z",
            value: 1700,
            uncertainty: 70,
            evidence_count: 9,
            taxonomy_version: taxonomy.version,
          },
        ])
        .execute();

      await db
        .insertInto("problem")
        .values([
          {
            id: "cf:20C",
            site: "cf",
            code: "20C",
            name: "Dijkstra?",
            created_at: now,
            updated_at: now,
          },
          {
            id: "cses:1671",
            site: "cses",
            code: "1671",
            name: "Shortest Routes I",
            created_at: now,
            updated_at: now,
          },
          {
            id: "cf:100B",
            site: "cf",
            code: "100B",
            name: "Older Solved",
            created_at: now,
            updated_at: now,
          },
          {
            id: "cf:200C",
            site: "cf",
            code: "200C",
            name: "Unsolved",
            created_at: now,
            updated_at: now,
          },
        ])
        .execute();

      // Effective labels: cf:20C primary manual, cses:1671 secondary judge-tag, cf:100B primary judge-tag, cf:200C primary manual (unsolved).
      await db
        .insertInto("problem_label")
        .values([
          {
            problem_id: "cf:20C",
            node_id: "dijkstra",
            role: "primary",
            confidence: 1,
            source: "manual",
            taxonomy_version: taxonomy.version,
            created_at: now,
          },
          {
            problem_id: "cses:1671",
            node_id: "dijkstra",
            role: "secondary",
            confidence: 0.7,
            source: "judge-tag",
            taxonomy_version: taxonomy.version,
            created_at: now,
          },
          {
            problem_id: "cf:100B",
            node_id: "dijkstra",
            role: "primary",
            confidence: 1,
            source: "judge-tag",
            taxonomy_version: taxonomy.version,
            created_at: now,
          },
          {
            problem_id: "cf:200C",
            node_id: "dijkstra",
            role: "primary",
            confidence: 1,
            source: "manual",
            taxonomy_version: taxonomy.version,
            created_at: now,
          },
        ])
        .execute();

      const waAttempt = await db
        .insertInto("attempt")
        .values({
          problem_id: "cf:20C",
          origin: "submit",
          verdict: "WA",
          submitted_at: "2026-12-07T00:00:00.000Z",
          submitted_at_precision: "exact",
          created_at: "2026-12-07T00:00:00.000Z",
        })
        .returning("id")
        .executeTakeFirstOrThrow();

      await db
        .insertInto("attempt")
        .values([
          {
            problem_id: "cf:20C",
            origin: "commit",
            verdict: "AC",
            submitted_at: "2026-12-08T00:00:00.000Z",
            submitted_at_precision: "exact",
            created_at: "2026-12-08T00:00:00.000Z",
          },
          {
            problem_id: "cses:1671",
            origin: "commit",
            verdict: "AC",
            submitted_at: null,
            created_at: "2026-12-09T00:00:00.000Z",
          },
          {
            problem_id: "cf:100B",
            origin: "commit",
            verdict: "AC",
            submitted_at: "2026-12-02T00:00:00.000Z",
            submitted_at_precision: "exact",
            created_at: "2026-12-02T00:00:00.000Z",
          },
          {
            problem_id: "cf:200C",
            origin: "submit",
            verdict: "WA",
            submitted_at: "2026-12-10T00:00:00.000Z",
            submitted_at_precision: "exact",
            created_at: "2026-12-10T00:00:00.000Z",
          },
        ])
        .execute();

      const oldEvalJson = makeEval([{ node_id: "pit-precision", evidence: "old" }]);
      const newEvalJson = makeEval([
        { node_id: "pit-overflow", evidence: "int" },
        { node_id: "dijkstra", evidence: "not a pitfall" },
      ]);
      const run1 = await db
        .insertInto("agent_run")
        .values({
          agent: "agy",
          model: "m",
          prompt_id: "attempt-eval",
          prompt_version: 2,
          input_sha256: createHash("sha256").update("r1").digest("hex"),
          status: "ok",
          output_json: oldEvalJson,
          started_at: "2026-12-07T01:00:00.000Z",
          finished_at: "2026-12-07T01:00:00.000Z",
        })
        .returning("id")
        .executeTakeFirstOrThrow();
      const run2 = await db
        .insertInto("agent_run")
        .values({
          agent: "agy",
          model: "m",
          prompt_id: "attempt-eval",
          prompt_version: 2,
          input_sha256: createHash("sha256").update("r2").digest("hex"),
          status: "ok",
          output_json: newEvalJson,
          started_at: "2026-12-07T02:00:00.000Z",
          finished_at: "2026-12-07T02:00:00.000Z",
        })
        .returning("id")
        .executeTakeFirstOrThrow();

      // Older evaluation on same attempt must be superseded by newer one.
      await db
        .insertInto("evaluation")
        .values([
          {
            attempt_id: waAttempt.id,
            agent_run_id: run1.id,
            schema_id: "attempt-eval",
            schema_version: 1,
            result_json: oldEvalJson,
            created_at: "2026-12-07T01:00:00.000Z",
          },
          {
            attempt_id: waAttempt.id,
            agent_run_id: run2.id,
            schema_id: "attempt-eval",
            schema_version: 1,
            result_json: newEvalJson,
            created_at: "2026-12-07T02:00:00.000Z",
          },
        ])
        .execute();

      // Act
      const map = await loadNoteBlockData({
        db,
        vault,
        taxonomy,
        nodeIds: ["dijkstra", "bfs"],
        problemLimit: 2,
      });

      // Assert
      const dijkstra = map.get("dijkstra");
      expect(dijkstra).toEqual({
        nodeId: "dijkstra",
        nodeName: "Dijkstra",
        estimate: {
          value: 1700,
          uncertainty: 70,
          evidenceCount: 9,
          computedAt: "2026-12-10T00:00:00.000Z",
        },
        problems: [
          {
            id: "cses:1671",
            site: "cses",
            code: "1671",
            name: "Shortest Routes I",
            solvedAt: "2026-12-09T00:00:00.000Z",
            analysisPath: null,
          },
          {
            id: "cf:20C",
            site: "cf",
            code: "20C",
            name: "Dijkstra?",
            solvedAt: "2026-12-08T00:00:00.000Z",
            analysisPath: "Análises/cf/20C.md",
          },
        ],
        totalSolved: 3,
        pitfalls: [{ nodeId: "pit-overflow", count: 1 }],
      });
      expect(map.get("bfs")?.estimate).toBeNull();
      expect(map.get("bfs")?.problems).toEqual([]);
    } finally {
      await db.destroy();
    }
  });
});

describe("notes_block config", () => {
  it("notes_block config defaults to problems 10 and auto false and validates values", () => {
    // Arrange
    const empty = tempDir("lubu-cfg-empty-");
    const valid = tempDir("lubu-cfg-valid-");
    const badProblems = tempDir("lubu-cfg-bad-p-");
    const badAuto = tempDir("lubu-cfg-bad-a-");
    writeFileSync(configPath(valid), "notes_block:\n  problems: 5\n  auto: true\n");
    writeFileSync(configPath(badProblems), "notes_block:\n  problems: -1\n");
    writeFileSync(configPath(badAuto), "notes_block:\n  auto: yes\n");

    // Act & Assert
    expect(resolveNotesBlockConfig(loadUserConfig(empty))).toEqual({ problems: 10, auto: false });
    expect(resolveNotesBlockConfig(loadUserConfig(valid))).toEqual({ problems: 5, auto: true });
    expect(() => loadUserConfig(badProblems)).toThrow(/notes_block/);
    expect(() => loadUserConfig(badAuto)).toThrow(/notes_block/);
  });
});

describe("writeOwnerNote and exportNoteBlocks", () => {
  it("writeOwnerNote writes atomically, preserves unchanged mtime and refuses unsafe paths", () => {
    // Arrange
    const vault = tempDir("lubu-owner-note-vault-");
    const outside = tempDir("lubu-owner-note-outside-");
    mkdirSync(join(vault, "Notas"), { recursive: true });
    const note = join(vault, "Notas/Dijkstra.md");
    writeFileSync(note, "# Original\n");
    chmodSync(note, 0o600);
    const past = new Date(Date.UTC(2020, 0, 2));
    utimesSync(note, past, past);
    const beforeMtime = statSync(note).mtimeMs;

    // Act: unchanged
    const same = writeOwnerNote(vault, "Notas/Dijkstra.md", "# Original\n");
    expect(same).toBe("unchanged");
    expect(statSync(note).mtimeMs).toBe(beforeMtime);

    // Act: changed
    const updated = writeOwnerNote(vault, "Notas/Dijkstra.md", "# Updated\n");
    expect(updated).toBe("changed");
    expect(readFileSync(note, "utf8")).toBe("# Updated\n");
    expect(statSync(note).mode & 0o777).toBe(0o600);
    expect(readdirSync(join(vault, "Notas"))).toEqual(["Dijkstra.md"]);

    // Unsafe paths and symlinks
    mkdirSync(join(vault, "Análises/cf"), { recursive: true });
    writeFileSync(join(vault, "Análises/cf/1A.md"), "x\n");
    mkdirSync(join(vault, "Propostas"), { recursive: true });
    writeFileSync(join(vault, "Propostas/p.md"), "x\n");
    mkdirSync(join(vault, ".obsidian"), { recursive: true });
    writeFileSync(join(vault, ".obsidian/x.md"), "x\n");
    const outsideFile = join(outside, "escape.md");
    writeFileSync(outsideFile, "safe\n");
    symlinkSync(outsideFile, join(vault, "Notas/link.md"));

    for (const bad of [
      "",
      "/etc/passwd",
      "../escape.md",
      "Notas\\Dijkstra.md",
      "Notas/bad\0.md",
      "Notas/missing.md",
      "Notas/not-md.txt",
      "Análises/cf/1A.md",
      "Propostas/p.md",
      ".obsidian/x.md",
      "Notas/link.md",
    ]) {
      expect(() => writeOwnerNote(vault, bad, "boom\n"), bad).toThrow();
    }
    expect(readFileSync(outsideFile, "utf8")).toBe("safe\n");
  });

  it("exportNoteBlocks skips notes without lubu, dot folders, lubu folders and symlinks", async () => {
    // Arrange
    const vault = tempDir("lubu-export-blocks-");
    const outside = tempDir("lubu-export-outside-");
    mkdirSync(join(vault, "Notas/Técnicas"), { recursive: true });
    mkdirSync(join(vault, ".hidden"), { recursive: true });
    mkdirSync(join(vault, "Análises/cf"), { recursive: true });
    mkdirSync(join(vault, "Propostas"), { recursive: true });

    const linkedPath = join(vault, "Notas/Técnicas/Dijkstra.md");
    const rootNotePath = join(vault, "Raiz.md");
    const plainPath = join(vault, "Notas/Plain.md");
    const hiddenPath = join(vault, ".hidden/Hidden.md");
    const analysisFile = join(vault, "Análises/cf/1A.md");
    const proposalFile = join(vault, "Propostas/2026-12-20.md");
    const outsideFile = join(outside, "Outside.md");

    writeFileSync(linkedPath, "---\nlubu: [dijkstra]\n---\n# Dijkstra\n");
    writeFileSync(rootNotePath, "---\nlubu: bfs\n---\n# BFS\n");
    writeFileSync(plainPath, "---\ntags: [graph]\n---\n# Plain\n");
    writeFileSync(hiddenPath, "---\nlubu: [dijkstra]\n---\n# Hidden\n");
    writeFileSync(analysisFile, "---\nlubu: [dijkstra]\n---\n# Analysis\n");
    writeFileSync(proposalFile, "---\nlubu: [dijkstra]\n---\n# Proposal\n");
    writeFileSync(outsideFile, "---\nlubu: [dijkstra]\n---\n# Outside\n");
    symlinkSync(outsideFile, join(vault, "Notas/Symlink.md"));

    const db = openDatabase(":memory:");
    await migrateToLatest(db);
    try {
      // Act
      const first = await exportNoteBlocks({ db, vault, taxonomy });
      const second = await exportNoteBlocks({ db, vault, taxonomy });

      // Assert
      expect(first.refused).toEqual([]);
      expect(first.warnings).toEqual([]);
      expect(first.items).toEqual([
        { path: "Notas/Técnicas/Dijkstra.md", status: "changed" },
        { path: "Raiz.md", status: "changed" },
      ]);
      expect(second.items).toEqual([
        { path: "Notas/Técnicas/Dijkstra.md", status: "unchanged" },
        { path: "Raiz.md", status: "unchanged" },
      ]);
      expect(readFileSync(plainPath, "utf8")).toBe("---\ntags: [graph]\n---\n# Plain\n");
      expect(readFileSync(hiddenPath, "utf8")).toBe("---\nlubu: [dijkstra]\n---\n# Hidden\n");
      expect(readFileSync(analysisFile, "utf8")).toBe("---\nlubu: [dijkstra]\n---\n# Analysis\n");
      expect(readFileSync(proposalFile, "utf8")).toBe("---\nlubu: [dijkstra]\n---\n# Proposal\n");
      expect(readFileSync(outsideFile, "utf8")).toBe("---\nlubu: [dijkstra]\n---\n# Outside\n");
    } finally {
      await db.destroy();
    }
  });
});
