import { join } from "node:path";
import { CommanderError } from "commander";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, seedAttempt, SEED_STAMP, tempDir } from "../../tests/fixtures/capture.ts";
import { fixedClock } from "../core/clock.ts";
import { CF_SITE_URL } from "../judges/codeforces.ts";
import { currentCauses } from "../review/causes.ts";
import { listRecalls } from "../review/recalls.ts";
import { migrateToLatest, openDatabase } from "../store/db.ts";
import { buildProgram, type ProgramDeps } from "./program.ts";

afterEach(cleanup);

/** Runs one command on a temporary data folder; nothing may be fetched. */
async function lubu(
  home: string,
  args: string[],
  options: { answers?: string[]; tty?: boolean; now?: string } = {},
) {
  const io = { out: "", err: "" };
  const questions: string[] = [];
  const queue = [...(options.answers ?? [])];
  const offline = () => Promise.reject(new Error("review must work offline"));
  const deps: ProgramDeps = {
    clock: fixedClock(Date.parse(options.now ?? SEED_STAMP)),
    env: { LUBU_HOME: home, HOME: home },
    cwd: home,
    judgeGet: offline,
    sleep: offline,
    runner: { agent: "agy", run: offline },
    ...(options.tty === false
      ? {}
      : {
          ask: (question) => {
            questions.push(question);
            return Promise.resolve(queue.shift() ?? "");
          },
        }),
  };
  const program = buildProgram({ out: (t) => (io.out += t), err: (t) => (io.err += t) }, deps);
  let code = 0;
  try {
    await program.parseAsync(args, { from: "user" });
  } catch (error) {
    if (!(error instanceof CommanderError)) throw error;
    code = error.exitCode;
  }
  return { ...io, code, questions };
}

async function open(home: string) {
  const db = openDatabase(join(home, "lubu.db"));
  await migrateToLatest(db);
  return db;
}

/** A data folder with one live participation in cf:2154 and an old failure outside it. */
async function seeded(): Promise<string> {
  const home = tempDir("lubu-review-cli-");
  const db = await open(home);
  const old = await seedAttempt(db, { problem: "cf:4A", verdict: "RE" });
  const failed = await seedAttempt(db, { problem: "cf:2154B", verdict: "WA" });
  const accepted = await seedAttempt(db, { problem: "cf:2154B", verdict: "AC" });
  await db
    .insertInto("contest")
    .values({
      id: "cf:2154",
      site: "cf",
      name: "cf:2154",
      created_at: SEED_STAMP,
      updated_at: SEED_STAMP,
    })
    .execute();
  const { id } = await db
    .insertInto("participation")
    .values({
      contest_id: "cf:2154",
      mode: "live",
      started_at: SEED_STAMP,
      source: "test",
      created_at: SEED_STAMP,
    })
    .returning("id")
    .executeTakeFirstOrThrow();
  await db
    .updateTable("attempt")
    .set({ participation_id: id })
    .where("id", "in", [failed, accepted])
    .execute();
  await db.destroy();
  expect([old, failed, accepted]).toEqual([1, 2, 3]);
  return home;
}

