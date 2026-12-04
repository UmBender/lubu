// `lubu commit` of a gempro list item wrote the provisional `local:` id in the
// trailer and in the database even after `lubu sync gempro` knew the problem,
// and could record a second accept of code already submitted; it should use
// the judge id `gempro:<slug>`.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CommanderError } from "commander";
import { afterEach, describe, expect, it } from "vitest";
import { buildProgram, type ProgramDeps } from "../../src/cli/program.ts";
import { fixedClock } from "../../src/core/clock.ts";
import { parseCommitMessage } from "../../src/ingest/commit-message.ts";
import { openDatabase } from "../../src/store/db.ts";
import { cpp, hermeticGitEnv } from "../fixtures/comp-repo.ts";
import { fixtureGet } from "../fixtures/judges.ts";
import { createPendingComp, git, put } from "../fixtures/pending-comp.ts";

const ITEM = "tem_que_saber/bfs/9/main.cpp";
const dirs: string[] = [];

function tempDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  dirs.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

/** A comp with a pending list item, an empty data folder and a runner of `lubu`. */
function setup() {
  const repo = tempDir("lubu-t15-comp-");
  const home = tempDir("lubu-t15-data-");
  createPendingComp(repo);
  put(repo, ITEM, cpp("bfs 9"));
  const deps: ProgramDeps = {
    clock: fixedClock(Date.UTC(2026, 11, 3, 12)),
    env: {
      ...hermeticGitEnv(),
      HOME: home,
      LUBU_HOME: home,
      LUBU_GEMPRO_USER: "owner-handle",
      LUBU_GEMPRO_PASSWORD: "fixture-secret-pw",
    },
    cwd: repo,
    judgeGet: fixtureGet(),
    sleep: () => Promise.resolve(),
    runner: { agent: "agy", run: () => Promise.reject(new Error("no agent here")) },
  };
  async function lubu(...args: string[]): Promise<string> {
    const io = { out: "", err: "" };
    const program = buildProgram({ out: (t) => (io.out += t), err: (t) => (io.err += t) }, deps);
    try {
      await program.parseAsync(args, { from: "user" });
    } catch (error) {
      if (!(error instanceof CommanderError)) throw error;
      throw new Error(io.err, { cause: error });
    }
    return io.out;
  }
  async function attempts() {
    const db = openDatabase(join(home, "lubu.db"));
    const rows = await db.selectFrom("attempt").selectAll().orderBy("id").execute();
    await db.destroy();
    return rows;
  }
  const commit = () => lubu("commit", "--path", repo, "tem_que_saber/bfs/9", "--yes");
  const trailers = () => parseCommitMessage(git(repo, "log", "-1", "--format=%B"))?.problems;
  return { lubu, commit, attempts, trailers };
}

describe("regression T15 commit-gempro-list-id", () => {
  it("lubu commit given a synced gempro list item uses the judge id", async () => {
    // Arrange
    const t = setup();
    await t.lubu("sync", "gempro");

    // Act
    await t.commit();

    // Assert
    expect(t.trailers()).toEqual([{ id: "gempro:tqs-bfs-09", path: ITEM }]);
    const committed = (await t.attempts()).filter((a) => a.origin === "commit");
    expect(committed.map((a) => a.problem_id)).toEqual(["gempro:tqs-bfs-09"]);
  });

  it("lubu commit given a submitted gempro item records no second accept", async () => {
    // Arrange
    const t = setup();
    await t.lubu("sync", "gempro");
    await t.lubu("submit", ITEM, "ac", "--problem", "gempro:tqs-bfs-09");
    const before = await t.attempts();

    // Act
    const out = await t.commit();

    // Assert
    expect(out).toContain("recorded 0 attempt(s), 1 already there");
    const after = await t.attempts();
    expect(after.map((a) => a.id)).toEqual(before.map((a) => a.id));
    const submitted = after.find((a) => a.origin === "submit");
    expect(submitted?.commit_sha).toEqual(expect.any(String));
  });
});
