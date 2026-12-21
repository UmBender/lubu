import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { CommanderError } from "commander";
import { afterEach, describe, expect, it } from "vitest";
import {
  attemptRows,
  CF_PROBLEMSET_URL,
  cleanup,
  CODECHEF_CONTEST_URL,
  seedAttempt,
  SEED_STAMP,
  tempDir,
} from "../../tests/fixtures/capture.ts";
import { cpp } from "../../tests/fixtures/comp-repo.ts";
import { manualClock, type ManualClock } from "../core/clock.ts";
import { loadUserConfig } from "../store/config.ts";
import { migrateToLatest, openDatabase } from "../store/db.ts";
import { buildProgram, type ProgramDeps } from "./program.ts";

afterEach(cleanup);

const HOUR = 3_600_000;

interface Box {
  comp: string;
  home: string;
  clock: ManualClock;
}

function put(root: string, path: string, content: string): string {
  const file = join(root, path);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, content);
  return file;
}

/** A temporary comp folder and data folder; nothing of the real machine. */
function box(): Box {
  const comp = tempDir("lubu-comp-cli-");
  put(comp, "contest/189/a.cpp", cpp("a"));
  put(comp, "contest/189/b.cpp", cpp("b"));
  put(comp, "questions/water/main.cpp", cpp("water"));
  return { comp, home: tempDir("lubu-data-cli-"), clock: manualClock(Date.parse(SEED_STAMP)) };
}

/** Runs one command; the judges and the agent fail if anything calls them. */
async function lubu(at: Box, args: string[], answers?: string[], cwd = at.comp) {
  const io = { out: "", err: "" };
  const questions: string[] = [];
  const offline = () => Promise.reject(new Error("capture must work offline"));
  const deps: ProgramDeps = {
    clock: at.clock,
    env: { LUBU_HOME: at.home, HOME: dirname(at.comp) },
    cwd,
    judgeGet: offline,
    sleep: offline,
    runner: { agent: "agy", run: offline },
    ...(answers === undefined
      ? {}
      : {
          ask: (question: string) => {
            questions.push(question);
            return Promise.resolve(answers.shift() ?? "");
          },
        }),
  };
  const program = buildProgram({ out: (t) => (io.out += t), err: (t) => (io.err += t) }, deps);
  const withComp = args[0] === "submit" ? [...args, "--path", at.comp] : args;
  let code = 0;
  try {
    await program.parseAsync(withComp, { from: "user" });
  } catch (error) {
    if (!(error instanceof CommanderError)) throw error;
    code = error.exitCode;
  }
  return { ...io, code, questions };
}

async function stored(at: Box) {
  const db = openDatabase(join(at.home, "lubu.db"));
  await migrateToLatest(db);
  const attempts = await attemptRows(db);
  const participations = await db.selectFrom("participation").selectAll().orderBy("id").execute();
  await db.destroy();
  return { attempts, participations };
}

