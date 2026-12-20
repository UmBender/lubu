import { join } from "node:path";
import { CommanderError } from "commander";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, seedAttempt, SEED_STAMP, tempDir } from "../../tests/fixtures/capture.ts";
import { fixedClock } from "../core/clock.ts";
import { currentCauses } from "../review/causes.ts";
import { migrateToLatest, openDatabase } from "../store/db.ts";
import { buildProgram, type ProgramDeps } from "./program.ts";

afterEach(cleanup);

/** Runs one command on a temporary data folder; nothing may be fetched. */
async function lubu(
  home: string,
  args: string[],
  options: { answers?: string[]; tty?: boolean } = {},
) {
  const io = { out: "", err: "" };
  const questions: string[] = [];
  const queue = [...(options.answers ?? [])];
  const offline = () => Promise.reject(new Error("review must work offline"));
  const deps: ProgramDeps = {
    clock: fixedClock(Date.parse(SEED_STAMP)),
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
