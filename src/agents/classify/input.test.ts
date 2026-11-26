import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Kysely } from "kysely";
import { afterEach, describe, expect, it } from "vitest";
import { storeCode } from "../../store/code-store.ts";
import { migrateToLatest, openDatabase } from "../../store/db.ts";
import type { Database } from "../../store/schema.ts";
import { CODE_LIMIT_BYTES, inputHash, loadCandidates, tierOf, toInput } from "./input.ts";

const NOW = "2026-11-26T12:00:00.000Z";
const dbs: Kysely<Database>[] = [];
const dirs: string[] = [];

afterEach(async () => {
  for (const db of dbs.splice(0)) await db.destroy();
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

async function setup(): Promise<{ db: Kysely<Database>; dataDir: string }> {
  const db = openDatabase(":memory:");
  dbs.push(db);
  await migrateToLatest(db);
  const dataDir = mkdtempSync(join(tmpdir(), "lubu-classify-"));
  dirs.push(dataDir);
  await db
    .insertInto("contest")
    .values({
      id: "cf:2171",
      site: "cf",
      name: "Codeforces Round 1065 (Div. 3)",
      created_at: NOW,
      updated_at: NOW,
    })
    .execute();
  for (const [id, contest, idx, name] of [
    ["cf:2171A", "cf:2171", "A", "Shizuku Hoshikawa and Farm Legs"],
    ["cf:2171B", "cf:2171", "B", "Yuu Koito and Minimum Absolute Sum"],
    ["cses:1072", null, null, "Two Knights"],
  ] as const) {
    await db
      .insertInto("problem")
      .values({
        id,
        site: id.slice(0, id.indexOf(":")),
        code: id.slice(id.indexOf(":") + 1),
        contest_id: contest,
        idx,
        name,
        created_at: NOW,
        updated_at: NOW,
      })
      .execute();
  }
  return { db, dataDir };
}

async function attempt(
  ctx: { db: Kysely<Database>; dataDir: string },
  problemId: string,
  fields: { verdict: string; at: string; code?: string; origin?: string; externalId?: string },
): Promise<void> {
  const stored =
    fields.code === undefined ? null : storeCode(ctx.dataDir, Buffer.from(fields.code), "cpp");
  await ctx.db
    .insertInto("attempt")
    .values({
      problem_id: problemId,
      origin: fields.origin ?? "comp",
      verdict: fields.verdict,
      submitted_at: fields.at,
      submitted_at_precision: "exact",
      language: "C++",
      code_sha256: stored?.sha256 ?? null,
      code_path: stored?.path ?? null,
      external_id: fields.externalId ?? null,
      created_at: NOW,
    })
    .execute();
}

describe("classify input", () => {
  it("candidate takes the code of the latest AC attempt with code", async () => {
    // Arrange
    const ctx = await setup();
    await attempt(ctx, "cf:2171A", {
      verdict: "AC",
      at: "2026-01-01T00:00:00.000Z",
      code: "old ac",
    });
    await attempt(ctx, "cf:2171A", {
      verdict: "AC",
      at: "2026-02-01T00:00:00.000Z",
      code: "new ac",
    });
    await attempt(ctx, "cf:2171A", {
      verdict: "WA",
      at: "2026-03-01T00:00:00.000Z",
      code: "later wa",
    });

    // Act
    const [candidate] = await loadCandidates(ctx.db, ctx.dataDir, { only: ["cf"] });

    // Assert
    expect(candidate).toMatchObject({
      problemId: "cf:2171A",
      site: "cf",
      title: "Shizuku Hoshikawa and Farm Legs",
      contestName: "Codeforces Round 1065 (Div. 3)",
      idx: "A",
      code: { text: "new ac", language: "C++", truncated: false },
    });
    expect(candidate === undefined ? null : tierOf(candidate)).toBe("simple");
  });

  it("candidate without an AC attempt with code is strong tier", async () => {
    // Arrange
    const ctx = await setup();
    await attempt(ctx, "cf:2171B", {
      verdict: "AC",
      at: "2026-01-01T00:00:00.000Z",
      origin: "cf-api",
      externalId: "1",
    });

    // Act
    const candidates = await loadCandidates(ctx.db, ctx.dataDir, {});

    // Assert
    const b = candidates.find((c) => c.problemId === "cf:2171B");
    expect(b?.code).toBeNull();
    expect(b === undefined ? null : tierOf(b)).toBe("strong");
    expect(candidates.map((c) => c.problemId)).toEqual(["cf:2171A", "cf:2171B", "cses:1072"]);
  });

  it("candidate cuts code longer than the limit", async () => {
    // Arrange
    const ctx = await setup();
    await attempt(ctx, "cses:1072", {
      verdict: "AC",
      at: NOW,
      code: "x".repeat(CODE_LIMIT_BYTES + 500),
    });

    // Act
    const [candidate] = await loadCandidates(ctx.db, ctx.dataDir, { only: ["cses"] });

    // Assert
    expect(candidate?.code?.truncated).toBe(true);
    expect(Buffer.byteLength(candidate?.code?.text ?? "")).toBe(CODE_LIMIT_BYTES);
  });

  it("candidate carries the judge tags as hints", async () => {
    // Arrange
    const ctx = await setup();
    for (const [node, detail] of [
      ["brute-force", "codeforces:brute force"],
      ["math", "codeforces:math, number theory"],
    ] as const) {
      await ctx.db
        .insertInto("problem_label")
        .values({
          problem_id: "cf:2171A",
          node_id: node,
          role: "secondary",
          confidence: 1,
          source: "judge-tag",
          source_detail: detail,
          taxonomy_version: 1,
          created_at: NOW,
        })
        .execute();
    }

    // Act
    const [candidate] = await loadCandidates(ctx.db, ctx.dataDir, { only: ["cf"] });

    // Assert
    expect(candidate?.tags).toEqual(["brute force", "math", "number theory"]);
  });

  it("input of a strong candidate carries the statement and of a simple one the code", async () => {
    // Arrange
    const ctx = await setup();
    await attempt(ctx, "cf:2171A", { verdict: "AC", at: NOW, code: "int main(){}" });
    const [a, b] = await loadCandidates(ctx.db, ctx.dataDir, { only: ["cf"] });
    if (a === undefined || b === undefined) throw new Error("missing candidates");

    // Act
    const simple = toInput(a, null);
    const strong = toInput(b, "Statement text.");

    // Assert
    expect(simple).toMatchObject({ problemId: "cf:2171A", code: "int main(){}", statement: null });
    expect(strong).toMatchObject({
      problemId: "cf:2171B",
      code: null,
      statement: "Statement text.",
    });
    expect(inputHash(simple)).toMatch(/^[0-9a-f]{64}$/);
    expect(inputHash(simple)).not.toBe(inputHash(strong));
  });
});
