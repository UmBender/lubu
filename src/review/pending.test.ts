import type { Kysely } from "kysely";
import { afterEach, describe, expect, it } from "vitest";
import {
  CF_CONTEST_URL,
  CF_PROBLEM_URL,
  cleanup,
  memoryDb,
  seedAttempt,
  seedCause,
  seedProblem,
  type SeedAttempt,
} from "../../tests/fixtures/capture.ts";
import type { LoggedAttempt } from "../ingest/attempt-log.ts";
import type { Database } from "../store/schema.ts";
import {
  findFixTargets,
  pendingAttempts,
  pendingInScope,
  pendingReasons,
  reviewScope,
  scopeAttempts,
} from "./pending.ts";

afterEach(cleanup);

async function contest(db: Kysely<Database>, id: string): Promise<void> {
  await db
    .insertInto("contest")
    .values({
      id,
      site: id.slice(0, id.indexOf(":")),
      name: id,
      created_at: "2026-11-01T00:00:00.000Z",
      updated_at: "2026-11-01T00:00:00.000Z",
    })
    .onConflict((oc) => oc.doNothing())
    .execute();
}

async function participation(
  db: Kysely<Database>,
  contestId: string,
  seed: { mode?: string; startedAt?: string | null; capturedAt?: string | null } = {},
): Promise<number> {
  await contest(db, contestId);
  const row = await db
    .insertInto("participation")
    .values({
      contest_id: contestId,
      mode: seed.mode ?? "live",
      started_at: seed.startedAt ?? null,
      captured_start_at: seed.capturedAt ?? null,
      // Stopped: the schema allows a single open participation.
      captured_end_at: seed.capturedAt ?? null,
      source: "test",
      created_at: "2026-11-01T00:00:00.000Z",
    })
    .returning("id")
    .executeTakeFirstOrThrow();
  return row.id;
}

/** An attempt of `seed` inside participation `id`. */
async function inside(db: Kysely<Database>, id: number, seed: SeedAttempt): Promise<number> {
  const attempt = await seedAttempt(db, seed);
  await db.updateTable("attempt").set({ participation_id: id }).where("id", "=", attempt).execute();
  return attempt;
}

const ids = (attempts: readonly LoggedAttempt[]) => attempts.map((a) => a.id).sort((a, b) => a - b);

async function scopeIds(db: Kysely<Database>, target?: string): Promise<number[]> {
  const scope = await reviewScope(db, target);
  if (scope === null) throw new Error("no scope");
  return ids(await scopeAttempts(db, scope));
}

function logged(fields: Partial<LoggedAttempt> & { id: number }): LoggedAttempt {
  return {
    at: "2026-12-01T12:00:00.000Z",
    precision: "exact",
    verdict: "WA",
    claimedVerdict: null,
    problemId: "cf:2154B",
    origin: "submit",
    contestId: null,
    mode: null,
    failedTest: null,
    timeMs: null,
    memoryKb: null,
    message: null,
    note: null,
    externalId: null,
    uncaptured: false,
    ...fields,
  };
}

