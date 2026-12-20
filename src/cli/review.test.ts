import { join } from "node:path";
import { CommanderError } from "commander";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, seedAttempt, SEED_STAMP, tempDir } from "../../tests/fixtures/capture.ts";
import { fixedClock } from "../core/clock.ts";
import { migrateToLatest, openDatabase } from "../store/db.ts";
import { buildProgram, type ProgramDeps } from "./program.ts";

afterEach(cleanup);

/** Runs one command on a temporary data folder; nothing may be asked or fetched. */
async function lubu(home: string, args: string[]) {
  const io = { out: "", err: "" };
  const questions: string[] = [];
  const offline = () => Promise.reject(new Error("review must work offline"));
  const deps: ProgramDeps = {
    clock: fixedClock(Date.parse(SEED_STAMP)),
    env: { LUBU_HOME: home, HOME: home },
    cwd: home,
    judgeGet: offline,
    sleep: offline,
    runner: { agent: "agy", run: offline },
    ask: (question) => {
      questions.push(question);
      return Promise.resolve("");
    },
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
    expect(result.out).not.toContain("cf:4A");
    expect(result.out).toContain("1 attempt to review");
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

  it("review without --list is refused", async () => {
    const home = await seeded();

    const result = await lubu(home, ["review"]);

    expect(result.code).not.toBe(0);
    expect(result.err).toContain("--list");
    expect(result.out).toBe("");
  });
});
