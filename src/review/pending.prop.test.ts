import fc from "fast-check";
import { describe, expect, it } from "vitest";
import type { LoggedAttempt } from "../ingest/attempt-log.ts";
import { pendingAttempts } from "./pending.ts";

const verdict = fc.constantFrom("AC", "WA", "TLE", "MLE", "RE", "CE", "PE", "UNKNOWN");

const attempt = fc.record({
  id: fc.integer({ min: 1, max: 50 }),
  at: fc.constantFrom("2026-12-01T00:00:00.000Z", "2026-12-02T00:00:00.000Z"),
  verdict,
  claimedVerdict: fc.option(verdict),
  note: fc.option(fc.constant("seen")),
  uncaptured: fc.boolean(),
});

const attempts = fc
  .uniqueArray(attempt, { selector: (a) => a.id, maxLength: 20 })
  .map((list) =>
    list.map(
      (a): LoggedAttempt => ({
        ...a,
        precision: "exact",
        problemId: "cf:2154B",
        origin: "submit",
        contestId: null,
        mode: null,
        failedTest: null,
        timeMs: null,
        memoryKb: null,
        message: null,
        externalId: null,
      }),
    ),
  );

describe("pending attempts properties", () => {
  it("pending attempts given a cause never report the attempt", () => {
    fc.assert(
      fc.property(attempts, fc.uniqueArray(fc.integer({ min: 1, max: 50 })), (list, ids) => {
        const caused = new Set(ids);

        const result = pendingAttempts(list, caused);

        expect(result.some((p) => caused.has(p.attempt.id))).toBe(false);
      }),
    );
  });

  it("pending attempts given any attempts report each at most once, oldest first", () => {
    fc.assert(
      fc.property(attempts, (list) => {
        const result = pendingAttempts(list, new Set());

        const keys = result.map((p) => [Date.parse(p.attempt.at), p.attempt.id] as const);
        expect(keys).toEqual([...keys].sort((a, b) => a[0] - b[0] || a[1] - b[1]));
        expect(new Set(keys.map((k) => k[1])).size).toBe(keys.length);
        expect(result.every((p) => p.reasons.length > 0)).toBe(true);
      }),
    );
  });
});
