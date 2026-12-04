import { existsSync } from "node:fs";
import { join } from "node:path";
import type { Kysely } from "kysely";
import { afterEach, describe, expect, it } from "vitest";
import {
  cleanup,
  memoryDb,
  SEED_STAMP,
  seedProblem,
  tempDir,
} from "../../tests/fixtures/capture.ts";
import { migrateToLatest, openDatabase } from "../store/db.ts";
import type { Database } from "../store/schema.ts";
import { knownGemproId, lookupGemproId, type ListItem } from "./known-id.ts";

afterEach(cleanup);

const ITEM: ListItem = {
  id: "local:gempro-tem-que-saber-bfs-9",
  list: "tem que saber - bfs",
  item: "9",
};

interface Parent {
  slug: string;
  title: string;
  kind?: "list" | "contest";
  site?: string;
}

const BFS: Parent = { slug: "tqs-bfs", title: "Tem Que Saber - BFS" };

async function parent(db: Kysely<Database>, p: Parent): Promise<void> {
  const site = p.site ?? "gempro";
  await db
    .insertInto("contest")
    .values({
      id: `${site}:${p.slug}`,
      site,
      name: p.title,
      kind: p.kind ?? "list",
      created_at: SEED_STAMP,
      updated_at: SEED_STAMP,
    })
    .onConflict((oc) => oc.doNothing())
    .execute();
}

async function problem(db: Kysely<Database>, slug: string, of: Parent, idx: string): Promise<void> {
  await parent(db, of);
  await seedProblem(db, `gempro:${slug}`, { contest: `gempro:${of.slug}`, idx });
}

describe("known gempro id", () => {
  it("known gempro id given an alias of the provisional id follows it", async () => {
    const db = await memoryDb();
    await seedProblem(db, "gempro:somewhere-else");
    await db
      .insertInto("problem_alias")
      .values({
        alias: ITEM.id,
        problem_id: "gempro:somewhere-else",
        source: "sync-judges",
        created_at: SEED_STAMP,
      })
      .execute();

    expect(await knownGemproId(db, ITEM)).toBe("gempro:somewhere-else");
  });

  it.each(["9", "09"])(
    "known gempro id given the list and the item number finds the problem (item %s)",
    async (item) => {
      const db = await memoryDb();
      await problem(db, "tqs-bfs-08", BFS, "8");
      await problem(db, "tqs-bfs-09", BFS, "9");

      expect(await knownGemproId(db, { ...ITEM, item })).toBe("gempro:tqs-bfs-09");
    },
  );

  it.each<[string, [string, Parent, string][], Partial<ListItem>]>([
    ["an empty database", [], {}],
    ["another list", [["tqs-dp-09", { slug: "tqs-dp", title: "Tem Que Saber - DP" }, "9"]], {}],
    ["another item", [["tqs-bfs-08", BFS, "8"]], {}],
    ["no list name", [["tqs-bfs-09", BFS, "9"]], { list: null }],
    ["no item", [["tqs-bfs-09", BFS, "9"]], { item: null }],
    ["an item that is no number", [["tqs-bfs-09", BFS, "9"]], { item: "extra" }],
    ["a list of another site", [["tqs-bfs-09", { ...BFS, site: "vjudge" }, "9"]], {}],
    [
      "two problems of the number",
      [
        ["tqs-bfs-09", BFS, "9"],
        ["tqs-bfs-9", BFS, "9"],
      ],
      {},
    ],
    [
      "two lists of the title",
      [
        ["tqs-bfs-09", BFS, "9"],
        ["old-bfs-09", { slug: "old-bfs", title: "tem que saber: bfs" }, "9"],
      ],
      {},
    ],
    [
      "a contest of the same title",
      [
        ["tqs-bfs-09", BFS, "9"],
        ["bfs-c-a", { slug: "bfs-c", title: "Tem Que Saber BFS", kind: "contest" }, "A"],
      ],
      {},
    ],
  ])("known gempro id given an unknown or ambiguous item is null (%s)", async (_, rows, item) => {
    const db = await memoryDb();
    for (const [slug, of, idx] of rows) await problem(db, slug, of, idx);

    expect(await knownGemproId(db, { ...ITEM, ...item })).toBeNull();
  });

  it("known gempro id given no database file is null and creates nothing", async () => {
    const file = join(tempDir("lubu-known-"), "data", "lubu.db");

    expect(await lookupGemproId(file, ITEM)).toBeNull();
    expect(existsSync(join(file, ".."))).toBe(false);
  });

  it("known gempro id given a database file reads the id from it", async () => {
    const file = join(tempDir("lubu-known-"), "lubu.db");
    const db = openDatabase(file);
    await migrateToLatest(db);
    await problem(db, "tqs-bfs-09", BFS, "9");
    await db.destroy();

    expect(await lookupGemproId(file, ITEM)).toBe("gempro:tqs-bfs-09");
  });
});
