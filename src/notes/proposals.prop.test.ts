import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import fc from "fast-check";
import { afterEach, describe, expect, it } from "vitest";
import { migrateToLatest, openDatabase } from "../store/db.ts";
import { loadTaxonomy } from "../taxonomy/load.ts";
import {
  exportNewProposal,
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

const itemArb: fc.Arbitrary<ProposalItem> = fc.record({
  id: fc.integer({ min: 1, max: 1000 }),
  kind: fc.constantFrom("upsolve", "weak-topic", "review", "new-problem"),
  problemId: fc.option(fc.stringMatching(/^[a-z]{2,4}:[A-Z0-9]{1,5}$/), { nil: null }),
  problemSite: fc.constant("cf"),
  problemCode: fc.constant("100A"),
  nodeId: fc.option(fc.constantFrom("dp", "graphs", "fenwick"), { nil: null }),
  name: fc.option(fc.stringMatching(/^[A-Za-z0-9 ]{1,20}$/), { nil: null }),
  url: fc.option(fc.constant("https://example.invalid/p"), { nil: null }),
  reason: fc.stringMatching(/^[a-z0-9 ]{1,20}$/).filter((s) => s.trim().length > 0),
  priority: fc.integer({ min: 0, max: 20 }),
  dueAt: fc.option(fc.constant("2026-12-27T00:00:00.000Z"), { nil: null }),
  status: fc.constantFrom("pending", "done", "skipped", "expired"),
  generatorVersion: fc.constant(2),
  createdAt: fc.constant("2026-12-20T10:00:00.000Z"),
  completedAt: fc.constant("2026-12-21T10:00:00.000Z"),
  completedByAttemptId: fc.option(fc.integer({ min: 1, max: 500 }), { nil: null }),
});

describe("proposals properties", () => {
  it("renderProposalNote produces identical bytes regardless of input item order", () => {
    fc.assert(
      fc.property(fc.uniqueArray(itemArb, { selector: (i) => i.id, maxLength: 8 }), (items) => {
        const planA: ProposalPlan = {
          date: "2026-12-20",
          createdAt: "2026-12-20T10:00:00.000Z",
          generatorVersion: 2,
          items,
          pitfalls: [],
        };
        const planB: ProposalPlan = {
          ...planA,
          items: [...items].reverse(),
        };
        expect(renderProposalNote(planA)).toBe(renderProposalNote(planB));
      }),
      { numRuns: 100 },
    );
  });

  it("nextProposalPath never returns a path already present in the existing set", () => {
    fc.assert(
      fc.property(
        fc.date({ min: new Date("2020-01-01"), max: new Date("2030-12-31"), noInvalidDate: true }),
        fc.array(fc.integer({ min: 1, max: 12 }), { maxLength: 10 }),
        (dateObj, occupied) => {
          const date = dateObj.toISOString().slice(0, 10);
          const existing = new Set(
            occupied.map((n) => (n === 1 ? `Propostas/${date}.md` : `Propostas/${date}-${n}.md`)),
          );
          const chosen = nextProposalPath(date, existing);
          expect(existing.has(chosen)).toBe(false);
          expect(chosen.startsWith("Propostas/")).toBe(true);
          expect(chosen.endsWith(".md")).toBe(true);
        },
      ),
      { numRuns: 100 },
    );
  });

  it("syncExistingProposals is idempotent across repeated runs", async () => {
    const taxonomy = loadTaxonomy();
    await fc.assert(
      fc.asyncProperty(
        fc.array(
          fc.constantFrom<"pending" | "done" | "skipped" | "expired">(
            "pending",
            "done",
            "skipped",
            "expired",
          ),
          {
            minLength: 1,
            maxLength: 5,
          },
        ),
        async (statuses) => {
          const db = openDatabase(":memory:");
          await migrateToLatest(db);
          const vault = tempDir("lubu-prop-prop-");
          try {
            await db
              .insertInto("problem")
              .values({
                id: "cf:100A",
                site: "cf",
                code: "100A",
                name: "P",
                created_at: "2026-12-01T00:00:00.000Z",
                updated_at: "2026-12-01T00:00:00.000Z",
              })
              .execute();
            const ids: number[] = [];
            for (const status of statuses) {
              const row = await db
                .insertInto("plan_item")
                .values({
                  kind: "upsolve",
                  problem_id: "cf:100A",
                  node_id: null,
                  reason: "check",
                  priority: 0,
                  due_at: null,
                  status,
                  generator_version: 2,
                  created_at: "2026-12-20T10:00:00.000Z",
                  completed_at: status === "done" ? "2026-12-21T00:00:00.000Z" : null,
                  completed_by_attempt_id: null,
                })
                .returning("id")
                .executeTakeFirstOrThrow();
              ids.push(row.id);
            }
            await exportNewProposal({ db, vault, taxonomy, itemIds: ids });
            const first = await syncExistingProposals({ db, vault, taxonomy });
            const second = await syncExistingProposals({ db, vault, taxonomy });
            expect(first.items.every((i) => i.status === "unchanged")).toBe(true);
            expect(second.items.every((i) => i.status === "unchanged")).toBe(true);
          } finally {
            await db.destroy();
          }
        },
      ),
      { numRuns: 20 },
    );
  });

  it("syncExistingProposals never adds items from another plan into an old proposal note", async () => {
    const taxonomy = loadTaxonomy();
    await fc.assert(
      fc.asyncProperty(
        fc.integer({ min: 1, max: 3 }),
        fc.integer({ min: 1, max: 3 }),
        async (oldCount, newCount) => {
          const db = openDatabase(":memory:");
          await migrateToLatest(db);
          const vault = tempDir("lubu-prop-isolate-");
          try {
            await db
              .insertInto("problem")
              .values([
                {
                  id: "cf:100A",
                  site: "cf",
                  code: "100A",
                  name: "Old",
                  created_at: "2026-12-01T00:00:00.000Z",
                  updated_at: "2026-12-01T00:00:00.000Z",
                },
                {
                  id: "cf:200B",
                  site: "cf",
                  code: "200B",
                  name: "New",
                  created_at: "2026-12-01T00:00:00.000Z",
                  updated_at: "2026-12-01T00:00:00.000Z",
                },
              ])
              .execute();
            const oldIds: number[] = [];
            for (let i = 0; i < oldCount; i++) {
              const row = await db
                .insertInto("plan_item")
                .values({
                  kind: "upsolve",
                  problem_id: "cf:100A",
                  node_id: null,
                  reason: `old-${i}`,
                  priority: i,
                  due_at: null,
                  status: "pending",
                  generator_version: 2,
                  created_at: "2026-12-19T10:00:00.000Z",
                  completed_at: null,
                  completed_by_attempt_id: null,
                })
                .returning("id")
                .executeTakeFirstOrThrow();
              oldIds.push(row.id);
            }
            await exportNewProposal({ db, vault, taxonomy, itemIds: oldIds });
            for (let i = 0; i < newCount; i++) {
              await db
                .insertInto("plan_item")
                .values({
                  kind: "new-problem",
                  problem_id: "cf:200B",
                  node_id: null,
                  reason: `new-${i}`,
                  priority: i,
                  due_at: null,
                  status: "pending",
                  generator_version: 2,
                  created_at: "2026-12-20T10:00:00.000Z",
                  completed_at: null,
                  completed_by_attempt_id: null,
                })
                .execute();
            }
            await syncExistingProposals({ db, vault, taxonomy });
            const oldNote = readFileSync(join(vault, "Propostas/2026-12-19.md"), "utf8");
            expect(oldNote).toContain("cf:100A");
            expect(oldNote).not.toContain("cf:200B");
          } finally {
            await db.destroy();
          }
        },
      ),
      { numRuns: 15 },
    );
  });
});