describe("lubu submit", () => {
  it("submit with a problem records the attempt and the capture date once", async () => {
    const at = box();

    const first = await lubu(at, ["submit", "contest/189/a.cpp", "wa", "--problem", "cf:2154A"]);
    at.clock.advance(HOUR);
    await lubu(at, ["submit", "contest/189/a.cpp", "ac"]);

    expect(first.err).toBe("");
    expect(first.out).toContain("recorded #1: WA cf:2154A");
    expect(loadUserConfig(at.home).capture_since).toBe(SEED_STAMP);
    expect((await stored(at)).attempts).toMatchObject([
      {
        problem_id: "cf:2154A",
        verdict: "WA",
        origin: "submit",
        source_ref: "contest/189/a.cpp",
        language: "C++",
      },
      { problem_id: "cf:2154A", verdict: "AC" },
    ]);
  });

  it("submit given the optional fields keeps each one", async () => {
    const at = box();

    const result = await lubu(at, [
      "submit",
      "contest/189/a.cpp",
      "tle",
      "--problem",
      "cf:2154A",
      "-t",
      "7",
      "--time",
      "2s",
      "--memory",
      "64mb",
      "--msg",
      "slow",
      "--note",
      "n = 1e5",
      "--submission",
      "345678901",
    ]);

    expect(result.err).toBe("");
    expect((await stored(at)).attempts[0]).toMatchObject({
      failed_test: 7,
      time_ms: 2000,
      memory_kb: 65536,
      message: "slow",
      note: "n = 1e5",
      external_id: "345678901",
    });
  });

  it("submit during a contest infers the letter and links the participation", async () => {
    const at = box();

    const start = await lubu(at, ["contest", "start", "cf:2154", "--virtual"]);
    const inside = await lubu(at, ["submit", "contest/189/b.cpp", "WA"]);
    await lubu(at, ["submit", "b.cpp", "AC"], undefined, join(at.comp, "contest/189"));
    const stop = await lubu(at, ["contest", "stop"]);
    await lubu(at, ["submit", "contest/189/b.cpp", "AC"]);

    expect(start.out).toContain("contest cf:2154 (virtual) started");
    expect(inside.out).toContain("cf:2154B");
    expect(stop.out).toContain("contest cf:2154 stopped: 2 attempts");
    expect(stop.out).toContain("cf:2154B: WA AC");
    const { attempts, participations } = await stored(at);
    expect(attempts.map((a) => a.participation_id)).toEqual([
      participations[0]?.id,
      participations[0]?.id,
      null,
    ]);
  });

  it("submit of a file outside the comp uses its letter in the open contest", async () => {
    const at = box();
    const outside = put(tempDir("lubu-scratch-"), "c.py", "print(1)\n");
    await lubu(at, ["contest", "start", "atcoder beginner contest 485"]);

    const result = await lubu(at, ["submit", outside, "re"]);

    expect(result.err).toBe("");
    expect((await stored(at)).attempts[0]).toMatchObject({
      problem_id: "atcoder:abc485_c",
      language: "Python",
      source_ref: outside,
    });
  });

  it("submit of a file outside the comp takes the readme beside it", async () => {
    const at = box();
    const outside = tempDir("lubu-scratch-");
    put(outside, "README.md", `refs: "${CF_PROBLEMSET_URL}"\n`);

    const result = await lubu(at, ["submit", put(outside, "answer", "42\n"), "ac"]);

    expect(result.err).toBe("");
    expect((await stored(at)).attempts[0]).toMatchObject({
      problem_id: "cf:4A",
      language: "txt",
    });
  });

  it("submit takes the problem from the readme next to the file", async () => {
    const at = box();
    put(at.comp, "questions/water/README.md", `refs: "${CF_PROBLEMSET_URL}"\n`);

    await lubu(at, ["submit", "questions/water/main.cpp", "ac"]);

    expect((await stored(at)).attempts[0]?.problem_id).toBe("cf:4A");
  });

  it("submit of an unknown file asks for the problem at a terminal", async () => {
    const at = box();

    const result = await lubu(at, ["submit", "questions/water/main.cpp", "ac"], ["cf:4A"]);

    expect(result.questions).toHaveLength(1);
    expect(result.questions[0]).toContain("main.cpp");
    expect((await stored(at)).attempts[0]?.problem_id).toBe("cf:4A");
  });

  it.each<[string[], string[] | undefined, string]>([
    [["questions/water/main.cpp", "ac"], undefined, "--problem"],
    [["questions/water/main.cpp", "ac"], [""], "--problem"],
    [["questions/water/nope.cpp", "ac"], undefined, "no such file"],
    [["questions/water", "ac"], undefined, "no such file"],
    [["contest/189/a.cpp", "accepted"], undefined, "UNKNOWN"],
    [["contest/189/a.cpp", "ac", "--problem", "b"], undefined, "<site>:<code>"],
    [["contest/189/a.cpp", "ac", "--problem", "cf:1A", "--time", "x"], undefined, "--time"],
  ])("submit %o with answers %o fails and records nothing", async (args, answers, mention) => {
    const at = box();

    const result = await lubu(at, ["submit", ...args], answers);

    expect(result.code).not.toBe(0);
    expect(result.err).toContain(mention);
    expect((await stored(at)).attempts).toEqual([]);
    expect(loadUserConfig(at.home).capture_since).toBeUndefined();
  });

  it("submit long after the contest started warns it is still open", async () => {
    const at = box();
    await lubu(at, ["contest", "start", "cf:2154"]);
    at.clock.advance(30 * HOUR);

    const result = await lubu(at, ["submit", "contest/189/a.cpp", "ac"]);

    expect(result.out).toContain("open for 30 h");
    expect(result.out).toContain("lubu contest stop");
  });

  it("submit completing a judge attempt says so", async () => {
    const at = box();
    const db = openDatabase(join(at.home, "lubu.db"));
    await migrateToLatest(db);
    await seedAttempt(db, {
      problem: "cf:2154A",
      origin: "cf-api",
      verdict: "TLE",
      externalId: "345",
    });
    await db.destroy();

    const result = await lubu(at, [
      "submit",
      "contest/189/a.cpp",
      "wa",
      "--problem",
      "cf:2154A",
      "--submission",
      "345",
    ]);

    expect(result.out).toContain("completed #1: TLE cf:2154A");
    expect(result.out).toContain("warning:");
  });
});

