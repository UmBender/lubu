import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Kysely } from "kysely";
import { afterEach, describe, expect, it } from "vitest";
import type { EvalAnswer } from "../agents/eval/schema.ts";
import { migrateToLatest, openDatabase } from "../store/db.ts";
import type { Database } from "../store/schema.ts";
import { loadTaxonomy } from "../taxonomy/load.ts";
import { readFrontmatter } from "./frontmatter.ts";
import {
  PROPOSALS_FOLDER,
  exportAllProposals,
  exportNewProposal,
  listProposalNotes,
  nextProposalPath,
  renderProposalNote,
  syncExistingProposals,
  type ProposalItem,
  type ProposalPlan,
} from "./proposals.ts";

const dirs: string[] = [];

function tempDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  dirs.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

async function openMemoryDb(): Promise<Kysely<Database>> {
  const db = openDatabase(":memory:");
  await migrateToLatest(db);
  return db;
}

async function seedProblem(
  db: Kysely<Database>,
  id: string,
  site: string,
  code: string,
  name: string | null = `Problem ${code}`,
  url: string | null = `https://example.invalid/${site}/${code}`,
): Promise<void> {
  await db
    .insertInto("problem")
    .values({
      id,
      site,
      code,
      name,
      url,
      created_at: "2026-12-01T00:00:00.000Z",
      updated_at: "2026-12-01T00:00:00.000Z",
    })
    .onConflict((oc) => oc.doNothing())
    .execute();
}

async function seedPlanItem(
  db: Kysely<Database>,
  input: {
    kind: "upsolve" | "weak-topic" | "review" | "new-problem";
    problemId: string | null;
    nodeId?: string | null;
    reason: string;
    priority?: number;
    dueAt?: string | null;
    status?: "pending" | "done" | "skipped" | "expired";
    generatorVersion?: number;
    createdAt?: string;
    completedAt?: string | null;
    completedByAttemptId?: number | null;
  },
): Promise<number> {
  const row = await db
    .insertInto("plan_item")
    .values({
      kind: input.kind,
      problem_id: input.problemId,
      node_id: input.nodeId ?? null,
      reason: input.reason,
      priority: input.priority ?? 0,
      due_at: input.dueAt ?? null,
      status: input.status ?? "pending",
      generator_version: input.generatorVersion ?? 2,
      created_at: input.createdAt ?? "2026-12-20T10:00:00.000Z",
      completed_at: input.completedAt ?? null,
      completed_by_attempt_id: input.completedByAttemptId ?? null,
    })
    .returning("id")
    .executeTakeFirstOrThrow();
  return row.id;
}

async function seedPitfallEval(
  db: Kysely<Database>,
  problemId: string,
  nodeIds: readonly string[],
  submittedAt: string,
  suffix: string,
): Promise<number> {
  const attempt = await db
    .insertInto("attempt")
    .values({
      problem_id: problemId,
      origin: "commit",
      verdict: "WA",
      submitted_at: submittedAt,
      submitted_at_precision: "exact",
      created_at: submittedAt,
    })
    .returning("id")
    .executeTakeFirstOrThrow();
  const payload: EvalAnswer = {
    summary: `Eval ${suffix}`,
    time_complexity: "O(N)",
    space_complexity: "O(1)",
    bottlenecks: [],
    pitfalls: nodeIds.map((node_id) => ({ node_id, evidence: "seen" })),
    writeup_review: null,
    socratic_questions: ["Why?"],
  };
  const resultJson = JSON.stringify(payload);
  const run = await db
    .insertInto("agent_run")
    .values({
      agent: "agy",
      model: "gemini-4-neon-high",
      prompt_id: "attempt-eval",
      prompt_version: 2,
      input_sha256: createHash("sha256").update(suffix).digest("hex"),
      status: "ok",
      output_json: resultJson,
      started_at: submittedAt,
      finished_at: submittedAt,
    })
    .returning("id")
    .executeTakeFirstOrThrow();
  await db
    .insertInto("evaluation")
    .values({
      attempt_id: attempt.id,
      agent_run_id: run.id,
      schema_id: "attempt-eval",
      schema_version: 1,
      result_json: resultJson,
      created_at: submittedAt,
    })
    .execute();
  return attempt.id;
}

