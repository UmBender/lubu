import type { Kysely } from "kysely";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, memoryDb, SEED_STAMP, seedProblem } from "../../../tests/fixtures/capture.ts";
import type { Database } from "../../store/schema.ts";
import { formatContestTiming, loadContestTiming } from "./input.ts";

const START = Date.parse("2026-10-01T12:00:00.000Z");
const MINUTE = 60_000;

afterEach(cleanup);

async function seedContest(
  db: Kysely<Database>,
  id: string,
  mode: "live" | "virtual" | "practice",
  startedAt: string | null,
): Promise<number> {
  const site = id.slice(0, id.indexOf(":"));
  await db
    .insertInto("contest")
    .values({
      id,
      site,
      name: id,
      created_at: SEED_STAMP,
      updated_at: SEED_STAMP,
    })
    .onConflict((oc) => oc.doNothing())
    .execute();
  const row = await db
    .insertInto("participation")
    .values({
      contest_id: id,
      mode,
      started_at: startedAt,
      source: "test",
      created_at: SEED_STAMP,
    })
    .returning("id")
    .executeTakeFirstOrThrow();
  return row.id;
}

async function seedTimedAttempt(
  db: Kysely<Database>,
  input: {
    problemId: string;
    participationId: number | null;
    verdict: string;
    submittedAt: string | null;
    precision: "exact" | "day" | "upper-bound" | null;
    rating?: number;
    scale?: "cf-rating" | "atcoder-difficulty";
  },
): Promise<number> {
  await seedProblem(db, input.problemId);
  if (input.rating !== undefined) {
    await db
      .updateTable("problem")
      .set({
        difficulty: input.rating,
        difficulty_scale: input.scale ?? "cf-rating",
      })
      .where("id", "=", input.problemId)
      .execute();
  }
  const row = await db
    .insertInto("attempt")
    .values({
      problem_id: input.problemId,
      participation_id: input.participationId,
      origin: "submit",
      verdict: input.verdict,
      submitted_at: input.submittedAt,
      submitted_at_precision: input.precision,
      created_at: SEED_STAMP,
    })
    .returning("id")
    .executeTakeFirstOrThrow();
  return row.id;
}