describe("lubu contest and log", () => {
  it("contest start twice and stop without a contest fail", async () => {
    const at = box();
    const idle = await lubu(at, ["contest", "stop"]);
    await lubu(at, ["contest", "start", "gempro training contest 8"]);

    const again = await lubu(at, ["contest", "start", "cf:2154"]);

    expect(idle.err).toContain("no open contest");
    expect(again.code).not.toBe(0);
    expect(again.err).toContain("local:gempro-training-contest-8");
  });

  it("contest stop lists the problems in order whatever the order of the submits", async () => {
    const at = box();
    await lubu(at, ["contest", "start", "cf:2154"]);
    await lubu(at, ["submit", "contest/189/b.cpp", "ac"]);
    await lubu(at, ["submit", "contest/189/a.cpp", "wa"]);

    const stop = await lubu(at, ["contest", "stop"]);

    expect(stop.out).toBe("contest cf:2154 stopped: 2 attempts\n  cf:2154A: WA\n  cf:2154B: AC\n");
  });

  it("log given a data folder it cannot open fails saying why", async () => {
    const at = box();
    const blocked = { ...at, home: join(put(at.home, "file", "x"), "data") };

    const result = await lubu(blocked, ["log"]);

    expect(result.code).not.toBe(0);
    expect(result.err).toContain("ENOTDIR");
  });

  it("contest start after a stop reopens and says so", async () => {
    const at = box();
    await lubu(at, ["contest", "start", "training 8", "--site", "gempro"]);
    const stopped = await lubu(at, ["contest", "stop"]);

    const again = await lubu(at, ["contest", "start", "training 8", "--site", "gempro"]);

    expect(stopped.out).toContain("stopped: 0 attempts");
    expect(again.out).toContain("reopened");
  });

  it("contest start accepts a codechef contest URL and records its url", async () => {
    const at = box();

    const started = await lubu(at, ["contest", "start", CODECHEF_CONTEST_URL]);

    expect(started.code).toBe(0);
    expect(started.err).toBe("");
    expect(started.out).toContain("contest codechef:DSAMONDAY034 (live) started");
    const db = openDatabase(join(at.home, "lubu.db"));
    await migrateToLatest(db);
    const contest = await db
      .selectFrom("contest")
      .selectAll()
      .where("id", "=", "codechef:DSAMONDAY034")
      .executeTakeFirstOrThrow();
    await db.destroy();
    expect(contest).toMatchObject({
      id: "codechef:DSAMONDAY034",
      site: "codechef",
      name: "DSAMONDAY034",
      url: CODECHEF_CONTEST_URL,
    });
  });

  it("log lists the attempts and the open contest", async () => {
    const at = box();
    const empty = await lubu(at, ["log"]);
    await lubu(at, ["contest", "start", "cf:2154"]);
    await lubu(at, ["submit", "contest/189/a.cpp", "wa"]);
    at.clock.advance(HOUR);
    await lubu(at, ["submit", "contest/189/b.cpp", "ac"]);

    const all = await lubu(at, ["log"]);
    const one = await lubu(at, ["log", "-n", "1"]);
    const filtered = await lubu(at, ["log", "--problem", "cf:2154A"]);

    expect(empty.out).toBe("no attempts yet\n");
    expect(all.out).toContain("open contest: cf:2154");
    expect(all.out.indexOf("cf:2154B")).toBeLessThan(all.out.indexOf("cf:2154A"));
    expect(one.out).not.toContain("cf:2154A");
    expect(filtered.out).not.toContain("cf:2154B");
  });
});
