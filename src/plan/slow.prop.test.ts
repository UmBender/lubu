import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { slowSolves } from "./slow.ts";

const START = Date.parse("2026-10-01T12:00:00.000Z");

describe("slow solves properties", () => {
  it("slow solves never marks more than a quarter of same rating peers", () => {
    fc.assert(
      fc.property(
        fc.array(fc.integer({ min: 1, max: 300 }), { minLength: 1, maxLength: 40 }),
        (minutes) => {
          const slow = slowSolves({
            participations: minutes.map((_, i) => ({
              id: i,
              mode: "live",
              startedAt: new Date(START).toISOString(),
            })),
            attempts: minutes.map((m, i) => ({
              problemId: `cf:${i}A`,
              participationId: i,
              verdict: "AC",
              submittedAt: new Date(START + m * 60_000).toISOString(),
              precision: "exact",
            })),
            ratings: new Map(minutes.map((_, i) => [`cf:${i}A`, 1500])),
          });
          expect(slow.size).toBeLessThanOrEqual(Math.floor(minutes.length / 4));
          for (const s of slow.values()) expect(s.minutes).toBeGreaterThan(s.thresholdMinutes);
        },
      ),
    );
  });
});
