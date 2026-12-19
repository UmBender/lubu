import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CommanderError } from "commander";
import { sql } from "kysely";
import { afterEach, describe, expect, it } from "vitest";
import { seedAttempt, seedProblem } from "../../tests/fixtures/capture.ts";
import { hermeticGitEnv, cpp } from "../../tests/fixtures/comp-repo.ts";
import { fixtureGet } from "../../tests/fixtures/judges.ts";
import {
  CF_CONTEST_LINK,
  createPendingComp,
  git,
  put,
  state,
} from "../../tests/fixtures/pending-comp.ts";
import { fixedClock } from "../core/clock.ts";
import { parseCommitMessage } from "../ingest/commit-message.ts";
import { sha256Hex } from "../store/code-store.ts";
import { migrateToLatest, openDatabase } from "../store/db.ts";
import { compPath } from "./commit.ts";
import { buildProgram, type ProgramDeps } from "./program.ts";

const dirs: string[] = [];
/** The temporary data folder of the test: `lubu commit` records attempts there. */
let home = "";
const TEMPLATE_WRITEUP = "---\nvideo:\n---\n\n## Experiência no contest\n\n## Soluções\n";

function repo(): string {
  const dir = mkdtempSync(join(tmpdir(), "lubu-commit-cli-"));
  home = mkdtempSync(join(tmpdir(), "lubu-commit-data-"));
  dirs.push(dir, home);
  createPendingComp(dir);
  return dir;
}
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