describe("review scope", () => {
  it("review scope given no target takes the most recent live or virtual participation", async () => {
    // Arrange
    const db = await memoryDb();
    const old = await participation(db, "cf:1", { startedAt: "2026-10-01T10:00:00.000Z" });
    const recent = await participation(db, "cf:2", {
      mode: "virtual",
      startedAt: "2026-11-01T10:00:00Z",
    });
    const practice = await participation(db, "cf:3", {
      mode: "practice",
      startedAt: "2026-12-01T10:00:00.000Z",
    });
    await inside(db, old, { problem: "cf:1A", verdict: "WA" });
    const wanted = await inside(db, recent, { problem: "cf:2A", verdict: "WA" });
    await inside(db, practice, { problem: "cf:3A", verdict: "WA" });

    // Act
    const scope = await reviewScope(db);
    const attempts = await scopeIds(db);

    // Assert
    expect(scope).toEqual({
      kind: "latest",
      contestId: "cf:2",
      mode: "virtual",
      startedAt: "2026-11-01T10:00:00Z",
      participationId: recent,
    });
    expect(attempts).toEqual([wanted]);
  });

  it("review scope given equal or missing start dates falls back to the captured start and the id", async () => {
    // Arrange
    const db = await memoryDb();
    await participation(db, "cf:1", { startedAt: "2026-10-01T10:00:00.000Z" });
    await participation(db, "cf:2", { capturedAt: "2026-11-01T10:00:00.000Z" });
    const last = await participation(db, "cf:3", { capturedAt: "2026-11-01T10:00:00.000Z" });
    await participation(db, "cf:4");

    // Act
    const scope = await reviewScope(db);

    // Assert
    expect(scope).toMatchObject({ contestId: "cf:3", participationId: last });
  });

  it("review scope given only undated participations takes the highest id", async () => {
    const db = await memoryDb();
    await participation(db, "cf:1");
    await participation(db, "cf:2");

    expect(await reviewScope(db)).toMatchObject({ contestId: "cf:2", startedAt: null });
  });

  it("review scope given no live or virtual participation is null", async () => {
    const db = await memoryDb();
    await participation(db, "cf:1", { mode: "practice" });

    expect(await reviewScope(db)).toBeNull();
  });

  it("review scope given a contest takes every participation in it", async () => {
    // Arrange
    const db = await memoryDb();
    const live = await participation(db, "cf:2154");
    const practice = await participation(db, "cf:2154", { mode: "practice" });
    const other = await participation(db, "cf:9");
    const first = await inside(db, live, { problem: "cf:2154A", verdict: "WA" });
    const second = await inside(db, practice, { problem: "cf:2154B", verdict: "WA" });
    await inside(db, other, { problem: "cf:9A", verdict: "WA" });
    await seedAttempt(db, { problem: "cf:2154A", verdict: "WA" });

    for (const target of ["cf:2154", "2154", CF_CONTEST_URL]) {
      // Act
      const scope = await reviewScope(db, target);
      const attempts = await scopeIds(db, target);

      // Assert
      expect(scope, target).toEqual({
        kind: "contest",
        contestId: "cf:2154",
        participationIds: [live, practice],
      });
      expect(attempts, target).toEqual([first, second]);
    }
  });

  it("review scope given a contest name finds the free-named contest", async () => {
    const db = await memoryDb();
    await contest(db, "local:treino-de-sabado");

    expect(await reviewScope(db, "treino de sabado")).toEqual({
      kind: "contest",
      contestId: "local:treino-de-sabado",
      participationIds: [],
    });
  });

  it("review scope given a problem takes all its attempts", async () => {
    // Arrange
    const db = await memoryDb();
    const live = await participation(db, "cf:2154");
    const first = await inside(db, live, { problem: "cf:2154B", verdict: "WA" });
    const second = await seedAttempt(db, { problem: "cf:2154B" });
    await seedAttempt(db, { problem: "cf:2154A" });

    for (const target of ["cf:2154B", "cf:2154b", "2154B", CF_PROBLEM_URL]) {
      // Act and Assert
      expect(await reviewScope(db, target), target).toEqual({
        kind: "problem",
        problemId: "cf:2154B",
      });
      expect(await scopeIds(db, target), target).toEqual([first, second]);
    }
  });

  it("review scope given an old id follows the alias", async () => {
    // Arrange
    const db = await memoryDb();
    const attempt = await seedAttempt(db, { problem: "cf:2154B", verdict: "WA" });
    await db
      .insertInto("problem_alias")
      .values({
        alias: "local:round-b",
        problem_id: "cf:2154B",
        source: "lubu-fix",
        created_at: "2026-12-01T00:00:00.000Z",
      })
      .execute();

    // Act and Assert
    expect(await reviewScope(db, "local:round-b")).toEqual({
      kind: "problem",
      problemId: "cf:2154B",
    });
    expect(await scopeIds(db, "local:round-b")).toEqual([attempt]);
  });

  it("review scope given an id of both a problem and a contest takes the problem", async () => {
    const db = await memoryDb();
    await contest(db, "gempro:lista");
    await seedProblem(db, "gempro:lista");

    expect(await reviewScope(db, "gempro:lista")).toEqual({
      kind: "problem",
      problemId: "gempro:lista",
    });
  });

  it("review scope given something unknown fails", async () => {
    // A problem link or number the database lacks must not become its contest.
    const db = await memoryDb();
    await contest(db, "cf:2154");

    for (const target of ["cf:9999", "9999", "2154B", CF_PROBLEM_URL, "no such round", " "]) {
      await expect(reviewScope(db, target), target).rejects.toThrow(/unknown contest or problem/);
    }
  });
});