describe("lubu review --list", () => {
  it("review list given no target lists the pending attempts of the latest contest", async () => {
    const home = await seeded();

    const result = await lubu(home, ["review", "--list"]);

    expect(result.code).toBe(0);
    expect(result.out).toContain("latest contest cf:2154 (live, 2026-12-03)");
    expect(result.out).toContain("#2  ");
    expect(result.out).toContain("[pending: failure without cause]");
    expect(result.out).toContain("#3  ");
    expect(result.out).toContain("[pending: AC without fix]");
    expect(result.out).not.toContain("cf:4A");
    expect(result.out).toContain("2 attempts to review");
  });

  it("review list given a contest or a problem lists its pending attempts", async () => {
    const home = await seeded();

    const contest = await lubu(home, ["review", "2154", "--list"]);
    const problem = await lubu(home, ["review", "cf:4A", "--list"]);

    expect(contest.out).toContain("contest cf:2154\n");
    expect(contest.out).toContain("#2  ");
    expect(problem.out).toContain("problem cf:4A\n");
    expect(problem.out).toContain("#1  ");
    expect(problem.out).not.toContain("#2  ");
  });

  it("review list given an unknown target exits non-zero", async () => {
    const home = await seeded();

    const result = await lubu(home, ["review", "cf:9999", "--list"]);

    expect(result.code).not.toBe(0);
    expect(result.err).toContain('unknown contest or problem "cf:9999"');
    expect(result.out).toBe("");
  });

  it("review list given an empty database explains how to give a target", async () => {
    const result = await lubu(tempDir("lubu-review-empty-"), ["review", "--list"]);

    expect(result.code).toBe(0);
    expect(result.out).toContain("no live or virtual contest of mine yet");
  });

  it("review list changes nothing and never asks", async () => {
    const home = await seeded();
    const dump = async () => {
      const db = await open(home);
      const rows = {
        attempts: await db.selectFrom("attempt").selectAll().orderBy("id").execute(),
        causes: await db.selectFrom("attempt_cause").selectAll().execute(),
        items: await db.selectFrom("plan_item").selectAll().execute(),
      };
      await db.destroy();
      return rows;
    };
    const before = await dump();

    const result = await lubu(home, ["review", "--list"]);

    expect(result.questions).toEqual([]);
    expect(await dump()).toEqual(before);
  });

  it("review without --list and without a terminal is refused and suggests --list", async () => {
    const home = await seeded();

    const result = await lubu(home, ["review"], { tty: false });

    expect(result.code).not.toBe(0);
    expect(result.err).toContain("--list");
    expect(result.out).toBe("");
  });

  it("review without --list asks for each pending item and prints a summary", async () => {
    const home = await seeded();

    const result = await lubu(home, ["review"], { answers: ["ov", "forgot ll", "=", ""] });

    expect(result.code).toBe(0);
    expect(result.questions).toHaveLength(4);
    expect(result.out).toContain("review summary: 2 saved, 0 skipped, 0 remaining");
    const db = await open(home);
    const causes = await currentCauses(db, "failure");
    const fixes = await currentCauses(db, "fix");
    await db.destroy();
    expect(causes.get(2)?.cause).toEqual({ nodeId: "pit-overflow", code: null });
    expect(causes.get(2)?.note).toBe("forgot ll");
    expect(fixes.get(3)?.cause).toEqual({ nodeId: "pit-overflow", code: null });
    expect(fixes.get(3)?.note).toBeNull();
  });

  it("review without --list given no pending items asks nothing", async () => {
    const empty = await lubu(tempDir("lubu-review-empty-tty-"), ["review"]);

    expect(empty.code).toBe(0);
    expect(empty.questions).toEqual([]);
    expect(empty.out).toContain("no live or virtual contest of mine yet");

    const home = await seeded();
    await lubu(home, ["review", "--attempt", "2", "--cause", "misread"]);
    await lubu(home, ["review", "--attempt", "3", "--fix", "misread"]);
    const done = await lubu(home, ["review"]);

    expect(done.code).toBe(0);
    expect(done.questions).toEqual([]);
    expect(done.out).toContain("nothing to review in latest contest cf:2154");
  });

  it("review given --attempt and --cause records the cause without asking", async () => {
    const home = await seeded();

    const result = await lubu(home, [
      "review",
      "--attempt",
      "2",
      "--cause",
      "misread",
      "--note",
      "constraints",
    ]);

    expect(result.code).toBe(0);
    expect(result.questions).toEqual([]);
    expect(result.out).toContain("#2");
    expect(result.out).toContain("misread");
    const db = await open(home);
    const causes = await currentCauses(db, "failure");
    await db.destroy();
    expect(causes.get(2)?.cause).toEqual({ nodeId: null, code: "misread" });
    expect(causes.get(2)?.note).toBe("constraints");
  });

  it("review given --attempt with a prefix saves the canonical cause", async () => {
    const home = await seeded();

    const result = await lubu(home, ["review", "--attempt", "1", "--cause", "ov"], {
      tty: false,
    });

    expect(result.code).toBe(0);
    expect(result.out).toContain("pit-overflow");
    const db = await open(home);
    const causes = await currentCauses(db, "failure");
    await db.destroy();
    expect(causes.get(1)?.cause).toEqual({ nodeId: "pit-overflow", code: null });
  });

  it("review given --attempt for a non-failure or missing attempt fails", async () => {
    const home = await seeded();

    const nonFailure = await lubu(home, ["review", "--attempt", "3", "--cause", "misread"]);
    const missing = await lubu(home, ["review", "--attempt", "999", "--cause", "misread"]);
    const badCause = await lubu(home, ["review", "--attempt", "2", "--cause", "o"]);

    expect(nonFailure.code).not.toBe(0);
    expect(nonFailure.err).toContain("#3");
    expect(missing.code).not.toBe(0);
    expect(missing.err).toContain("#999");
    expect(badCause.code).not.toBe(0);
    expect(badCause.err).toContain('ambiguous cause "o"');

    const db = await open(home);
    const causes = await currentCauses(db, "failure");
    await db.destroy();
    expect(causes).toEqual(new Map());
  });

  it("review given incomplete or conflicting flags fails", async () => {
    const home = await seeded();

    const onlyAttempt = await lubu(home, ["review", "--attempt", "2"]);
    const onlyCause = await lubu(home, ["review", "--cause", "misread"]);
    const onlyNote = await lubu(home, ["review", "--note", "oops"]);
    const withList = await lubu(home, ["review", "--list", "--attempt", "2", "--cause", "misread"]);
    const withTarget = await lubu(home, [
      "review",
      "cf:2154",
      "--attempt",
      "2",
      "--cause",
      "misread",
    ]);

    for (const res of [onlyAttempt, onlyCause, onlyNote, withList, withTarget]) {
      expect(res.code).not.toBe(0);
      expect(res.out).toBe("");
    }
  });

  it("review given --attempt and --fix records a fix cause without asking", async () => {
    const home = await seeded();

    const result = await lubu(home, [
      "review",
      "--attempt",
      "3",
      "--fix",
      "wrong-idea",
      "--note",
      "greedy failed",
    ]);

    expect(result.code).toBe(0);
    expect(result.questions).toEqual([]);
    expect(result.out).toContain("#3");
    expect(result.out).toContain("wrong-idea");
    const db = await open(home);
    const fixes = await currentCauses(db, "fix");
    await db.destroy();
    expect(fixes.get(3)?.cause).toEqual({ nodeId: null, code: "wrong-idea" });
    expect(fixes.get(3)?.note).toBe("greedy failed");
  });

  it("review given --attempt and --fix with a prefix saves the canonical fix cause", async () => {
    const home = await seeded();

    const result = await lubu(home, ["review", "--attempt", "3", "--fix", "ov"], {
      tty: false,
    });

    expect(result.code).toBe(0);
    expect(result.out).toContain("pit-overflow");
    const db = await open(home);
    const fixes = await currentCauses(db, "fix");
    await db.destroy();
    expect(fixes.get(3)?.cause).toEqual({ nodeId: "pit-overflow", code: null });
  });

  it("review given --attempt with --fix on a failure or --cause on an AC fails", async () => {
    const home = await seeded();

    const fixOnFailure = await lubu(home, ["review", "--attempt", "2", "--fix", "misread"]);
    const fixMissing = await lubu(home, ["review", "--attempt", "999", "--fix", "misread"]);
    const fixBadCause = await lubu(home, ["review", "--attempt", "3", "--fix", "o"]);
    const causeOnAc = await lubu(home, ["review", "--attempt", "3", "--cause", "misread"]);

    expect(fixOnFailure.code).not.toBe(0);
    expect(fixOnFailure.err).toContain("#2");
    expect(fixOnFailure.err).toContain("not an AC");
    expect(fixMissing.code).not.toBe(0);
    expect(fixMissing.err).toContain("#999");
    expect(fixBadCause.code).not.toBe(0);
    expect(fixBadCause.err).toContain('ambiguous cause "o"');
    expect(causeOnAc.code).not.toBe(0);
    expect(causeOnAc.err).toContain("#3");

    const db = await open(home);
    const causes = await currentCauses(db, "failure");
    const fixes = await currentCauses(db, "fix");
    await db.destroy();
    expect(causes).toEqual(new Map());
    expect(fixes).toEqual(new Map());
  });

  it("review given conflicting or incomplete fix flags fails", async () => {
    const home = await seeded();

    const onlyFix = await lubu(home, ["review", "--fix", "misread"]);
    const both = await lubu(home, [
      "review",
      "--attempt",
      "3",
      "--cause",
      "misread",
      "--fix",
      "misread",
    ]);
    const withList = await lubu(home, ["review", "--list", "--attempt", "3", "--fix", "misread"]);
    const withTarget = await lubu(home, [
      "review",
      "cf:2154",
      "--attempt",
      "3",
      "--fix",
      "misread",
    ]);

    for (const res of [onlyFix, both, withList, withTarget]) {
      expect(res.code).not.toBe(0);
      expect(res.out).toBe("");
    }
  });
});

