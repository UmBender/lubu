import { afterEach, describe, expect, it } from "vitest";
import { attemptRows, cleanup, memoryDb, seedAttempt } from "../../tests/fixtures/capture.ts";
import {
  compatibleVerdicts,
  matchSubmissions,
  reconcileSubmissions,
  type JudgeSubmission,
  type MatchLocal,
  type MatchSubmission,
} from "./reconcile.ts";

afterEach(cleanup);

const T0 = Date.parse("2026-12-03T12:00:00.000Z");
const minute = (m: number) => new Date(T0 + m * 60_000).toISOString();

function sub(externalId: string, verdict: string, m: number, problemId = "cf:1A"): MatchSubmission {
  return { externalId, problemId, verdict, submittedAt: minute(m) };
}

function local(
  id: number,
  verdict: string,
  m: number,
  extra: Partial<MatchLocal> = {},
): MatchLocal {
  return {
    id,
    problemId: "cf:1A",
    verdict,
    submittedAt: minute(m),
    precision: "exact",
    ...extra,
  };
}

const links = (subs: MatchSubmission[], locals: MatchLocal[]) =>
  Object.fromEntries(matchSubmissions(subs, locals).links);

describe("submission matching", () => {
  it.each<[string, string, boolean]>([
    ["AC", "AC", true],
    ["WA", "TLE", true],
    ["CE", "RE", true],
    ["UNKNOWN", "AC", true],
    ["WA", "UNKNOWN", true],
    ["AC", "WA", false],
    ["TLE", "AC", false],
  ])("verdicts %s and %s compatible is %s", (a, b, expected) => {
    expect(compatibleVerdicts(a, b)).toBe(expected);
  });

  it("single candidate within ten minutes is linked", () => {
    expect(links([sub("s", "WA", 0)], [local(1, "WA", 10)])).toEqual({ s: 1 });
  });

  it("candidate further than ten minutes of another problem or verdict is not linked", () => {
    expect(
      links(
        [sub("s", "WA", 0)],
        [local(1, "WA", 11), local(2, "WA", 1, { problemId: "cf:2A" }), local(3, "AC", 1)],
      ),
    ).toEqual({});
  });

  it("candidate with the same verdict comes before a merely compatible one", () => {
    expect(links([sub("s", "WA", 0)], [local(1, "TLE", 1), local(2, "WA", 8)])).toEqual({ s: 2 });
  });

  it("two equal candidates are ambiguous and nothing is linked", () => {
    const result = matchSubmissions(
      [sub("s", "WA", 0), sub("t", "WA", 6)],
      [local(1, "WA", 1), local(2, "WA", 7)],
    );

    expect(result.links.size).toBe(0);
    expect(result.ambiguous).toEqual(["s", "t"]);
  });

  it("a link frees the next submission from an ambiguity", () => {
    expect(
      links([sub("s", "WA", 0), sub("t", "WA", 8)], [local(1, "WA", 0), local(2, "WA", 12)]),
    ).toEqual({ s: 1, t: 2 });
  });

  it("the closest of two submissions takes the only local attempt", () => {
    expect(links([sub("s", "WA", 0), sub("t", "WA", 5)], [local(1, "WA", 6)])).toEqual({ t: 1 });
  });

  it("a commit attempt of the same day takes an accepted submission", () => {
    const commit = local(1, "AC", 30, { precision: "day" });

    expect(links([sub("s", "AC", 0)], [commit])).toEqual({ s: 1 });
    expect(links([sub("s", "WA", 0)], [commit])).toEqual({});
    expect(links([sub("s", "AC", 3 * 24 * 60)], [commit])).toEqual({});
  });

  it("a timed candidate comes before a commit of the day", () => {
    expect(
      links([sub("s", "AC", 0)], [local(1, "AC", 0, { precision: "day" }), local(2, "AC", 1)]),
    ).toEqual({ s: 2 });
  });

  it("an undated or upper bound attempt is never a candidate", () => {
    expect(
      links(
        [sub("s", "AC", 0)],
        [local(1, "AC", 0, { precision: "upper-bound" }), local(2, "AC", 0, { submittedAt: null })],
      ),
    ).toEqual({});
  });
});

function judge(externalId: string, verdict: JudgeSubmission["mapped"]["verdict"], m: number) {
  return {
    problemId: "cf:1A",
    participationId: null,
    origin: "cf-api" as const,
    mapped: { verdict, message: verdict === "UNKNOWN" ? "SKIPPED" : null },
    submittedAt: minute(m),
    language: "C++23",
    failedTest: verdict === "AC" ? null : 4,
    timeMs: 31,
    memoryKb: 100,
    externalId,
  };
}

const OPTIONS = { origin: "cf-api" as const, captureSince: minute(-60), now: minute(100) };