describe("pending reasons", () => {
  it("pending reasons given each verdict and flag names what is missing", () => {
    const of = (fields: Partial<LoggedAttempt>, caused = false) =>
      pendingReasons(logged({ id: 1, ...fields }), caused);

    for (const verdict of ["WA", "TLE", "MLE", "RE", "PE"]) {
      expect(of({ verdict }), verdict).toEqual(["failure"]);
    }
    for (const verdict of ["AC", "CE", "UNKNOWN"]) expect(of({ verdict }), verdict).toEqual([]);
    expect(of({ verdict: "AC", uncaptured: true })).toEqual(["uncaptured"]);
    expect(of({ verdict: "AC", uncaptured: true, note: "seen" })).toEqual([]);
    expect(of({ verdict: "CE", claimedVerdict: "AC" })).toEqual(["diverged"]);
    expect(of({ verdict: "AC", claimedVerdict: "AC" })).toEqual([]);
    expect(of({ verdict: "AC", claimedVerdict: "WA", note: "seen" })).toEqual([]);
    expect(of({ verdict: "WA", note: "seen" })).toEqual(["failure"]);
    expect(of({ verdict: "WA", uncaptured: true, claimedVerdict: "AC" }, true)).toEqual([]);
  });

  it("pending attempts given several reasons lists the attempt once with all of them", () => {
    const attempt = logged({ id: 1, verdict: "WA", claimedVerdict: "AC", uncaptured: true });

    expect(pendingAttempts([attempt], new Set())).toEqual([
      { attempt, reasons: ["failure", "uncaptured", "diverged"] },
    ]);
  });

  it("pending attempts given unordered attempts sorts by date then id", () => {
    const late = logged({ id: 1, at: "2026-12-02T10:00:00.000Z" });
    const early = logged({ id: 3, at: "2026-12-01T10:00:00Z" });
    const twin = logged({ id: 2, at: "2026-12-02T10:00:00Z" });

    const result = pendingAttempts([twin, late, early], new Set());

    expect(result.map((p) => p.attempt.id)).toEqual([3, 1, 2]);
  });
});