function sampleItem(overrides: Partial<ProposalItem> = {}): ProposalItem {
  return {
    id: 1,
    kind: "weak-topic",
    problemId: "cf:2000C",
    problemSite: "cf",
    problemCode: "2000C",
    nodeId: "dp",
    name: "Sample Task",
    url: "https://example.invalid/cf/2000C",
    reason: "rating 1600 near target 1600",
    priority: 5,
    dueAt: "2026-12-27T00:00:00.000Z",
    status: "pending",
    generatorVersion: 2,
    createdAt: "2026-12-20T10:00:00.000Z",
    completedAt: null,
    completedByAttemptId: null,
    ...overrides,
  };
}

function samplePlan(overrides: Partial<ProposalPlan> = {}): ProposalPlan {
  return {
    date: "2026-12-20",
    createdAt: "2026-12-20T10:00:00.000Z",
    generatorVersion: 2,
    items: [sampleItem()],
    pitfalls: [],
    ...overrides,
  };
}

describe("nextProposalPath", () => {
  it("nextProposalPath given free date returns date file name", () => {
    // Arrange
    const existing = new Set<string>(["Propostas/2026-12-19.md"]);

    // Act
    const path = nextProposalPath("2026-12-20", existing);

    // Assert
    expect(path).toBe(`${PROPOSALS_FOLDER}/2026-12-20.md`);
  });

  it("nextProposalPath given occupied dates picks next numeric suffix", () => {
    // Arrange
    const existing = new Set<string>([
      "Propostas/2026-12-20.md",
      "Propostas/2026-12-20-2.md",
      "Propostas/2026-12-20-4.md",
    ]);

    // Act
    const path = nextProposalPath("2026-12-20", existing);

    // Assert
    expect(path).toBe("Propostas/2026-12-20-3.md");
  });

  it("nextProposalPath treats NFD and NFC names as the same file", () => {
    // Arrange
    const nfd = "Propostas/2026-12-20-a\u0301.md";
    const nfcSet = new Set<string>([nfd.normalize("NFC")]);
    const dateWithAccent = "2026-12-20-a\u0301";

    // Act
    const path = nextProposalPath(dateWithAccent, nfcSet);

    // Assert
    expect(path).toBe("Propostas/2026-12-20-á-2.md");
  });
});