describe("lubu review --recall", () => {
  async function seededPlan(): Promise<{
    home: string;
    reviewId: number;
    upsolveId: number;
    doneId: number;
  }> {
    const home = tempDir("lubu-review-recall-");
    const db = await open(home);
    await db
      .insertInto("problem")
      .values({
        id: "cf:1000A",
        site: "cf",
        code: "1000A",
        name: "Recall Problem",
        url: `${CF_SITE_URL}/contest/1000/problem/A`,
        difficulty: 1500,
        difficulty_scale: "cf-rating",
        metadata_source: "codeforces",
        created_at: SEED_STAMP,
        updated_at: SEED_STAMP,
      })
      .execute();
    const insert = async (kind: string, status: string, reason: string) =>
      (
        await db
          .insertInto("plan_item")
          .values({
            kind,
            problem_id: "cf:1000A",
            node_id: null,
            reason,
            priority: 1,
            due_at: "2026-11-30T00:00:00.000Z",
            status,
            generator_version: 3,
            created_at: "2026-11-25T00:00:00.000Z",
            completed_at: status === "done" ? "2026-11-26T00:00:00.000Z" : null,
            completed_by_attempt_id: null,
          })
          .returning("id")
          .executeTakeFirstOrThrow()
      ).id;
    const reviewId = await insert("review", "pending", "review after 7d");
    const upsolveId = await insert("upsolve", "pending", "upsolve it");
    const doneId = await insert("review", "done", "already done");
    await db.destroy();
    return { home, reviewId, upsolveId, doneId };
  }

  it("review recall with terminal displays item, re-prompts invalid input and saves answer with note", async () => {
    const { home, reviewId } = await seededPlan();

    const result = await lubu(home, ["review", "--recall", String(reviewId)], {
      answers: ["?", "y", "kept invariant"],
    });

    expect(result.code).toBe(0);
    expect(result.out).toContain(`#${reviewId} [review] cf:1000A — Recall Problem`);
    expect(result.out).toContain(`${CF_SITE_URL}/contest/1000/problem/A`);
    expect(result.out).toContain("review after 7d");
    expect(result.out).toContain("please answer y, s or n");
    expect(result.out).toContain(`saved recall remembered for #${reviewId} (cf:1000A)`);
    expect(result.questions).toHaveLength(3);

    const db = await open(home);
    const recalls = await listRecalls(db);
    const item = await db
      .selectFrom("plan_item")
      .select(["status", "completed_at", "completed_by_attempt_id"])
      .where("id", "=", reviewId)
      .executeTakeFirstOrThrow();
    await db.destroy();

    expect(recalls).toHaveLength(1);
    expect(recalls[0]?.id).toBeGreaterThan(0);
    expect(recalls[0]).toMatchObject({
      problemId: "cf:1000A",
      planItemId: reviewId,
      result: "remembered",
      note: "kept invariant",
      createdAt: SEED_STAMP,
    });
    expect(item).toEqual({
      status: "done",
      completed_at: SEED_STAMP,
      completed_by_attempt_id: null,
    });
  });

  it("review recall with terminal cancels on Enter without saving", async () => {
    const { home, reviewId } = await seededPlan();

    const result = await lubu(home, ["review", "--recall", String(reviewId)], {
      answers: [""],
    });

    expect(result.code).toBe(0);
    expect(result.out).toContain("cancelled");
    const db = await open(home);
    expect(await listRecalls(db)).toEqual([]);
    const item = await db
      .selectFrom("plan_item")
      .select("status")
      .where("id", "=", reviewId)
      .executeTakeFirstOrThrow();
    await db.destroy();
    expect(item.status).toBe("pending");
  });

  it("review recall with --remembered or --forgot saves without prompting", async () => {
    const { home, reviewId } = await seededPlan();

    const res = await lubu(
      home,
      ["review", "--recall", String(reviewId), "--forgot", "--note", "forgot state"],
      { tty: false },
    );

    expect(res.code).toBe(0);
    expect(res.questions).toEqual([]);
    expect(res.out).toContain(`saved recall forgot for #${reviewId} (cf:1000A)`);

    const db = await open(home);
    const recalls = await listRecalls(db);
    await db.destroy();
    expect(recalls).toHaveLength(1);
    expect(recalls[0]).toMatchObject({
      problemId: "cf:1000A",
      planItemId: reviewId,
      result: "forgot",
      note: "forgot state",
      createdAt: SEED_STAMP,
    });
  });

  it("review recall rejects both flags, missing flags without tty and incomplete flags", async () => {
    const { home, reviewId } = await seededPlan();

    const both = await lubu(home, [
      "review",
      "--recall",
      String(reviewId),
      "--remembered",
      "--forgot",
    ]);
    const noTty = await lubu(home, ["review", "--recall", String(reviewId)], { tty: false });
    const onlyRemembered = await lubu(home, ["review", "--remembered"]);
    const onlyForgot = await lubu(home, ["review", "--forgot"]);
    const recallWithNoteOnly = await lubu(home, [
      "review",
      "--recall",
      String(reviewId),
      "--note",
      "hi",
    ]);

    for (const res of [both, noTty, onlyRemembered, onlyForgot, recallWithNoteOnly]) {
      expect(res.code).not.toBe(0);
      expect(res.out).toBe("");
    }
    expect(both.err).toContain("cannot be used together");
    expect(noTty.err).toContain("--remembered");
    expect(noTty.err).toContain("--forgot");
  });

  it("review recall fails without saving for missing, closed or non-review items", async () => {
    const { home, upsolveId, doneId } = await seededPlan();

    const missing = await lubu(home, ["review", "--recall", "999", "--remembered"]);
    const upsolve = await lubu(home, ["review", "--recall", String(upsolveId), "--remembered"]);
    const done = await lubu(home, ["review", "--recall", String(doneId), "--forgot"]);

    expect(missing.code).not.toBe(0);
    expect(missing.err).toContain("#999");
    expect(upsolve.code).not.toBe(0);
    expect(upsolve.err).toContain("not a review item");
    expect(done.code).not.toBe(0);
    expect(done.err).toContain("already done");

    const db = await open(home);
    expect(await listRecalls(db)).toEqual([]);
    await db.destroy();
  });

  it("review recall rejects conflicting target and mode flags", async () => {
    const { home, reviewId } = await seededPlan();
    const id = String(reviewId);

    const conflicts = [
      ["review", "cf:1000A", "--recall", id, "--remembered"],
      ["review", "--list", "--recall", id, "--remembered"],
      ["review", "--attempt", "1", "--recall", id, "--remembered"],
      ["review", "--cause", "misread", "--recall", id, "--remembered"],
      ["review", "--fix", "misread", "--recall", id, "--remembered"],
    ];

    for (const args of conflicts) {
      const res = await lubu(home, args);
      expect(res.code, args.join(" ")).not.toBe(0);
      expect(res.err, args.join(" ")).toContain("--recall");
      expect(res.err, args.join(" ")).not.toContain("unknown option");
      expect(res.out).toBe("");
    }
  });

  it("review recall integrates with lubu plan intervals from T12e", async () => {
    const home = tempDir("lubu-review-recall-plan-");
    const db = await open(home);
    const acAt = "2026-11-20T12:00:00.000Z";
    await db
      .insertInto("problem")
      .values({
        id: "cf:1000A",
        site: "cf",
        code: "1000A",
        name: "Spaced Problem",
        url: `${CF_SITE_URL}/contest/1000/problem/A`,
        difficulty: 1500,
        difficulty_scale: "cf-rating",
        metadata_source: "codeforces",
        created_at: acAt,
        updated_at: acAt,
      })
      .execute();
    await db
      .insertInto("attempt")
      .values([
        {
          problem_id: "cf:1000A",
          origin: "cf-api",
          verdict: "WA",
          submitted_at: "2026-11-20T11:50:00.000Z",
          submitted_at_precision: "exact",
          created_at: acAt,
        },
        {
          problem_id: "cf:1000A",
          origin: "cf-api",
          verdict: "AC",
          submitted_at: acAt,
          submitted_at_precision: "exact",
          created_at: acAt,
        },
      ])
      .execute();
    await db.destroy();

    const extractReviewId = (out: string): number => {
      const match = /^#(\d+) \[review\] cf:1000A/m.exec(out);
      expect(match, out).not.toBeNull();
      return Number(match![1]);
    };

    // Day 13 after AC: 7d review is due.
    const plan1 = await lubu(home, ["plan", "--new"], { now: "2026-12-03T12:00:00.000Z" });
    expect(plan1.code).toBe(0);
    expect(plan1.out).toContain("to answer a review item: lubu review --recall <id>");
    const id1 = extractReviewId(plan1.out);

    // Remember it: advances interval to 21d (due 2026-12-24).
    const recall1 = await lubu(home, ["review", "--recall", String(id1), "--remembered"], {
      now: "2026-12-03T12:00:00.000Z",
    });
    expect(recall1.code).toBe(0);

    // Same day: not due.
    const planTooSoon = await lubu(home, ["plan", "--new"], { now: "2026-12-03T13:00:00.000Z" });
    expect(planTooSoon.out).not.toContain("[review] cf:1000A");

    // 22 days later: due again with remembered note in reason.
    const plan2 = await lubu(home, ["plan", "--new"], { now: "2026-12-25T12:00:00.000Z" });
    expect(plan2.out).toContain("last recall: remembered on 2026-12-03");
    const id2 = extractReviewId(plan2.out);

    // Forgot it: resets interval to 7d (due 2027-01-01).
    const recall2 = await lubu(home, ["review", "--recall", String(id2), "--forgot"], {
      now: "2026-12-25T12:00:00.000Z",
    });
    expect(recall2.code).toBe(0);

    const planBefore7 = await lubu(home, ["plan", "--new"], { now: "2026-12-31T12:00:00.000Z" });
    expect(planBefore7.out).not.toContain("[review] cf:1000A");

    const planAfter7 = await lubu(home, ["plan", "--new"], { now: "2027-01-02T12:00:00.000Z" });
    expect(planAfter7.out).toContain("[review] cf:1000A");
    expect(planAfter7.out).toContain("last recall: forgot on 2026-12-25");
  });
});
