import fc from "fast-check";
import { afterEach, describe, expect, it } from "vitest";
import {
  attemptRows,
  cleanup,
  memoryDb,
  seedAttempt,
  seedProblem,
} from "../../tests/fixtures/capture.ts";
import {
  compatibleVerdicts,
  matchSubmissions,
  reconcileSubmissions,
  type JudgeSubmission,
} from "./reconcile.ts";

afterEach(cleanup);

const T0 = Date.parse("2026-12-03T12:00:00.000Z");
const minute = (m: number) => new Date(T0 + m * 60_000).toISOString();

const verdict = fc.constantFrom("AC", "WA", "TLE", "UNKNOWN" as const);
const problem = fc.constantFrom("cf:1A", "cf:2A");

const submissions = fc.uniqueArray(
  fc.record({
    externalId: fc.integer({ min: 1, max: 12 }).map(String),
    problemId: problem,
    verdict,
    at: fc.integer({ min: -90, max: 90 }),
  }),
  { selector: (s) => s.externalId, maxLength: 6 },
);

const locals = fc.array(
  fc.record({
    problem,
    verdict,
    at: fc.integer({ min: -90, max: 90 }),
    origin: fc.constantFrom("submit", "commit" as const),
    externalId: fc.option(fc.integer({ min: 1, max: 12 }).map(String), { nil: null }),
  }),
  { maxLength: 6 },
);

const options = (since: number) => ({
  origin: "cf-api" as const,
  captureSince: minute(since),
  now: minute(200),
});

describe("reconciliation properties", () => {
  it("matching links each submission and local attempt at most once within the rules", () => {
    fc.assert(
      fc.property(submissions, locals, (subs, mine) => {
        const timed = subs.map((s) => ({ ...s, submittedAt: minute(s.at) }));
        const rows = mine.map((l, i) => ({
          id: i + 1,
          problemId: l.problem,
          verdict: l.verdict,
          submittedAt: minute(l.at),
          precision: "exact",
        }));

        const { links } = matchSubmissions(timed, rows);
        const reversed = matchSubmissions([...timed].reverse(), [...rows].reverse());

        expect(new Set(links.values()).size).toBe(links.size);
        expect(reversed.links).toEqual(links);
        for (const [externalId, id] of links) {
          const s = subs.find((x) => x.externalId === externalId);
          const l = mine[id - 1];
          expect(l?.problem).toBe(s?.problemId);
          expect(compatibleVerdicts(l?.verdict ?? "", s?.verdict ?? "")).toBe(true);
          expect(Math.abs((l?.at ?? 0) - (s?.at ?? 0))).toBeLessThanOrEqual(10);
        }
      }),
    );
  });

  it("reconciling twice never duplicates unlinks or changes anything", async () => {
    await fc.assert(
      fc.asyncProperty(
        submissions,
        locals,
        fc.integer({ min: -90, max: 90 }),
        async (subs, mine, since) => {
          const db = await memoryDb();
          try {
            await seedProblem(db, "cf:1A");
            await seedProblem(db, "cf:2A");
            const used = new Set<string>();
            for (const l of mine) {
              const externalId =
                l.externalId !== null && !used.has(l.externalId) ? l.externalId : null;
              if (externalId !== null) used.add(externalId);
              await seedAttempt(db, {
                problem: l.problem,
                verdict: l.verdict,
                at: minute(l.at),
                origin: l.origin,
                precision: l.origin === "commit" ? "day" : "exact",
                externalId,
              });
            }
            const judge: JudgeSubmission[] = subs.map((s) => ({
              problemId: s.problemId,
              participationId: null,
              origin: "cf-api",
              mapped: { verdict: s.verdict, message: null },
              submittedAt: minute(s.at),
              language: "C++",
              failedTest: null,
              timeMs: 1,
              memoryKb: 1,
              externalId: s.externalId,
            }));

            await reconcileSubmissions(db, judge, options(since));
            const first = await attemptRows(db);
            const second = await reconcileSubmissions(db, judge, options(since));

            expect(second).toMatchObject({ added: 0, linked: 0, uncaptured: 0 });
            expect(await attemptRows(db)).toEqual(first);
            // Every submission is in exactly one attempt; every local one survives.
            for (const s of subs) {
              expect(first.filter((a) => a.external_id === s.externalId)).toHaveLength(1);
            }
            expect(first.filter((a) => a.origin !== "cf-api")).toHaveLength(mine.length);
          } finally {
            await cleanup();
          }
        },
      ),
      { numRuns: 50 },
    );
  });
});