describe("renderProposalNote", () => {
  it("renderProposalNote includes frontmatter generated_by, generator_version, date and item_ids", () => {
    // Arrange
    const plan = samplePlan({
      items: [sampleItem({ id: 7 }), sampleItem({ id: 3, priority: 10 })],
    });

    // Act
    const md = renderProposalNote(plan);
    const fm = readFrontmatter(md);

    // Assert
    expect(fm).toEqual({
      kind: "mapping",
      data: {
        generated_by: "lubu",
        generator_version: 2,
        date: "2026-12-20",
        item_ids: [3, 7],
      },
    });
  });

  it("renderProposalNote header explains that ticking boxes does not change the database", () => {
    // Arrange
    const plan = samplePlan();

    // Act
    const md = renderProposalNote(plan);

    // Assert
    expect(md).toContain("# Proposta de estudo — 2026-12-20");
    expect(md).toMatch(/Obsidian.*não.*altera o banco/i);
    expect(md).toContain("lubu plan");
    expect(md).toContain("lubu vault export --proposals");
  });

  it("renderProposalNote renders each item as a checkbox with kind, problem link, node, reason, due date, node note wikilink and analysis wikilink", () => {
    // Arrange
    const plan = samplePlan({
      items: [
        sampleItem({
          id: 4,
          kind: "weak-topic",
          problemId: "cf:2000C",
          problemSite: "cf",
          problemCode: "2000C",
          nodeId: "dp",
          name: "Numeric String Template",
          url: "https://example.invalid/cf/2000C",
          reason: "dp weak topic target 1600",
          dueAt: "2026-12-27T00:00:00.000Z",
        }),
        sampleItem({
          id: 5,
          kind: "review",
          problemId: "local:weird/code",
          problemSite: "local",
          problemCode: "weird/code",
          nodeId: null,
          name: null,
          url: null,
          reason: "spaced review 7d",
          dueAt: null,
        }),
        sampleItem({
          id: 6,
          kind: "weak-topic",
          problemId: null,
          problemSite: null,
          problemCode: null,
          nodeId: "fenwick",
          name: null,
          url: null,
          reason: "no catalog problem yet",
          dueAt: null,
        }),
      ],
    });
    const notesByNode = new Map<string, readonly string[]>([
      ["dp", ["Notas/Técnicas/DP.md", "Notas/Técnicas/DP Extra.md"]],
    ]);
    const existingAnalyses = new Set<string>(["Análises/cf/2000C.md"]);

    // Act
    const md = renderProposalNote(plan, { notesByNode, existingAnalyses });

    // Assert
    expect(md).toContain(
      "- [ ] **#4** `[weak-topic]` [cf:2000C — Numeric String Template](https://example.invalid/cf/2000C) · nó: `dp` · motivo: dp weak topic target 1600 · prazo: 2026-12-27 · [[Notas/Técnicas/DP|dp]] · [[Notas/Técnicas/DP Extra|dp]] · [[Análises/cf/2000C|análise]]",
    );
    expect(md).toContain("- [ ] **#5** `[review]` local:weird/code · motivo: spaced review 7d");
    expect(md).toContain(
      "- [ ] **#6** `[weak-topic]` (nenhum) · nó: `fenwick` · motivo: no catalog problem yet",
    );
  });

  it("renderProposalNote omits wikilinks when node note or analysis note is missing", () => {
    // Arrange
    const plan = samplePlan();

    // Act
    const md = renderProposalNote(plan, {
      notesByNode: new Map(),
      existingAnalyses: new Set(),
    });

    // Assert
    expect(md).not.toContain("[[");
    expect(md).not.toContain("|análise]]");
  });

  it("renderProposalNote marks done with date and attempt, skipped, and expired items", () => {
    // Arrange
    const plan = samplePlan({
      items: [
        sampleItem({
          id: 1,
          priority: 4,
          status: "done",
          completedAt: "2026-12-21T15:30:00.000Z",
          completedByAttemptId: 42,
        }),
        sampleItem({
          id: 2,
          priority: 3,
          status: "done",
          completedAt: "2026-12-22T00:00:00.000Z",
          completedByAttemptId: null,
        }),
        sampleItem({ id: 3, priority: 2, status: "skipped" }),
        sampleItem({ id: 4, priority: 1, status: "expired" }),
      ],
    });

    // Act
    const md = renderProposalNote(plan);

    // Assert
    expect(md).toMatch(/- \[x\] \*\*#1\*\* .* — concluído em 2026-12-21 \(tentativa #42\)/);
    expect(md).toMatch(/- \[x\] \*\*#2\*\* .* — concluído em 2026-12-22$/m);
    expect(md).toMatch(/- \[-\] \*\*#3\*\* .* — pulado$/m);
    expect(md).toMatch(/- \[-\] \*\*#4\*\* .* — expirado$/m);
  });

  it("renderProposalNote renders recurring pitfalls footer in Portuguese", () => {
    // Arrange
    const plan = samplePlan({
      pitfalls: [
        { nodeId: "pit-overflow", count: 3, score: 2.5, lastAt: "2026-12-10T00:00:00.000Z" },
        { nodeId: "pit-fast-io", count: 2, score: 1.5, lastAt: null },
      ],
    });
    const notesByNode = new Map<string, readonly string[]>([
      ["pit-overflow", ["Notas/Armadilhas/Overflow.md"]],
    ]);

    // Act
    const md = renderProposalNote(plan, { notesByNode });

    // Assert
    expect(md).toContain("## Armadilhas recorrentes");
    expect(md).toContain("- [[Notas/Armadilhas/Overflow|pit-overflow]] ×3 (última 2026-12-10)");
    expect(md).toContain("- pit-fast-io ×2");
  });

  it("renderProposalNote omits recurring pitfalls section when none exist", () => {
    // Arrange
    const plan = samplePlan({ pitfalls: [] });

    // Act
    const md = renderProposalNote(plan);

    // Assert
    expect(md).not.toContain("## Armadilhas recorrentes");
  });

  it("renderProposalNote given the same data produces identical bytes", () => {
    // Arrange
    const plan = samplePlan({
      pitfalls: [
        { nodeId: "pit-overflow", count: 2, score: 2, lastAt: "2026-12-10T00:00:00.000Z" },
      ],
    });

    // Act
    const first = renderProposalNote(plan);
    const second = renderProposalNote(plan);

    // Assert
    expect(Buffer.from(first, "utf8").equals(Buffer.from(second, "utf8"))).toBe(true);
  });
});

describe("proposals vault operations", () => {
  it("exportNewProposal writes Propostas/<date>.md and appends suffix without overwriting another proposal", async () => {
    // Arrange
    const db = await openMemoryDb();
    const vault = tempDir("lubu-prop-vault-");
    const taxonomy = loadTaxonomy();
    try {
      await seedProblem(db, "cf:100A", "cf", "100A");
      await seedProblem(db, "cf:100B", "cf", "100B");
      mkdirSync(join(vault, PROPOSALS_FOLDER), { recursive: true });
      writeFileSync(join(vault, "Propostas/2026-12-20.md"), "# Manual note\n");
      const id1 = await seedPlanItem(db, {
        kind: "upsolve",
        problemId: "cf:100A",
        reason: "first plan",
        createdAt: "2026-12-20T09:00:00.000Z",
      });
      const id2 = await seedPlanItem(db, {
        kind: "new-problem",
        problemId: "cf:100B",
        reason: "second plan",
        createdAt: "2026-12-20T12:00:00.000Z",
      });

      // Act
      const first = await exportNewProposal({ db, vault, taxonomy, itemIds: [id1] });
      const second = await exportNewProposal({ db, vault, taxonomy, itemIds: [id2] });

      // Assert
      expect(readFileSync(join(vault, "Propostas/2026-12-20.md"), "utf8")).toBe("# Manual note\n");
      expect(first.items.find((i) => i.itemIds.includes(id1))).toEqual({
        path: "Propostas/2026-12-20-2.md",
        itemIds: [id1],
        status: "created",
      });
      expect(second.items.find((i) => i.itemIds.includes(id2))).toEqual({
        path: "Propostas/2026-12-20-3.md",
        itemIds: [id2],
        status: "created",
      });
    } finally {
      await db.destroy();
    }
  });

  it("exportNewProposal with dryRun true does not write", async () => {
    // Arrange
    const db = await openMemoryDb();
    const vault = tempDir("lubu-prop-vault-");
    const taxonomy = loadTaxonomy();
    try {
      await seedProblem(db, "cf:100A", "cf", "100A");
      const id1 = await seedPlanItem(db, {
        kind: "upsolve",
        problemId: "cf:100A",
        reason: "dry run plan",
      });

      // Act
      const res = await exportNewProposal({ db, vault, taxonomy, itemIds: [id1], dryRun: true });

      // Assert
      expect(res.items).toEqual([
        { path: "Propostas/2026-12-20.md", itemIds: [id1], status: "created" },
      ]);
      expect(existsSync(join(vault, "Propostas"))).toBe(false);
    } finally {
      await db.destroy();
    }
  });

  it("exportNewProposal rewrites previous proposal note with expired items", async () => {
    // Arrange
    const db = await openMemoryDb();
    const vault = tempDir("lubu-prop-vault-");
    const taxonomy = loadTaxonomy();
    try {
      await seedProblem(db, "cf:100A", "cf", "100A");
      await seedProblem(db, "cf:100B", "cf", "100B");
      const oldId = await seedPlanItem(db, {
        kind: "upsolve",
        problemId: "cf:100A",
        reason: "old plan",
        createdAt: "2026-12-19T10:00:00.000Z",
      });
      await exportNewProposal({ db, vault, taxonomy, itemIds: [oldId] });

      await db
        .updateTable("plan_item")
        .set({ status: "expired" })
        .where("id", "=", oldId)
        .execute();
      const newId = await seedPlanItem(db, {
        kind: "new-problem",
        problemId: "cf:100B",
        reason: "new plan",
        createdAt: "2026-12-20T10:00:00.000Z",
      });

      // Act
      const res = await exportNewProposal({ db, vault, taxonomy, itemIds: [newId] });

      // Assert
      expect(res.items).toEqual([
        { path: "Propostas/2026-12-19.md", itemIds: [oldId], status: "changed" },
        { path: "Propostas/2026-12-20.md", itemIds: [newId], status: "created" },
      ]);
      const oldNote = readFileSync(join(vault, "Propostas/2026-12-19.md"), "utf8");
      expect(oldNote).toContain("— expirado");
      expect(oldNote).not.toContain("cf:100B");
    } finally {
      await db.destroy();
    }
  });

  it("exportNewProposal writes atomically inside Propostas and never touches an unchanged file", async () => {
    // Arrange
    const db = await openMemoryDb();
    const vault = tempDir("lubu-prop-vault-");
    const taxonomy = loadTaxonomy();
    try {
      await seedProblem(db, "cf:100A", "cf", "100A");
      const id = await seedPlanItem(db, {
        kind: "upsolve",
        problemId: "cf:100A",
        reason: "stable",
      });
      await exportNewProposal({ db, vault, taxonomy, itemIds: [id] });
      const file = join(vault, "Propostas/2026-12-20.md");
      const oldTime = new Date("2026-01-01T00:00:00.000Z");
      utimesSync(file, oldTime, oldTime);
      const before = statSync(file).mtimeMs;

      // Act
      const res = await exportNewProposal({ db, vault, taxonomy, itemIds: [id] });

      // Assert
      expect(res.items).toEqual([
        { path: "Propostas/2026-12-20.md", itemIds: [id], status: "unchanged" },
      ]);
      expect(statSync(file).mtimeMs).toBe(before);
    } finally {
      await db.destroy();
    }
  });

  it("syncExistingProposals rewrites generated_by lubu notes after reconcile and skip", async () => {
    // Arrange
    const db = await openMemoryDb();
    const vault = tempDir("lubu-prop-vault-");
    const taxonomy = loadTaxonomy();
    try {
      await seedProblem(db, "cf:100A", "cf", "100A");
      await seedProblem(db, "cf:100B", "cf", "100B");
      mkdirSync(join(vault, "Análises/cf"), { recursive: true });
      writeFileSync(join(vault, "Análises/cf/100A.md"), "# analysis\n");
      const attemptId = await seedPitfallEval(
        db,
        "cf:100A",
        ["pit-overflow"],
        "2026-12-10T00:00:00.000Z",
        "1",
      );
      await seedPitfallEval(db, "cf:100B", ["pit-overflow"], "2026-12-11T00:00:00.000Z", "2");
      const doneId = await seedPlanItem(db, {
        kind: "upsolve",
        problemId: "cf:100A",
        reason: "solve it",
        priority: 2,
      });
      const skipId = await seedPlanItem(db, {
        kind: "new-problem",
        problemId: "cf:100B",
        reason: "skip it",
        priority: 1,
      });
      await exportNewProposal({ db, vault, taxonomy, itemIds: [doneId, skipId] });
      await db
        .updateTable("plan_item")
        .set({
          status: "done",
          completed_at: "2026-12-22T00:00:00.000Z",
          completed_by_attempt_id: attemptId,
        })
        .where("id", "=", doneId)
        .execute();
      await db
        .updateTable("plan_item")
        .set({ status: "skipped" })
        .where("id", "=", skipId)
        .execute();

      // Act
      const res = await syncExistingProposals({ db, vault, taxonomy });

      // Assert
      expect(res.items).toEqual([
        { path: "Propostas/2026-12-20.md", itemIds: [doneId, skipId], status: "changed" },
      ]);
      const md = readFileSync(join(vault, "Propostas/2026-12-20.md"), "utf8");
      expect(md).toContain("— concluído em 2026-12-22 (tentativa #");
      expect(md).toContain("— pulado");
      expect(md).toContain("[[Análises/cf/100A|análise]]");
      expect(md).toContain("## Armadilhas recorrentes");
      expect(md).toContain("pit-overflow ×2 (última 2026-12-11)");
    } finally {
      await db.destroy();
    }
  });

  it("syncExistingProposals leaves manual notes without generated_by lubu untouched", async () => {
    // Arrange
    const db = await openMemoryDb();
    const vault = tempDir("lubu-prop-vault-");
    const taxonomy = loadTaxonomy();
    try {
      await seedProblem(db, "cf:100A", "cf", "100A");
      const id = await seedPlanItem(db, {
        kind: "upsolve",
        problemId: "cf:100A",
        reason: "mine",
      });
      mkdirSync(join(vault, PROPOSALS_FOLDER), { recursive: true });
      const manual = `---\ngenerated_by: human\nitem_ids: [${id}]\n---\n# Keep me\n`;
      const badIds = `---\ngenerated_by: lubu\nitem_ids: ["not-a-number"]\n---\n# Bad ids\n`;
      const emptyIds = `---\ngenerated_by: lubu\nitem_ids: []\n---\n# Empty ids\n`;
      const ghost = `---\ngenerated_by: lubu\nitem_ids: [999]\n---\n# Deleted items\n`;
      writeFileSync(join(vault, "Propostas/manual.md"), manual);
      writeFileSync(join(vault, "Propostas/bad.md"), badIds);
      writeFileSync(join(vault, "Propostas/empty.md"), emptyIds);
      writeFileSync(join(vault, "Propostas/ghost.md"), ghost);
      writeFileSync(join(vault, "Propostas/.hidden.md"), "---\ngenerated_by: lubu\n---\n");
      mkdirSync(join(vault, "Propostas/sub"), { recursive: true });
      writeFileSync(join(vault, "Propostas/raw.txt"), "not markdown\n");
      mkdirSync(join(vault, "Notas"), { recursive: true });
      writeFileSync(join(vault, "Notas/Bad.md"), "---\nlubu: [unknown-id]\n---\n");

      // Act
      const notes = listProposalNotes(vault);
      const res = await syncExistingProposals({ db, vault, taxonomy });

      // Assert
      expect(notes.map((n) => n.path)).toEqual(["Propostas/ghost.md"]);
      expect(res.items).toEqual([]);
      expect(res.warnings.length).toBeGreaterThan(0);
      expect(readFileSync(join(vault, "Propostas/manual.md"), "utf8")).toBe(manual);
      expect(readFileSync(join(vault, "Propostas/bad.md"), "utf8")).toBe(badIds);
      expect(readFileSync(join(vault, "Propostas/ghost.md"), "utf8")).toBe(ghost);
    } finally {
      await db.destroy();
    }
  });

  it("syncExistingProposals finds a renamed or suffixed proposal by frontmatter item_ids", async () => {
    // Arrange
    const db = await openMemoryDb();
    const vault = tempDir("lubu-prop-vault-");
    const taxonomy = loadTaxonomy();
    try {
      await seedProblem(db, "cf:100A", "cf", "100A");
      const id = await seedPlanItem(db, {
        kind: "upsolve",
        problemId: "cf:100A",
        reason: "renamed",
      });
      await exportNewProposal({ db, vault, taxonomy, itemIds: [id] });
      const original = readFileSync(join(vault, "Propostas/2026-12-20.md"), "utf8");
      rmSync(join(vault, "Propostas/2026-12-20.md"));
      writeFileSync(join(vault, "Propostas/my-plan.md"), original);
      await db.updateTable("plan_item").set({ status: "skipped" }).where("id", "=", id).execute();

      // Act
      const res = await syncExistingProposals({ db, vault, taxonomy });

      // Assert
      expect(res.items).toEqual([
        { path: "Propostas/my-plan.md", itemIds: [id], status: "changed" },
      ]);
      expect(existsSync(join(vault, "Propostas/2026-12-20.md"))).toBe(false);
      expect(readFileSync(join(vault, "Propostas/my-plan.md"), "utf8")).toContain("— pulado");
    } finally {
      await db.destroy();
    }
  });

  it("exportAllProposals overwrites hand-ticked checkboxes inside a generated_by lubu note without modifying the database", async () => {
    // Arrange
    const db = await openMemoryDb();
    const vault = tempDir("lubu-prop-vault-");
    const taxonomy = loadTaxonomy();
    try {
      await seedProblem(db, "cf:100A", "cf", "100A");
      const id = await seedPlanItem(db, {
        kind: "upsolve",
        problemId: "cf:100A",
        reason: "stay pending",
      });
      await exportAllProposals({ db, vault, taxonomy });
      const file = join(vault, "Propostas/2026-12-20.md");
      const edited = readFileSync(file, "utf8").replace("- [ ]", "- [x]");
      writeFileSync(file, edited);

      // Act
      const res = await exportAllProposals({ db, vault, taxonomy });
      const row = await db
        .selectFrom("plan_item")
        .select("status")
        .where("id", "=", id)
        .executeTakeFirstOrThrow();

      // Assert
      expect(row.status).toBe("pending");
      expect(res.items).toEqual([
        { path: "Propostas/2026-12-20.md", itemIds: [id], status: "changed" },
      ]);
      expect(readFileSync(file, "utf8")).toContain("- [ ]");
    } finally {
      await db.destroy();
    }
  });

  it("exportAllProposals exports every plan grouped from plan_item with suffixed dates", async () => {
    // Arrange
    const db = await openMemoryDb();
    const vault = tempDir("lubu-prop-vault-");
    const taxonomy = loadTaxonomy();
    try {
      await seedProblem(db, "cf:100A", "cf", "100A");
      await seedProblem(db, "cf:100B", "cf", "100B");
      await seedProblem(db, "cf:100C", "cf", "100C");
      mkdirSync(join(vault, "Análises/.hidden"), { recursive: true });
      mkdirSync(join(vault, "Análises/cf"), { recursive: true });
      writeFileSync(join(vault, "Análises/README.md"), "# ignore\n");
      writeFileSync(join(vault, "Análises/cf/.dot.md"), "# ignore\n");
      writeFileSync(join(vault, "Análises/cf/note.txt"), "ignore\n");
      writeFileSync(join(vault, "Análises/cf/100A.md"), "# analysis\n");
      const a1 = await seedPlanItem(db, {
        kind: "upsolve",
        problemId: "cf:100A",
        reason: "plan 1a",
        status: "expired",
        priority: 2,
        generatorVersion: 1,
        createdAt: "2026-12-20T08:00:00.000Z",
      });
      const a2 = await seedPlanItem(db, {
        kind: "upsolve",
        problemId: "cf:100A",
        reason: "plan 1b",
        status: "expired",
        priority: 1,
        generatorVersion: 1,
        createdAt: "2026-12-20T08:00:00.000Z",
      });
      const b = await seedPlanItem(db, {
        kind: "new-problem",
        problemId: "cf:100B",
        reason: "plan 2",
        generatorVersion: 2,
        createdAt: "2026-12-20T08:00:00.000Z",
      });
      const c = await seedPlanItem(db, {
        kind: "review",
        problemId: "cf:100C",
        reason: "plan 3",
        createdAt: "2026-12-21T08:00:00.000Z",
      });

      // Act
      const res = await exportAllProposals({ db, vault, taxonomy });

      // Assert
      expect(res.items).toEqual([
        { path: "Propostas/2026-12-20.md", itemIds: [a1, a2], status: "created" },
        { path: "Propostas/2026-12-20-2.md", itemIds: [b], status: "created" },
        { path: "Propostas/2026-12-21.md", itemIds: [c], status: "created" },
      ]);
      const p1 = readFileSync(join(vault, "Propostas/2026-12-20.md"), "utf8");
      expect(p1).toContain("— expirado");
      expect(p1).toContain("plan 1a");
      expect(p1).toContain("plan 1b");
      expect(readFileSync(join(vault, "Propostas/2026-12-20-2.md"), "utf8")).toContain("cf:100B");
      expect(readFileSync(join(vault, "Propostas/2026-12-21.md"), "utf8")).toContain("cf:100C");
    } finally {
      await db.destroy();
    }
  });

  it("exportAllProposals with dryRun true previews created, changed and unchanged without writing", async () => {
    // Arrange
    const db = await openMemoryDb();
    const vault = tempDir("lubu-prop-vault-");
    const taxonomy = loadTaxonomy();
    try {
      await seedProblem(db, "cf:100A", "cf", "100A");
      await seedProblem(db, "cf:100B", "cf", "100B");
      const a = await seedPlanItem(db, {
        kind: "upsolve",
        problemId: "cf:100A",
        reason: "existing",
        createdAt: "2026-12-19T10:00:00.000Z",
      });
      await exportAllProposals({ db, vault, taxonomy });
      const b = await seedPlanItem(db, {
        kind: "new-problem",
        problemId: "cf:100B",
        reason: "new",
        createdAt: "2026-12-20T10:00:00.000Z",
      });

      // Act
      const res = await exportAllProposals({ db, vault, taxonomy, dryRun: true });

      // Assert
      expect(res.items).toEqual([
        { path: "Propostas/2026-12-19.md", itemIds: [a], status: "unchanged" },
        { path: "Propostas/2026-12-20.md", itemIds: [b], status: "created" },
      ]);
      expect(existsSync(join(vault, "Propostas/2026-12-20.md"))).toBe(false);
    } finally {
      await db.destroy();
    }
  });
});