/** Runs `lubu commit`; each question takes the next answer. */
async function run(
  dir: string,
  args: string[],
  answers?: string[],
  cwd = dir,
  onAsk?: (question: string) => void,
) {
  const io = { out: "", err: "" };
  const questions: string[] = [];
  const deps: ProgramDeps = {
    clock: fixedClock(Date.UTC(2026, 11, 3, 12)),
    env: { ...hermeticGitEnv(), LUBU_HOME: home },
    cwd,
    judgeGet: fixtureGet(),
    sleep: () => Promise.resolve(),
    runner: { agent: "agy", run: () => Promise.reject(new Error("no agent here")) },
    ...(answers === undefined
      ? {}
      : {
          ask: (question: string) => {
            questions.push(question);
            onAsk?.(question);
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
      CF_CONTEST_LINK,
      "--yes",
    ]);

    expect(result.err).toBe("");
    expect(parseCommitMessage(lastMessage(dir))).toMatchObject({
      virtual: true,
      site: "codeforces",
      contest: "cf:2276",
      problems: [{ id: "cf:2276A1", path: "contest/189/a.cpp" }],
      link: CF_CONTEST_LINK,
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

  it("commit given a folder relative to the working folder commits that unit", async () => {
    const dir = repo();

    const result = await run(
      dir,
      ["mail_delivery", "--site", "cses", "--yes"],
      undefined,
      join(dir, "questions"),
    );

    expect(result.err).toBe("");
    expect(git(dir, "log", "-1", "--format=%s").trim()).toBe(
      "feat: add question mail delivery from cses",
    );
  });

  it("commit given a local problem links the README of its unit", async () => {
    const dir = repo();
    put(dir, "questions/mail_delivery/README.md", 'refs: "https://example.org/p/1"\n');

    await run(dir, ["questions/mail_delivery", "--site", "cses", "--yes"]);

    expect(parseCommitMessage(lastMessage(dir))).toMatchObject({
      link: "https://example.org/p/1",
    });
    expect(git(dir, "show", "--name-only", "--format=")).toBe(
      "questions/mail_delivery/README.md\nquestions/mail_delivery/main.cpp\n",
    );
  });

  it("commit given every id by hand writes no contest it cannot know", async () => {
    const dir = repo();

    await run(dir, [
      "contest/189",
      "--site",
      "atcoder",
      "--name",
      "atcoder beginner contest 485",
      "--problem",
      "a=atcoder:abc485_c",
      "--problem",
      "B=atcoder:abc485_d",
      "--yes",
    ]);

    expect(parseCommitMessage(lastMessage(dir))).toMatchObject({
      contest: null,
      problems: [
        { id: "atcoder:abc485_c", path: "contest/189/a.cpp" },
        { id: "atcoder:abc485_d", path: "contest/189/b.cpp" },
      ],
    });
  });

  it("commit given every solution excepted skips the unit", async () => {
    const dir = repo();
    const before = state(dir);

    const result = await run(dir, ["questions/mail_delivery", "--except", "main", "--yes"]);

    expect(result.out).toContain("skipped questions/mail_delivery: every solution is excluded");
    expect(state(dir)).toEqual(before);
  });

  it("commit given an empty contest name without a suggestion skips the unit", async () => {
    const dir = repo();
    const before = state(dir);

    const result = await run(dir, ["contest/189"], ["gempro", ""]);

    expect(result.out).toContain("skipped contest/189: no name");
    expect(state(dir)).toEqual(before);
  });

  it.each<[string, string[], string]>([
    [
      "tem_que_saber/bfs/10/main.cpp",
      [],
      "feat: add question 10 from tem que saber - bfs from gempro",
    ],
    ["gempro/seletiva_2/x/a.cpp", ["--name", "x"], "feat: add contest x from gempro"],
  ])("commit given %s and yes takes the site from the path", async (path, args, title) => {
    const dir = repo();
    put(dir, path, cpp("g"));

    const result = await run(dir, [path.slice(0, path.lastIndexOf("/")), ...args, "--yes"]);

    expect(result.err).toBe("");
    expect(git(dir, "log", "-1", "--format=%s").trim()).toBe(title);
  });

  it("commit given virtual on a question fails and writes nothing", async () => {
    const dir = repo();
    const before = state(dir);

    const result = await run(dir, [
      "questions/mail_delivery",
      "--site",
      "cses",
      "--virtual",
      "--yes",
    ]);

    expect(result.err).toContain("only a contest can be virtual");
    expect(state(dir)).toEqual(before);
  });

  it.each<[Record<string, string>, string | undefined, string]>([
    [{ HOME: "/home/x" }, undefined, "/home/x/comp"],
    [{ HOME: "/home/x" }, "~/other", "/home/x/other"],
    [{}, undefined, "comp"],
    [{}, "rel", "/work/rel"],
  ])("comp path given env %o and path %s is %s", (env, path, expected) => {
    expect(compPath(env, "/work", path)).toBe(expected);
  });

  it("commit records one accepted attempt per problem in the data folder", async () => {
    const dir = repo();

    const result = await run(dir, ["questions/mail_delivery", "--site", "cses", "--yes"]);

    expect(result.err).toBe("");
    expect(result.out).toContain("recorded 1 attempt");
    const db = openDatabase(join(home, "lubu.db"));
    const rows = await db.selectFrom("attempt").selectAll().execute();
    await db.destroy();
    expect(rows).toMatchObject([
      {
        problem_id: "local:cses-mail-delivery",
        origin: "commit",
        verdict: "AC",
        commit_sha: git(dir, "rev-parse", "HEAD").trim(),
        submitted_at: "2026-12-03T12:00:00.000Z",
      },
    ]);
  });

  it("commit of code already submitted as accepted adds no second attempt", async () => {
    const dir = repo();
    const db = openDatabase(join(home, "lubu.db"));
    await migrateToLatest(db);
    await seedAttempt(db, {
      problem: "local:cses-mail-delivery",
      sha: sha256Hex(readFileSync(join(dir, "questions/mail_delivery/main.cpp"))),
    });
    await db.destroy();

    const result = await run(dir, ["questions/mail_delivery", "--site", "cses", "--yes"]);

    expect(result.err).toBe("");
    expect(result.out).toContain("recorded 0 attempt(s), 1 already there");
  });

  it("commit dry run creates no database", async () => {
    const dir = repo();

    await run(dir, ["questions", "--site", "cses", "--dry-run", "--yes"]);

    expect(existsSync(join(home, "lubu.db"))).toBe(false);
  });

  /** A data folder that knows item 10 of the gempro BFS list. */
  async function knowItem() {
    const db = openDatabase(join(home, "lubu.db"));
    await migrateToLatest(db);
    await seedProblem(db, "gempro:tqs-bfs-10", { contest: "gempro:tqs-bfs", idx: "10" });
    await db.updateTable("contest").set({ name: "Tem Que Saber - BFS", kind: "list" }).execute();
    await db.destroy();
  }
  const LIST_ITEM = "tem_que_saber/bfs/10/main.cpp";

  it("commit given a gempro item the database does not know keeps the provisional id", async () => {
    const dir = repo();
    put(dir, LIST_ITEM, cpp("l"));

    const result = await run(dir, ["tem_que_saber/bfs/10", "--yes"]);

    expect(result.err).toBe("");
    expect(parseCommitMessage(lastMessage(dir))?.problems).toEqual([
      { id: "local:gempro-tem-que-saber-bfs-10", path: LIST_ITEM },
    ]);
  });

  it("commit given a problem flag on a known gempro item uses the flag", async () => {
    const dir = repo();
    put(dir, LIST_ITEM, cpp("l"));
    await knowItem();

    const result = await run(dir, [
      "tem_que_saber/bfs/10",
      "--problem",
      "main=gempro:other",
      "--yes",
    ]);

    expect(result.err).toBe("");
    expect(parseCommitMessage(lastMessage(dir))?.problems).toEqual([
      { id: "gempro:other", path: LIST_ITEM },
    ]);
  });

  it("commit dry run of a known gempro item shows the judge id and writes nothing", async () => {
    const dir = repo();
    put(dir, LIST_ITEM, cpp("l"));
    await knowItem();
    const before = state(dir);
    const bytes = readFileSync(join(home, "lubu.db"));

    const result = await run(dir, ["tem_que_saber/bfs/10", "--dry-run", "--yes"]);

    expect(result.err).toBe("");
    expect(result.out).toContain(`Problem: gempro:tqs-bfs-10 ${LIST_ITEM}`);
    expect(state(dir)).toEqual(before);
    expect(readFileSync(join(home, "lubu.db"))).toEqual(bytes);
    expect(existsSync(join(home, "code"))).toBe(false);
  });

  it("commit given a data folder it cannot open fails before committing", async () => {
    const dir = repo();
    const before = state(dir);
    writeFileSync(join(home, "file"), "x");
    home = join(home, "file");

    const result = await run(dir, ["questions/mail_delivery", "--site", "cses", "--yes"]);

    expect(result.code).not.toBe(0);
    expect(state(dir)).toEqual(before);
  });

  it("commit whose attempts cannot be recorded says the import will", async () => {
    const dir = repo();
    const db = openDatabase(join(home, "lubu.db"));
    await migrateToLatest(db);
    await sql`create trigger refuse before insert on attempt
      begin select raise(abort, 'refused'); end`.execute(db);
    await db.destroy();

    const result = await run(dir, ["questions/mail_delivery", "--site", "cses", "--yes"]);

    expect(result.code).not.toBe(0);
    expect(result.err).toContain("lubu import comp");
    expect(count(dir)).toBe(2);
  });

  it("commit with nothing pending says so", async () => {
    const dir = repo();
    git(dir, "add", "-A");
    git(dir, "commit", "-q", "-m", "all");

    const result = await run(dir, []);

    expect(result.code).toBe(0);
    expect(result.out).toContain("nothing to commit");
  });

  it("commit given an L8 codechef contest with writeup and draw commits without flags", async () => {
    const dir = repo();
    put(dir, "contest/codechef/START268B/INCMEX.cpp", cpp("incmex"));
    put(dir, "contest/codechef/START268B/MAXIMAOP.cpp", cpp("maximaop"));
    put(dir, "contest/codechef/START268B/writeup.md", "---\nvideo: https://example.org/v/1\n---\n");
    put(dir, "contest/codechef/START268B/notes.draw", "diagram");

    const result = await run(dir, ["contest/codechef/START268B", "--yes"]);

    expect(result.code).toBe(0);
    expect(result.err).toBe("");
    const msg = git(dir, "log", "-1", "--format=%B");
    expect(msg).toContain("Contest: codechef:START268B");
    expect(msg).toContain("Problem: codechef:INCMEX contest/codechef/START268B/INCMEX.cpp");
    expect(msg).toContain("Problem: codechef:MAXIMAOP contest/codechef/START268B/MAXIMAOP.cpp");
    const files = git(dir, "show", "--name-only", "--format=", "HEAD").trim().split("\n");
    expect(files).toEqual([
      "contest/codechef/START268B/INCMEX.cpp",
      "contest/codechef/START268B/MAXIMAOP.cpp",
      "contest/codechef/START268B/notes.draw",
      "contest/codechef/START268B/writeup.md",
    ]);
  });

  it("commit given default notes warns before confirming and leaves them out", async () => {
    const dir = repo();
    put(dir, "contest/cf/2297/a.cpp", cpp("cf-a"));
    put(dir, "contest/cf/2297/writeup.md", TEMPLATE_WRITEUP);
    put(dir, "contest/cf/2297/sketch.draw", "");

    const dry = await run(dir, ["contest/cf/2297", "--dry-run", "--yes"]);
    const refused = await run(dir, ["contest/cf/2297"], ["n"]);
    const before = count(dir);
    const done = await run(dir, ["contest/cf/2297", "--yes"]);

    expect(dry.out).toContain("warning: default writeup left out: contest/cf/2297/writeup.md");
    expect(dry.out).toContain("warning: default draw left out: contest/cf/2297/sketch.draw");
    expect(refused.out.indexOf("warning: default writeup left out")).toBeGreaterThan(-1);
    expect(refused.out.indexOf("warning: default writeup left out")).toBeLessThan(
      refused.out.indexOf("skipped contest/cf/2297: not confirmed"),
    );
    expect(count(dir)).toBe(before + 1);
    expect(done.code).toBe(0);
    expect(done.out).toContain("warning: default draw left out: contest/cf/2297/sketch.draw");
    const files = git(dir, "show", "--name-only", "--format=", "HEAD").trim().split("\n");
    expect(files).toEqual(["contest/cf/2297/a.cpp"]);
    expect(git(dir, "status", "--porcelain", "--untracked-files=all")).not.toContain(
      "contest/cf/2297/sketch.draw",
    );
  });

  it("commit given except on a default note or the writeup accepts it without warnings", async () => {
    const dir = repo();
    put(dir, "contest/cf/2297/a.cpp", cpp("cf-a"));
    put(dir, "contest/cf/2297/sketch.draw", "");
    put(dir, "contest/cf/2298/a.cpp", cpp("cf-b"));
    put(dir, "contest/cf/2298/writeup.md", "Greedy, no header.\n");

    const draw = await run(dir, ["contest/cf/2297", "--except", "sketch.draw", "--yes"]);
    const writeup = await run(dir, ["contest/cf/2298", "--except", "writeup.md", "--yes"]);

    expect(draw.code).toBe(0);
    expect(draw.out).not.toContain("warning:");
    expect(writeup.code).toBe(0);
    expect(writeup.out).not.toContain("warning:");
    const files = git(dir, "show", "--name-only", "--format=", "HEAD").trim().split("\n");
    expect(files).toEqual(["contest/cf/2298/a.cpp"]);
  });

  it("commit given default notes deletes them after committing", async () => {
    const dir = repo();
    put(dir, "contest/cf/2297/a.cpp", cpp("cf-a"));
    put(dir, "contest/cf/2297/writeup.md", TEMPLATE_WRITEUP);
    put(dir, "contest/cf/2297/sketch.draw", "");
    put(dir, "contest/cf/2297/notes.draw", "diagram");

    const result = await run(dir, ["contest/cf/2297"], ["", "", "y"]);
    expect(result.questions.at(-1)).toBe("commit contest/cf/2297? [y/N] ");

    expect(result.code).toBe(0);
    expect(result.out).toContain("deleted default draw: contest/cf/2297/sketch.draw");
    expect(result.out).toContain("deleted default writeup: contest/cf/2297/writeup.md");
    expect(existsSync(join(dir, "contest/cf/2297/sketch.draw"))).toBe(false);
    expect(existsSync(join(dir, "contest/cf/2297/writeup.md"))).toBe(false);
    expect(existsSync(join(dir, "contest/cf/2297/notes.draw"))).toBe(true);
    expect(git(dir, "status", "--porcelain", "--untracked-files=all")).not.toContain(
      "contest/cf/2297",
    );
  });

  it("commit given default notes and a dry run or a refusal keeps them", async () => {
    const dir = repo();
    put(dir, "contest/cf/2297/a.cpp", cpp("cf-a"));
    put(dir, "contest/cf/2297/writeup.md", TEMPLATE_WRITEUP);
    put(dir, "contest/cf/2297/sketch.draw", "");

    const dry = await run(dir, ["contest/cf/2297", "--dry-run", "--yes"]);
    const refused = await run(dir, ["contest/cf/2297"], ["", "", "n"]);

    expect(refused.out).toContain("skipped contest/cf/2297: not confirmed");
    expect(dry.out).not.toContain("deleted default");
    expect(refused.out).not.toContain("deleted default");
    expect(existsSync(join(dir, "contest/cf/2297/sketch.draw"))).toBe(true);
    expect(existsSync(join(dir, "contest/cf/2297/writeup.md"))).toBe(true);
  });

  it("commit given a tracked default writeup or an excepted draw keeps them", async () => {
    const dir = repo();
    put(dir, "contest/cf/2297/a.cpp", cpp("cf-a"));
    put(dir, "contest/cf/2297/writeup.md", "---\nvideo: https://example.org/v/1\n---\n");
    await run(dir, ["contest/cf/2297", "--yes"]);
    put(dir, "contest/cf/2297/b.cpp", cpp("cf-b"));
    put(dir, "contest/cf/2297/writeup.md", TEMPLATE_WRITEUP);
    put(dir, "contest/cf/2297/sketch.draw", "");

    const result = await run(dir, ["contest/cf/2297", "--except", "sketch.draw", "--yes"]);

    expect(result.code).toBe(0);
    expect(result.out).not.toContain("deleted default");
    expect(readFileSync(join(dir, "contest/cf/2297/writeup.md"), "utf8")).toBe(TEMPLATE_WRITEUP);
    expect(existsSync(join(dir, "contest/cf/2297/sketch.draw"))).toBe(true);
    expect(git(dir, "status", "--porcelain")).not.toContain(" D ");
  });

  it("commit given a default note edited before confirming keeps it", async () => {
    const dir = repo();
    put(dir, "contest/cf/2297/a.cpp", cpp("cf-a"));
    put(dir, "contest/cf/2297/sketch.draw", "");

    const result = await run(dir, ["contest/cf/2297"], ["", "", "y"], dir, (question) => {
      if (question.startsWith("commit "))
        put(dir, "contest/cf/2297/sketch.draw", "drawn while waiting");
    });

    expect(result.code).toBe(0);
    expect(result.out).toContain("committed contest/cf/2297");
    expect(result.out).not.toContain("deleted default");
    expect(readFileSync(join(dir, "contest/cf/2297/sketch.draw"), "utf8")).toBe(
      "drawn while waiting",
    );
  });

  it("commit given a writeup without video warns and commits it", async () => {
    const dir = repo();
    put(dir, "contest/cf/2297/a.cpp", cpp("cf-a"));
    put(dir, "contest/cf/2297/writeup.md", TEMPLATE_WRITEUP + "\nGreedy.\n");

    const result = await run(dir, ["contest/cf/2297", "--yes"]);

    expect(result.code).toBe(0);
    expect(result.out).toContain(
      "warning: contest/cf/2297 has no video (video: is empty in writeup.md)",
    );
    const files = git(dir, "show", "--name-only", "--format=", "HEAD").trim().split("\n");
    expect(files).toEqual(["contest/cf/2297/a.cpp", "contest/cf/2297/writeup.md"]);
  });

  it("commit given L8 cf and atcoder contests infers exact ids and contest trailers", async () => {
    const dir = repo();
    put(dir, "contest/cf/2293/a.cpp", cpp("cf-a"));
    put(dir, "contest/atcoder/abc488/b.cpp", cpp("ac-b"));

    const cfRes = await run(dir, ["contest/cf/2293", "--yes"]);
    expect(cfRes.code).toBe(0);
    const cfMsg = git(dir, "log", "-1", "--format=%B");
    expect(cfMsg).toContain("Contest: cf:2293");
    expect(cfMsg).toContain("Problem: cf:2293A contest/cf/2293/a.cpp");

    const acRes = await run(dir, ["contest/atcoder/abc488", "--yes"]);
    expect(acRes.code).toBe(0);
    const acMsg = git(dir, "log", "-1", "--format=%B");
    expect(acMsg).toContain("Contest: atcoder:abc488");
    expect(acMsg).toContain("Problem: atcoder:abc488_b contest/atcoder/abc488/b.cpp");
  });

  it("commit interactively on an L8 contest suggests site and contest code", async () => {
    const dir = repo();
    put(dir, "contest/cf/2293/a.cpp", cpp("cf-a"));

    const res = await run(dir, ["contest/cf/2293"], ["", "", "y"]);

    expect(res.code).toBe(0);
    expect(res.questions[0]).toContain("[cf]");
    expect(res.questions[1]).toContain("[2293]");
    expect(git(dir, "log", "-1", "--format=%B")).toContain("Contest: cf:2293");
  });
});