describe("pending in scope", () => {
  it("pending in scope given an unknown cause drops the attempt", async () => {
    const db = await memoryDb();
    const known = await seedAttempt(db, { problem: "cf:2154B", verdict: "WA" });
    const open = await seedAttempt(db, { problem: "cf:2154B", verdict: "TLE" });
    await seedCause(db, known, { code: "unknown" });

    const result = await pendingInScope(db, { kind: "problem", problemId: "cf:2154B" });

    expect(result.map((p) => p.attempt.id)).toEqual([open]);
  });

  it("pending in scope given a fix cause still asks for the failure cause", async () => {
    const db = await memoryDb();
    const attempt = await seedAttempt(db, { problem: "cf:2154B", verdict: "WA" });
    await seedCause(db, attempt, { role: "fix" });

    const result = await pendingInScope(db, { kind: "problem", problemId: "cf:2154B" });

    expect(result.map((p) => p.attempt.id)).toEqual([attempt]);
  });

  it("pending in scope given a problem with failure before first AC lists the AC as fix", async () => {
    const db = await memoryDb();
    const fail = await seedAttempt(db, {
      problem: "cf:2154B",
      verdict: "WA",
      at: "2026-12-01T10:00:00.000Z",
    });
    const ac1 = await seedAttempt(db, {
      problem: "cf:2154B",
      verdict: "AC",
      at: "2026-12-01T10:05:00.000Z",
    });
    await seedAttempt(db, {
      problem: "cf:2154B",
      verdict: "AC",
      at: "2026-12-01T10:10:00.000Z",
    });
    await seedAttempt(db, {
      problem: "cf:2154A",
      verdict: "CE",
      at: "2026-12-01T10:00:00.000Z",
    });
    await seedAttempt(db, {
      problem: "cf:2154A",
      verdict: "AC",
      at: "2026-12-01T10:05:00.000Z",
    });

    const b = await pendingInScope(db, { kind: "problem", problemId: "cf:2154B" });
    const a = await pendingInScope(db, { kind: "problem", problemId: "cf:2154A" });

    expect(b.map((p) => [p.attempt.id, p.reasons])).toEqual([
      [fail, ["failure"]],
      [ac1, ["fix"]],
    ]);
    expect(a).toEqual([]);
  });

  it("pending in scope given a fix cause drops the fix reason", async () => {
    const db = await memoryDb();
    const fail = await seedAttempt(db, {
      problem: "cf:2154B",
      verdict: "WA",
      at: "2026-12-01T10:00:00.000Z",
    });
    const ac = await seedAttempt(db, {
      problem: "cf:2154B",
      verdict: "AC",
      at: "2026-12-01T10:05:00.000Z",
    });
    await seedCause(db, fail, { code: "misread" });
    await seedCause(db, ac, { role: "fix", code: "misread" });

    const result = await pendingInScope(db, { kind: "problem", problemId: "cf:2154B" });

    expect(result).toEqual([]);
  });

  it("pending in scope given a contest includes a later upsolve AC of a failed problem", async () => {
    const db = await memoryDb();
    const part = await participation(db, "cf:2154", { startedAt: "2026-12-01T10:00:00.000Z" });
    const fail = await inside(db, part, {
      problem: "cf:2154B",
      verdict: "WA",
      at: "2026-12-01T10:05:00.000Z",
    });
    const upsolveAc = await seedAttempt(db, {
      problem: "cf:2154B",
      verdict: "AC",
      at: "2026-12-02T10:00:00.000Z",
    });

    const scope = await reviewScope(db, "cf:2154");
    if (scope === null) throw new Error("no scope");
    const result = await pendingInScope(db, scope);

    expect(result.map((p) => [p.attempt.id, p.reasons])).toEqual([
      [fail, ["failure"]],
      [upsolveAc, ["fix"]],
    ]);

    // Once the upsolve has a fix cause, it disappears from the contest scope.
    await seedCause(db, upsolveAc, { role: "fix", code: "wrong-idea" });
    const after = await pendingInScope(db, scope);
    expect(after.map((p) => [p.attempt.id, p.reasons])).toEqual([[fail, ["failure"]]]);
  });

  it("pending in scope given a contest excludes an AC in another participation and keeps upsolve reasons scoped", async () => {
    const db = await memoryDb();
    const first = await participation(db, "cf:2154", { startedAt: "2026-12-01T10:00:00.000Z" });
    const second = await participation(db, "cf:2154", { startedAt: "2026-12-02T10:00:00.000Z" });
    const other = await participation(db, "cf:9999", { startedAt: "2026-12-03T10:00:00.000Z" });
    const failInFirst = await inside(db, first, {
      problem: "cf:2154A",
      verdict: "WA",
      at: "2026-12-01T10:05:00.000Z",
    });
    await inside(db, other, {
      problem: "cf:2154A",
      verdict: "AC",
      at: "2026-12-03T10:05:00.000Z",
    });
    const failInSecond = await inside(db, second, {
      problem: "cf:2154B",
      verdict: "RE",
      at: "2026-12-02T10:05:00.000Z",
    });
    const uncapturedUpsolve = await seedAttempt(db, {
      problem: "cf:2154B",
      verdict: "AC",
      at: "2026-12-04T10:00:00.000Z",
      uncaptured: true,
    });

    const latest = await pendingInScope(db, {
      kind: "latest",
      contestId: "cf:2154",
      mode: "live",
      startedAt: "2026-12-01T10:00:00.000Z",
      participationId: first,
    });
    expect(latest.map((p) => [p.attempt.id, p.reasons])).toEqual([[failInFirst, ["failure"]]]);

    const secondScope = await pendingInScope(db, {
      kind: "latest",
      contestId: "cf:2154",
      mode: "live",
      startedAt: "2026-12-02T10:00:00.000Z",
      participationId: second,
    });
    // The upsolve AC enters only with the `fix` reason (not `uncaptured`).
    expect(secondScope.map((p) => [p.attempt.id, p.reasons])).toEqual([
      [failInSecond, ["failure"]],
      [uncapturedUpsolve, ["fix"]],
    ]);
  });

  it("pending in scope given a problem with an earlier AC before contest failure does not mark the upsolve", async () => {
    const db = await memoryDb();
    await seedAttempt(db, {
      problem: "cf:2154B",
      verdict: "AC",
      at: "2026-11-30T10:00:00.000Z",
    });
    const part = await participation(db, "cf:2154", { startedAt: "2026-12-01T10:00:00.000Z" });
    const fail = await inside(db, part, {
      problem: "cf:2154B",
      verdict: "WA",
      at: "2026-12-01T10:05:00.000Z",
    });
    await seedAttempt(db, {
      problem: "cf:2154B",
      verdict: "AC",
      at: "2026-12-02T10:00:00.000Z",
    });

    const scope = await reviewScope(db, "cf:2154");
    if (scope === null) throw new Error("no scope");
    const result = await pendingInScope(db, scope);

    expect(result.map((p) => [p.attempt.id, p.reasons])).toEqual([[fail, ["failure"]]]);
  });

  it("pending in scope given a contest includes an AC with a failure before it in earlier history", async () => {
    const db = await memoryDb();
    await seedAttempt(db, {
      problem: "cf:2154B",
      verdict: "WA",
      at: "2026-11-30T10:00:00.000Z",
    });
    const part = await participation(db, "cf:2154", { startedAt: "2026-12-01T10:00:00.000Z" });
    const acInContest = await inside(db, part, {
      problem: "cf:2154B",
      verdict: "AC",
      at: "2026-12-01T10:05:00.000Z",
    });

    const scope = await reviewScope(db, "cf:2154");
    if (scope === null) throw new Error("no scope");
    const result = await pendingInScope(db, scope);

    expect(result.map((p) => [p.attempt.id, p.reasons])).toEqual([[acInContest, ["fix"]]]);
  });
});