describe("loadContestTiming", () => {
  it("eval context includes contest solve time and slow-solve threshold when available", async () => {
    // Arrange: 7 prior contests at rating 1400 with times 10..16 min, then target contest
    // solves A at 12 min and C at 60 min (48 min after A), giving p75 = 15 min across 8 peers.
    const db = await memoryDb();
    const minutes = [10, 11, 12, 13, 14, 15, 16];
    for (let i = 0; i < minutes.length; i += 1) {
      const m = minutes[i] as number;
      const pId = await seedContest(db, `cf:${i + 1}`, "live", new Date(START).toISOString());
      await seedTimedAttempt(db, {
        problemId: `cf:${i + 1}A`,
        participationId: pId,
        verdict: "AC",
        submittedAt: new Date(START + m * MINUTE).toISOString(),
        precision: "exact",
        rating: 1400,
      });
    }
    const targetP = await seedContest(
      db,
      "atcoder:abc489",
      "virtual",
      new Date(START).toISOString(),
    );
    await seedTimedAttempt(db, {
      problemId: "atcoder:abc489_a",
      participationId: targetP,
      verdict: "AC",
      submittedAt: new Date(START + 12 * MINUTE).toISOString(),
      precision: "exact",
    });
    const targetId = await seedTimedAttempt(db, {
      problemId: "atcoder:abc489_c",
      participationId: targetP,
      verdict: "AC",
      submittedAt: new Date(START + 60 * MINUTE).toISOString(),
      precision: "exact",
      rating: 1400,
    });

    // Act
    const timing = await loadContestTiming(db, targetId);

    // Assert
    expect(timing).toEqual({
      minutes: 48,
      from: "previous-ac",
      thresholdMinutes: 15,
      slow: true,
    });
  });

  it("eval context measures from start for the first AC and omits threshold without peers", async () => {
    // Arrange
    const db = await memoryDb();
    const pId = await seedContest(db, "cf:2100", "live", new Date(START).toISOString());
    const attemptId = await seedTimedAttempt(db, {
      problemId: "cf:2100A",
      participationId: pId,
      verdict: "AC",
      submittedAt: new Date(START + 14 * MINUTE).toISOString(),
      precision: "exact",
      rating: 1200,
    });

    // Act
    const timing = await loadContestTiming(db, attemptId);

    // Assert
    expect(timing).toEqual({
      minutes: 14,
      from: "start",
      thresholdMinutes: null,
      slow: null,
    });
  });

  it("eval context handles non-AC attempts in contests without attaching a solve threshold", async () => {
    // Arrange
    const db = await memoryDb();
    const pId = await seedContest(db, "cf:2101", "live", new Date(START).toISOString());
    await seedTimedAttempt(db, {
      problemId: "cf:2101A",
      participationId: pId,
      verdict: "AC",
      submittedAt: new Date(START + 10 * MINUTE).toISOString(),
      precision: "exact",
    });
    const waId = await seedTimedAttempt(db, {
      problemId: "cf:2101B",
      participationId: pId,
      verdict: "WA",
      submittedAt: new Date(START + 35 * MINUTE).toISOString(),
      precision: "exact",
      rating: 1400,
    });

    // Act
    const timing = await loadContestTiming(db, waId);

    // Assert
    expect(timing).toEqual({
      minutes: 25,
      from: "previous-ac",
      thresholdMinutes: null,
      slow: null,
    });
  });

  it("eval context omits contest timing for practice attempts or inexact timestamps", async () => {
    // Arrange
    const db = await memoryDb();
    const practiceP = await seedContest(db, "cf:2102", "practice", new Date(START).toISOString());
    const liveP = await seedContest(db, "cf:2103", "live", new Date(START).toISOString());
    const undatedP = await seedContest(db, "cf:2104", "live", null);
    const badStartP = await seedContest(db, "cf:2105", "live", "not-a-date");

    const standalone = await seedTimedAttempt(db, {
      problemId: "cf:2102A",
      participationId: null,
      verdict: "AC",
      submittedAt: new Date(START + 20 * MINUTE).toISOString(),
      precision: "exact",
    });
    const practice = await seedTimedAttempt(db, {
      problemId: "cf:2102B",
      participationId: practiceP,
      verdict: "AC",
      submittedAt: new Date(START + 20 * MINUTE).toISOString(),
      precision: "exact",
    });
    const dayPrecision = await seedTimedAttempt(db, {
      problemId: "cf:2103A",
      participationId: liveP,
      verdict: "AC",
      submittedAt: new Date(START + 20 * MINUTE).toISOString(),
      precision: "day",
    });
    const noDate = await seedTimedAttempt(db, {
      problemId: "cf:2103B",
      participationId: liveP,
      verdict: "AC",
      submittedAt: null,
      precision: null,
    });
    const badDate = await seedTimedAttempt(db, {
      problemId: "cf:2103C",
      participationId: liveP,
      verdict: "AC",
      submittedAt: "not-a-date",
      precision: "exact",
    });
    const noStart = await seedTimedAttempt(db, {
      problemId: "cf:2104A",
      participationId: undatedP,
      verdict: "AC",
      submittedAt: new Date(START + 20 * MINUTE).toISOString(),
      precision: "exact",
    });
    const badStart = await seedTimedAttempt(db, {
      problemId: "cf:2105A",
      participationId: badStartP,
      verdict: "AC",
      submittedAt: new Date(START + 20 * MINUTE).toISOString(),
      precision: "exact",
    });
    const beforeStart = await seedTimedAttempt(db, {
      problemId: "cf:2103D",
      participationId: liveP,
      verdict: "AC",
      submittedAt: new Date(START - 5 * MINUTE).toISOString(),
      precision: "exact",
    });

    // Act and Assert
    expect(await loadContestTiming(db, 9999)).toBeNull();
    expect(await loadContestTiming(db, standalone)).toBeNull();
    expect(await loadContestTiming(db, practice)).toBeNull();
    expect(await loadContestTiming(db, dayPrecision)).toBeNull();
    expect(await loadContestTiming(db, noDate)).toBeNull();
    expect(await loadContestTiming(db, badDate)).toBeNull();
    expect(await loadContestTiming(db, noStart)).toBeNull();
    expect(await loadContestTiming(db, badStart)).toBeNull();
    expect(await loadContestTiming(db, beforeStart)).toBeNull();
  });

  it("eval context handles repeated ACs and unrated problems cleanly", async () => {
    // Arrange
    const db = await memoryDb();
    const pId = await seedContest(db, "cf:2106", "live", new Date(START).toISOString());
    // An unrated earlier AC and an inexact earlier AC
    await seedTimedAttempt(db, {
      problemId: "cf:2106A",
      participationId: pId,
      verdict: "AC",
      submittedAt: new Date(START + 5 * MINUTE).toISOString(),
      precision: "exact",
    });
    await seedTimedAttempt(db, {
      problemId: "cf:2106A",
      participationId: pId,
      verdict: "AC",
      submittedAt: new Date(START + 8 * MINUTE).toISOString(),
      precision: "exact",
    });
    await seedTimedAttempt(db, {
      problemId: "cf:2106B",
      participationId: pId,
      verdict: "AC",
      submittedAt: new Date(START + 10 * MINUTE).toISOString(),
      precision: "upper-bound",
    });
    // Problem C solved at min 30 (25 min after A's first AC at min 5)
    const cId = await seedTimedAttempt(db, {
      problemId: "cf:2106C",
      participationId: pId,
      verdict: "AC",
      submittedAt: new Date(START + 30 * MINUTE).toISOString(),
      precision: "exact",
    });

    // Act
    const timing = await loadContestTiming(db, cId);

    // Assert
    expect(timing).toEqual({
      minutes: 25,
      from: "previous-ac",
      thresholdMinutes: null,
      slow: null,
    });
  });

  it("eval context picks up agent difficulty estimates for threshold lookup", async () => {
    // Arrange
    const db = await memoryDb();
    const run = await db
      .insertInto("agent_run")
      .values({
        agent: "agy",
        model: "fake",
        prompt_id: "estimate-difficulty",
        prompt_version: 1,
        input_sha256: "0".repeat(64),
        status: "ok",
        output_json: "{}",
        started_at: SEED_STAMP,
      })
      .returning("id")
      .executeTakeFirstOrThrow();
    const minutes = [10, 11, 12, 13, 14, 15, 16];
    for (let i = 0; i < minutes.length; i += 1) {
      const m = minutes[i] as number;
      const pId = await seedContest(db, `cf:${i + 1}`, "live", new Date(START).toISOString());
      await seedTimedAttempt(db, {
        problemId: `cf:${i + 1}A`,
        participationId: pId,
        verdict: "AC",
        submittedAt: new Date(START + m * MINUTE).toISOString(),
        precision: "exact",
        rating: 1400,
      });
    }
    const targetP = await seedContest(db, "local:t29", "virtual", new Date(START).toISOString());
    const targetId = await seedTimedAttempt(db, {
      problemId: "local:t29_a",
      participationId: targetP,
      verdict: "AC",
      submittedAt: new Date(START + 12 * MINUTE).toISOString(),
      precision: "exact",
    });
    await db
      .insertInto("difficulty_estimate")
      .values({
        problem_id: "local:t29_a",
        rating: 1400,
        confidence: 0.7,
        agent_run_id: run.id,
        created_at: SEED_STAMP,
      })
      .execute();

    // Act
    const timing = await loadContestTiming(db, targetId);

    // Assert
    expect(timing).toEqual({
      minutes: 12,
      from: "start",
      thresholdMinutes: 14,
      slow: false,
    });
  });

  it("eval context attaches stored peer and higher benchmarks when available", async () => {
    // Arrange
    const db = await memoryDb();
    const pId = await seedContest(db, "cf:2183", "live", new Date(START).toISOString());
    const attemptId = await seedTimedAttempt(db, {
      problemId: "cf:2183D2",
      participationId: pId,
      verdict: "AC",
      submittedAt: new Date(START + 35 * MINUTE).toISOString(),
      precision: "exact",
      rating: 2000,
    });
    await db
      .insertInto("contest_peer_benchmark")
      .values([
        {
          problem_id: "cf:2183D2",
          contest_id: "cf:2183",
          band: "higher",
          p25_minutes: 8,
          median_minutes: 11,
          p75_minutes: 16,
          sample_size: 65,
          rating_low: 2100,
          rating_high: 2300,
          source: "cf-api",
          fetched_at: SEED_STAMP,
        },
        {
          problem_id: "cf:2183D2",
          contest_id: "cf:2183",
          band: "peer",
          p25_minutes: 12,
          median_minutes: 18,
          p75_minutes: 27,
          sample_size: 140,
          rating_low: 1800,
          rating_high: 2000,
          source: "cf-api",
          fetched_at: SEED_STAMP,
        },
      ])
      .execute();

    // Act
    const timing = await loadContestTiming(db, attemptId);

    // Assert: peer band ordered before higher band
    expect(timing).toEqual({
      minutes: 35,
      from: "start",
      thresholdMinutes: null,
      slow: null,
      peerBenchmarks: [
        {
          band: "peer",
          p25Minutes: 12,
          medianMinutes: 18,
          p75Minutes: 27,
          sampleSize: 140,
          ratingLow: 1800,
          ratingHigh: 2000,
        },
        {
          band: "higher",
          p25Minutes: 8,
          medianMinutes: 11,
          p75Minutes: 16,
          sampleSize: 65,
          ratingLow: 2100,
          ratingHigh: 2300,
        },
      ],
    });
  });
});

