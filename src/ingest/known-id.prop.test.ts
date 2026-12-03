import fc from "fast-check";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, memoryDb, SEED_STAMP, seedProblem } from "../../tests/fixtures/capture.ts";
import { knownGemproId } from "./known-id.ts";

afterEach(cleanup);

const SIZE = 30;

describe("known gempro id properties", () => {
  it("known gempro id given any item number with leading zeros finds only the problem of that number", async () => {
    const db = await memoryDb();
    await db
      .insertInto("contest")
      .values({
        id: "gempro:tqs-bfs",
        site: "gempro",
        name: "Tem Que Saber - BFS",
        kind: "list",
        created_at: SEED_STAMP,
        updated_at: SEED_STAMP,
      })
      .execute();
    for (let n = 1; n <= SIZE; n++) {
      await seedProblem(db, `gempro:tqs-bfs-${n}`, { contest: "gempro:tqs-bfs", idx: String(n) });
    }

    await fc.assert(
      fc.asyncProperty(
        fc.integer({ min: 0, max: SIZE * 3 }),
        fc.integer({ min: 0, max: 3 }),
        async (n, zeros) => {
          const item = "0".repeat(zeros) + String(n);

          const id = await knownGemproId(db, {
            id: `local:gempro-tem-que-saber-bfs-${item}`,
            list: "tem que saber - bfs",
            item,
          });

          expect(id).toBe(n >= 1 && n <= SIZE ? `gempro:tqs-bfs-${n}` : null);
        },
      ),
    );
  });
});
