import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { CF_SITE_URL } from "../judges/codeforces.ts";
import {
  reviewCandidates,
  type ReviewAttemptFact,
  type ReviewProblemFact,
  type ReviewRecallFact,
} from "./candidates.ts";

const DAY_MS = 86_400_000;
const BASE_MS = Date.parse("2025-01-01T00:00:00.000Z");
const atDay = (day: number) => new Date(BASE_MS + day * DAY_MS).toISOString();

type HistoryEvent =
  { kind: "ac"; day: number } | { kind: "recall"; day: number; result: "remembered" | "forgot" };

const historyEventArb: fc.Arbitrary<HistoryEvent> = fc.oneof(
  fc.record({ kind: fc.constant("ac" as const), day: fc.integer({ min: 0, max: 400 }) }),
  fc.record({
    kind: fc.constant("recall" as const),
    day: fc.integer({ min: -5, max: 400 }),
    result: fc.constantFrom("remembered" as const, "forgot" as const),
  }),
);

function buildSingleProblemInput(events: readonly HistoryEvent[]): {
  problems: ReviewProblemFact[];
  attempts: ReviewAttemptFact[];
  recalls: ReviewRecallFact[];
  lastDay: number;
  nextRecallId: number;
} {
  const problemId = "cf:500A";
  const problems: ReviewProblemFact[] = [
    {
      id: problemId,
      site: "cf",
      code: "500A",
      name: "Task A",
      url: `${CF_SITE_URL}/contest/500/problem/A`,
      difficulty: 1900,
      difficultyScale: "cf-rating",
    },
  ];
  const attempts: ReviewAttemptFact[] = [
    { id: 1, problemId, verdict: "WA", submittedAt: atDay(-1), precision: "exact" },
    { id: 2, problemId, verdict: "AC", submittedAt: atDay(0), precision: "exact" },
  ];
  const recalls: ReviewRecallFact[] = [];
  let nextAttemptId = 3;
  let nextRecallId = 1;
  let lastDay = 0;

  for (const e of events) {
    if (e.day > lastDay) lastDay = e.day;
    if (e.kind === "ac") {
      attempts.push({
        id: nextAttemptId++,
        problemId,
        verdict: "AC",
        submittedAt: atDay(e.day),
        precision: "exact",
      });
    } else {
      recalls.push({
        id: nextRecallId++,
        problemId,
        result: e.result,
        createdAt: atDay(e.day),
      });
    }
  }
  return { problems, attempts, recalls, lastDay, nextRecallId };
}

function permute<T>(items: readonly T[], keys: readonly number[]): T[] {
  return items
    .map((item, i) => ({ item, key: keys[i % keys.length] ?? 0, i }))
    .sort((a, b) => (a.key !== b.key ? a.key - b.key : a.i - b.i))
    .map((x) => x.item);
}

