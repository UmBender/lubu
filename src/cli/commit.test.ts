import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CommanderError } from "commander";
import { afterEach, describe, expect, it } from "vitest";
import { hermeticGitEnv, cpp } from "../../tests/fixtures/comp-repo.ts";
import { fixtureGet } from "../../tests/fixtures/judges.ts";
import { createPendingComp, git, put, state } from "../../tests/fixtures/pending-comp.ts";
import { fixedClock } from "../core/clock.ts";
import { parseCommitMessage } from "../ingest/commit-message.ts";
import { buildProgram, type ProgramDeps } from "./program.ts";

const dirs: string[] = [];
function repo(): string {
  const dir = mkdtempSync(join(tmpdir(), "lubu-commit-cli-"));
  dirs.push(dir);
  createPendingComp(dir);
  return dir;
}
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

/** Runs `lubu commit`; each question takes the next answer. */
async function run(dir: string, args: string[], answers?: string[]) {
  const io = { out: "", err: "" };
  const questions: string[] = [];
  const deps: ProgramDeps = {
    clock: fixedClock(Date.UTC(2026, 11, 3, 12)),
    env: hermeticGitEnv(),
    cwd: dir,
    judgeGet: fixtureGet(),
    sleep: () => Promise.resolve(),
    runner: { agent: "agy", run: () => Promise.reject(new Error("no agent here")) },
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
  let code = 0;
  try {
    await program.parseAsync(["commit", "--path", dir, ...args], { from: "user" });
  } catch (error) {
    if (!(error instanceof CommanderError)) throw error;
    code = error.exitCode;
  }
  return { ...io, code, questions };
}

const lastMessage = (dir: string) => git(dir, "log", "-1", "--format=%B");
const count = (dir: string) => Number(git(dir, "rev-list", "--count", "HEAD").trim());

describe("lubu commit", () => {
  it("commit given a contest with flags and yes commits it with standard trailers", async () => {
    const dir = repo();

    const result = await run(dir, [
      "contest/189",
      "--site",
      "atcoder",
      "--name",
      "atcoder beginner contest 485",
      "--yes",
    ]);

    expect(result.err).toBe("");
    expect(result.code).toBe(0);
    expect(parseCommitMessage(lastMessage(dir))).toEqual({
      kind: "contest",
      virtual: false,
      site: "atcoder",
      name: "atcoder beginner contest 485",
      list: null,
      contest: "atcoder:abc485",
      problems: [
        { id: "atcoder:abc485_a", path: "contest/189/a.cpp" },
        { id: "atcoder:abc485_b", path: "contest/189/b.cpp" },
      ],
      link: null,
      solvedAt: "2026-12-03",
    });
    expect(git(dir, "log", "-1", "--format=%(trailers:key=Lubu-Commit,valueonly)").trim()).toBe(
      "1",
    );
    expect(result.out).toContain("contest/189/c.cpp");
    expect(count(dir)).toBe(2);
  });

  it("commit given except date contest problem link and virtual applies them", async () => {
    const dir = repo();

    const result = await run(dir, [
      "contest/189",
      "--site",
      "cf",
      "--name",
      "Codeforces Round 1065 Div.3",
      "--contest",
      "2276",
      "--virtual",
      "--except",
      "b",
      "--problem",
      "a.cpp=cf:2276A1",
      "--date",
      "2026-12-01",
      "--link",
      "https://codeforces.com/contest/2276",
      "--yes",
    ]);

    expect(result.err).toBe("");
    expect(parseCommitMessage(lastMessage(dir))).toMatchObject({
      virtual: true,
      site: "codeforces",
      contest: "cf:2276",
      problems: [{ id: "cf:2276A1", path: "contest/189/a.cpp" }],
      link: "https://codeforces.com/contest/2276",
      solvedAt: "2026-12-01",
    });
    expect(git(dir, "status", "--porcelain", "--untracked-files=all")).toContain(
      "contest/189/b.cpp",
    );
  });

  it("commit asking questions suggests the next contest and makes one commit per unit", async () => {
    const dir = repo();

    const result = await run(
      dir,
      [],
      [
        "atcoder",
        "",
        "y",
        "cses",
        "",
        "y",
        "", // questions/old: no site, skipped
      ],
    );

    expect(result.err).toBe("");
    expect(result.questions.join("\n")).toContain("atcoder beginner contest 484");
    expect(count(dir)).toBe(3);
    expect(git(dir, "log", "--format=%s", "-2")).toBe(
      "feat: add question mail delivery from cses\nfeat: add contest atcoder beginner contest 484 from atcoder\n",
    );
    expect(result.out).toContain("skipped questions/old");
  });

  it("commit given a gempro list asks for the list name", async () => {
    const dir = repo();
    put(dir, "tem_que_saber/bfs/10/main.cpp", cpp("l"));

    const result = await run(dir, ["tem_que_saber/bfs/10"], ["", "tem que saber - bfs", "y"]);

    expect(result.err).toBe("");
    expect(git(dir, "log", "-1", "--format=%s").trim()).toBe(
      "feat: add question 10 from tem que saber - bfs from gempro",
    );
  });

  it("commit declined at the confirmation writes nothing", async () => {
    const dir = repo();
    const before = state(dir);

    const result = await run(dir, ["questions/mail_delivery"], ["cses", "", "n"]);

    expect(result.code).toBe(0);
    expect(state(dir)).toEqual(before);
  });

  it("commit dry run shows the message and files and writes nothing", async () => {
    const dir = repo();
    const before = state(dir);

    const result = await run(dir, ["questions", "--site", "cses", "--dry-run", "--yes"]);

    expect(result.out).toContain("feat: add question mail delivery from cses");
    expect(result.out).toContain("questions/old/main.cpp");
    expect(result.out).toContain("dry run: nothing was written");
    expect(state(dir)).toEqual(before);
  });

  it("commit given yes and a unit without data fails before committing any", async () => {
    const dir = repo();
    const before = state(dir);

    const result = await run(dir, ["--site", "cses", "--yes"]);

    expect(result.code).not.toBe(0);
    expect(result.err).toContain("contest/189");
    expect(result.err).toContain("--name");
    expect(state(dir)).toEqual(before);
  });

  it("commit given something staged refuses and writes nothing", async () => {
    const dir = repo();
    git(dir, "add", "icpc_prep/2026/a.cpp");
    const before = state(dir);

    const result = await run(dir, ["questions", "--site", "cses", "--yes"]);

    expect(result.code).not.toBe(0);
    expect(result.err).toContain("staged");
    expect(state(dir)).toEqual(before);
  });

  it.each<[string[], string]>([
    [["nowhere", "--yes"], "nowhere"],
    [["--name", "x", "--yes"], "one unit"],
    [["contest/189", "--date", "1/2/2026", "--yes"], "YYYY-MM-DD"],
    [["contest/189", "--site", "cses", "--name", "x", "--except", "z", "--yes"], "z"],
    [["contest/189", "--site", "cses", "--name", "x", "--problem", "a", "--yes"], "<file>=<id>"],
    [["contest/189", "--site", "cses", "--name", "x", "--problem", "a=bad", "--yes"], "bad"],
    [["contest/189", "--site", "obi", "--name", "x", "--contest", "12", "--yes"], "<site>:<code>"],
    [["contest/189", "--site", "x from y", "--name", "x", "--yes"], "from"],
    [["contest/189"], "--yes"],
  ])("commit given %o fails mentioning %s", async (args, mention) => {
    const dir = repo();
    const before = state(dir);

    const result = await run(dir, args);

    expect(result.code).not.toBe(0);
    expect(result.err).toContain(mention);
    expect(state(dir)).toEqual(before);
  });

  it("commit with nothing pending says so", async () => {
    const dir = repo();
    git(dir, "add", "-A");
    git(dir, "commit", "-q", "-m", "all");

    const result = await run(dir, []);

    expect(result.code).toBe(0);
    expect(result.out).toContain("nothing to commit");
  });
});