describe("formatContestTiming", () => {
  it("formatContestTiming formats start, previous-ac, fast threshold and slow threshold", () => {
    expect(
      formatContestTiming({ minutes: 14, from: "start", thresholdMinutes: null, slow: null }),
    ).toBe("time: 14 min (from start)");
    expect(
      formatContestTiming({
        minutes: 48,
        from: "previous-ac",
        thresholdMinutes: null,
        slow: null,
      }),
    ).toBe("time: 48 min (from previous AC)");
    expect(
      formatContestTiming({
        minutes: 12,
        from: "start",
        thresholdMinutes: 15,
        slow: false,
      }),
    ).toBe("time: 12 min (from start; own p75 15 min)");
    expect(
      formatContestTiming({
        minutes: 48,
        from: "previous-ac",
        thresholdMinutes: 15,
        slow: true,
      }),
    ).toBe("time: 48 min (from previous AC; slow, own p75 15 min)");
  });

  it("formatContestTiming appends peer and higher benchmark line when present", () => {
    expect(
      formatContestTiming({
        minutes: 35,
        from: "previous-ac",
        thresholdMinutes: 20,
        slow: true,
        peerBenchmarks: [
          {
            band: "peer",
            p25Minutes: 12,
            medianMinutes: 18,
            p75Minutes: 27,
            sampleSize: 140,
            ratingLow: 1800,
            ratingHigh: 2000,
          },
          {
            band: "higher",
            p25Minutes: 8,
            medianMinutes: 11,
            p75Minutes: 16,
            sampleSize: 65,
            ratingLow: 2100,
            ratingHigh: 2300,
          },
        ],
      }),
    ).toBe(
      "time: 35 min (from previous AC; slow, own p75 20 min)\n" +
        "benchmarks: peers (1900±100): med 18m / p75 27m (n=140); higher (2100–2300): med 11m / p75 16m (n=65)",
    );
    expect(
      formatContestTiming({
        minutes: 20,
        from: "start",
        thresholdMinutes: null,
        slow: null,
        peerBenchmarks: [
          {
            band: "peer",
            p25Minutes: 10,
            medianMinutes: 15,
            p75Minutes: 22,
            sampleSize: 12,
            ratingLow: 1800,
            ratingHigh: 1999,
          },
        ],
      }),
    ).toBe("time: 20 min (from start)\nbenchmarks: peers (1800–1999): med 15m / p75 22m (n=12)");
  });
});