describe("reconciliation", () => {
  it("linked attempt takes the judge verdict and keeps what I wrote", async () => {
    const db = await memoryDb();
    const id = await seedAttempt(db, { problem: "cf:1A", verdict: "WA", at: minute(1) });
    await db
      .updateTable("attempt")
      .set({ failed_test: 2, note: "mine" })
      .where("id", "=", id)
      .execute();

    const result = await reconcileSubmissions(db, [judge("7", "TLE", 0)], OPTIONS);

    expect(result).toMatchObject({ added: 0, linked: 1 });
    expect(result.warnings.join("\n")).toContain(`#${id}`);
    expect(await attemptRows(db)).toMatchObject([
      {
        id,
        origin: "submit",
        verdict: "TLE",
        claimed_verdict: "WA",
        verified_at: minute(100),
        external_id: "7",
        failed_test: 2,
        time_ms: 31,
        memory_kb: 100,
        language: "C++23",
        note: "mine",
        submitted_at: minute(1),
        verdict_presumed: 0,
      },
    ]);
  });

  it("unknown judge verdict keeps mine and records the message", async () => {
    const db = await memoryDb();
    await seedAttempt(db, { problem: "cf:1A", verdict: "WA", at: minute(0) });

    await reconcileSubmissions(db, [judge("7", "UNKNOWN", 0)], OPTIONS);

    expect(await attemptRows(db)).toMatchObject([
      { verdict: "WA", claimed_verdict: "WA", message: "SKIPPED", external_id: "7" },
    ]);
  });

  it("submission id wins over time and warns about another problem", async () => {
    const db = await memoryDb();
    const id = await seedAttempt(db, {
      problem: "cf:2A",
      verdict: "WA",
      at: minute(500),
      externalId: "7",
    });

    const result = await reconcileSubmissions(db, [judge("7", "WA", 0)], OPTIONS);

    expect(result).toMatchObject({ added: 0, linked: 1 });
    expect(result.warnings.join("\n")).toContain("cf:1A");
    expect(await attemptRows(db)).toMatchObject([
      { id, problem_id: "cf:2A", verified_at: minute(100) },
    ]);
  });

  it("submission before the capture date is history and after it is uncaptured", async () => {
    const db = await memoryDb();
    await seedAttempt(db, { problem: "cf:1A", origin: "comp", precision: "upper-bound" });

    const result = await reconcileSubmissions(
      db,
      [judge("1", "WA", -120), judge("2", "WA", -30)],
      OPTIONS,
    );

    expect(result).toMatchObject({ added: 2, uncaptured: 1, linked: 0 });
    expect((await attemptRows(db)).slice(1).map((a) => [a.external_id, a.uncaptured])).toEqual([
      ["1", 0],
      ["2", 1],
    ]);
  });

  it("without a capture date nothing is marked uncaptured", async () => {
    const db = await memoryDb();
    await seedAttempt(db, { problem: "cf:1A", origin: "comp" });

    const result = await reconcileSubmissions(db, [judge("1", "WA", 0)], {
      ...OPTIONS,
      captureSince: null,
    });

    expect(result).toMatchObject({ added: 1, uncaptured: 0 });
  });

  it("ambiguous submissions are added and reported", async () => {
    const db = await memoryDb();
    await seedAttempt(db, { problem: "cf:1A", verdict: "WA", at: minute(1) });
    await seedAttempt(db, { problem: "cf:1A", verdict: "WA", at: minute(2) });

    const result = await reconcileSubmissions(db, [judge("7", "WA", 0)], OPTIONS);

    expect(result).toMatchObject({ added: 1, linked: 0 });
    expect(result.warnings.join("\n")).toContain("--submission");
  });

  it("uncaptured attempt is merged into a local one recorded later", async () => {
    const db = await memoryDb();
    await seedAttempt(db, { problem: "cf:1A", origin: "comp" });
    await reconcileSubmissions(db, [judge("7", "AC", 0)], OPTIONS);
    const api = (await attemptRows(db)).at(-1)?.id ?? 0;
    await db
      .insertInto("plan_item")
      .values({
        kind: "review",
        problem_id: "cf:1A",
        reason: "r",
        status: "done",
        generator_version: 1,
        created_at: minute(0),
        completed_at: minute(0),
        completed_by_attempt_id: api,
      })
      .execute();
    const mine = await seedAttempt(db, { problem: "cf:1A", verdict: "AC", at: minute(2) });

    const result = await reconcileSubmissions(db, [judge("7", "AC", 0)], OPTIONS);

    expect(result).toMatchObject({ added: 0, linked: 1 });
    expect((await attemptRows(db)).map((a) => a.id)).not.toContain(api);
    expect(
      await db.selectFrom("plan_item").select("completed_by_attempt_id").executeTakeFirst(),
    ).toEqual({ completed_by_attempt_id: mine });
  });

  it("history attempt is never merged", async () => {
    const db = await memoryDb();
    await seedAttempt(db, { problem: "cf:1A", origin: "cf-api", externalId: "7", at: minute(0) });
    await seedAttempt(db, { problem: "cf:1A", verdict: "AC", at: minute(1) });

    const result = await reconcileSubmissions(db, [judge("7", "AC", 0)], OPTIONS);

    expect(result).toMatchObject({ added: 0, linked: 0 });
    expect(await attemptRows(db)).toHaveLength(2);
  });

  it("the same submission twice in one answer counts once", async () => {
    const db = await memoryDb();
    await seedAttempt(db, { problem: "cf:1A", origin: "comp" });

    const result = await reconcileSubmissions(
      db,
      [judge("7", "AC", 0), judge("7", "AC", 0)],
      OPTIONS,
    );

    expect(result.added).toBe(1);
  });
});