describe("findFixTargets", () => {
  it("find fix targets given attempts marks only the first AC after a failure", () => {
    const list = [
      // Problem A: WA then AC1 then AC2 -> only AC1
      logged({ id: 2, problemId: "cf:1A", verdict: "AC", at: "2026-12-01T10:05:00.000Z" }),
      logged({ id: 1, problemId: "cf:1A", verdict: "WA", at: "2026-12-01T10:00:00.000Z" }),
      logged({ id: 3, problemId: "cf:1A", verdict: "AC", at: "2026-12-01T10:10:00.000Z" }),
      // Problem B: AC only -> none
      logged({ id: 4, problemId: "cf:1B", verdict: "AC", at: "2026-12-01T10:00:00.000Z" }),
      // Problem C: CE and UNKNOWN then AC -> none
      logged({ id: 5, problemId: "cf:1C", verdict: "CE", at: "2026-12-01T10:00:00.000Z" }),
      logged({ id: 6, problemId: "cf:1C", verdict: "UNKNOWN", at: "2026-12-01T10:01:00.000Z" }),
      logged({ id: 7, problemId: "cf:1C", verdict: "AC", at: "2026-12-01T10:02:00.000Z" }),
      // Problem D: AC then WA then AC -> none (no failure before first AC)
      logged({ id: 8, problemId: "cf:1D", verdict: "AC", at: "2026-12-01T10:00:00.000Z" }),
      logged({ id: 9, problemId: "cf:1D", verdict: "WA", at: "2026-12-01T10:01:00.000Z" }),
      logged({ id: 10, problemId: "cf:1D", verdict: "AC", at: "2026-12-01T10:02:00.000Z" }),
      // Problem E: same timestamp, WA has lower id than AC -> AC
      logged({ id: 11, problemId: "cf:1E", verdict: "TLE", at: "2026-12-01T10:00:00.000Z" }),
      logged({ id: 12, problemId: "cf:1E", verdict: "AC", at: "2026-12-01T10:00:00.000Z" }),
    ];

    expect(findFixTargets(list)).toEqual(new Set([2, 12]));
    expect(pendingReasons(logged({ id: 2, verdict: "AC" }), false, true)).toEqual(["fix"]);
  });
});