describe("reviewCandidates properties", () => {
  it("remembered recall never moves the review due date earlier", () => {
    fc.assert(
      fc.property(
        fc.array(historyEventArb, { maxLength: 8 }),
        fc.integer({ min: 0, max: 300 }),
        (events, deltaDays) => {
          const { problems, attempts, recalls, lastDay, nextRecallId } =
            buildSingleProblemInput(events);
          const recallDay = lastDay + deltaDays;
          const farFutureMs = BASE_MS + (recallDay + 1000) * DAY_MS;

          const before = reviewCandidates({
            problems,
            attempts,
            completedReviewAttemptIds: new Set(),
            recalls,
            csesRatings: new Map(),
            agentEstimates: new Map(),
            slowSolves: new Map(),
            practiceEstimate: 1800,
            nowMs: farFutureMs,
          });
          const after = reviewCandidates({
            problems,
            attempts,
            completedReviewAttemptIds: new Set(),
            recalls: [
              ...recalls,
              {
                id: nextRecallId,
                problemId: "cf:500A",
                result: "remembered",
                createdAt: atDay(recallDay),
              },
            ],
            csesRatings: new Map(),
            agentEstimates: new Map(),
            slowSolves: new Map(),
            practiceEstimate: 1800,
            nowMs: farFutureMs,
          });

          const beforeDue = before[0] === undefined ? Infinity : Date.parse(before[0].dueAt);
          const afterDue = after[0] === undefined ? Infinity : Date.parse(after[0].dueAt);
          expect(afterDue).toBeGreaterThanOrEqual(beforeDue);
          if (beforeDue < Infinity) expect(afterDue).toBeGreaterThan(beforeDue);
        },
      ),
    );
  });

  it("forgot recall never leaves a qualified problem out of the review queue", () => {
    fc.assert(
      fc.property(
        fc.array(historyEventArb, { maxLength: 8 }),
        fc.integer({ min: 0, max: 300 }),
        (events, deltaDays) => {
          const { problems, attempts, recalls, lastDay, nextRecallId } =
            buildSingleProblemInput(events);
          const forgotDay = lastDay + deltaDays;
          const allRecalls: ReviewRecallFact[] = [
            ...recalls,
            {
              id: nextRecallId,
              problemId: "cf:500A",
              result: "forgot",
              createdAt: atDay(forgotDay),
            },
          ];

          const beforeDue = reviewCandidates({
            problems,
            attempts,
            completedReviewAttemptIds: new Set(),
            recalls: allRecalls,
            csesRatings: new Map(),
            agentEstimates: new Map(),
            slowSolves: new Map(),
            practiceEstimate: 1800,
            nowMs: BASE_MS + (forgotDay + 6) * DAY_MS,
          });
          const atDue = reviewCandidates({
            problems,
            attempts,
            completedReviewAttemptIds: new Set(),
            recalls: allRecalls,
            csesRatings: new Map(),
            agentEstimates: new Map(),
            slowSolves: new Map(),
            practiceEstimate: 1800,
            nowMs: BASE_MS + (forgotDay + 7) * DAY_MS,
          });

          expect(beforeDue).toEqual([]);
          expect(atDue).toHaveLength(1);
          expect(atDue[0]).toMatchObject({
            problemId: "cf:500A",
            stage: 0,
            intervalDays: 7,
            dueAt: atDay(forgotDay + 7),
            lastRecall: { result: "forgot", at: atDay(forgotDay) },
          });
        },
      ),
    );
  });

  it("review candidates do not depend on the input order of problems, attempts, or recalls", () => {
    fc.assert(
      fc.property(
        fc.array(fc.array(historyEventArb, { maxLength: 6 }), { minLength: 1, maxLength: 4 }),
        fc.integer({ min: 0, max: 600 }),
        fc.array(fc.integer({ min: 0, max: 1000 }), { minLength: 1, maxLength: 40 }),
        fc.array(fc.integer({ min: 0, max: 1000 }), { minLength: 1, maxLength: 40 }),
        fc.array(fc.integer({ min: 0, max: 1000 }), { minLength: 1, maxLength: 40 }),
        (problemHistories, nowDay, pKeys, aKeys, rKeys) => {
          const problems: ReviewProblemFact[] = [];
          const attempts: ReviewAttemptFact[] = [];
          const recalls: ReviewRecallFact[] = [];
          let nextAttemptId = 1;
          let nextRecallId = 1;

          problemHistories.forEach((events, idx) => {
            const code = `${500 + idx}A`;
            const problemId = `cf:${code}`;
            problems.push({
              id: problemId,
              site: "cf",
              code,
              name: `P ${code}`,
              url: `${CF_SITE_URL}/contest/${500 + idx}/problem/A`,
              difficulty: 1800 + idx * 100,
              difficultyScale: "cf-rating",
            });
            attempts.push(
              {
                id: nextAttemptId++,
                problemId,
                verdict: "WA",
                submittedAt: atDay(-1),
                precision: "exact",
              },
              {
                id: nextAttemptId++,
                problemId,
                verdict: "AC",
                submittedAt: atDay(0),
                precision: "exact",
              },
            );
            for (const e of events) {
              if (e.kind === "ac") {
                attempts.push({
                  id: nextAttemptId++,
                  problemId,
                  verdict: "AC",
                  submittedAt: atDay(e.day),
                  precision: "exact",
                });
              } else {
                recalls.push({
                  id: nextRecallId++,
                  problemId,
                  result: e.result,
                  createdAt: atDay(e.day),
                });
              }
            }
          });

          const nowMs = BASE_MS + nowDay * DAY_MS;
          const original = reviewCandidates({
            problems,
            attempts,
            completedReviewAttemptIds: new Set(),
            recalls,
            csesRatings: new Map(),
            agentEstimates: new Map(),
            slowSolves: new Map(),
            practiceEstimate: 1800,
            nowMs,
          });
          const shuffled = reviewCandidates({
            problems: permute(problems, pKeys),
            attempts: permute(attempts, aKeys),
            completedReviewAttemptIds: new Set(),
            recalls: permute(recalls, rKeys),
            csesRatings: new Map(),
            agentEstimates: new Map(),
            slowSolves: new Map(),
            practiceEstimate: 1800,
            nowMs,
          });

          expect(shuffled).toEqual(original);
        },
      ),
    );
  });
});
