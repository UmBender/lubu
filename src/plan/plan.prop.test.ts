import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { fixedClock } from "../core/clock.ts";
import { migrateToLatest, openDatabase } from "../store/db.ts";
import { loadTaxonomy } from "../taxonomy/load.ts";
import { generatePlan } from "./plan.ts";
import { DEFAULT_PLAN_SETTINGS } from "./types.ts";

const TAXONOMY = loadTaxonomy();

describe("generatePlan properties", () => {
  it("generating a plan twice with the same database and clock produces the exact same plan", async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.array(
          fc.record({
            contest: fc.integer({ min: 1900, max: 2050 }),
            idx: fc.constantFrom("A", "B", "C", "D"),
            rating: fc.constantFrom(1400, 1500, 1600, 1700, 1800, 1900),
            tag: fc.constantFrom("dp", "graphs", "greedy", "math"),
          }),
          { minLength: 1, maxLength: 8 },
        ),
        async (specs) => {
          const db = openDatabase(":memory:");
          try {
            await migrateToLatest(db);
            const now = "2026-11-01T00:00:00.000Z";
            const seen = new Set<string>();
            const unique = specs.filter((s) => {
              const code = `${s.contest}${s.idx}`;
              if (seen.has(code)) return false;
              seen.add(code);
              return true;
            });
            const firstContest = unique[0]!.contest;
            await db
              .insertInto("contest")
              .values({
                id: `cf:${firstContest}`,
                site: "cf",
                name: `Round ${firstContest}`,
                starts_at: "2026-11-10T14:35:00.000Z",
                created_at: now,
                updated_at: now,
              })
              .execute();
            await db
              .insertInto("participation")
              .values({
                contest_id: `cf:${firstContest}`,
                mode: "live",
                started_at: "2026-11-10T14:35:00.000Z",
                source: "cf-api",
                created_at: now,
              })
              .execute();
            await db
              .insertInto("catalog_problem")
              .values(
                unique.map((s) => ({
                  site: "cf",
                  code: `${s.contest}${s.idx}`,
                  contest_id: `cf:${s.contest}`,
                  idx: s.idx,
                  name: `Problem ${s.contest}${s.idx}`,
                  rating: s.rating,
                  solved_count: 2000,
                  category: null,
                  tags_json: JSON.stringify([s.tag]),
                  updated_at: now,
                })),
              )
              .execute();

            const clock = fixedClock(Date.parse("2026-11-27T12:00:00.000Z"));
            const a = await generatePlan({
              db,
              taxonomy: TAXONOMY,
              clock,
              settings: DEFAULT_PLAN_SETTINGS,
            });
            const b = await generatePlan({
              db,
              taxonomy: TAXONOMY,
              clock,
              settings: DEFAULT_PLAN_SETTINGS,
            });
            expect(a).toEqual(b);
          } finally {
            await db.destroy();
          }
        },
      ),
      { numRuns: 20 },
    );
  });
});
