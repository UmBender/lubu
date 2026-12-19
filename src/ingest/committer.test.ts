import { chmodSync, mkdtempSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { attemptRows, cleanup, sandbox, seedAttempt } from "../../tests/fixtures/capture.ts";
import { createRepo, hermeticGitEnv, cpp } from "../../tests/fixtures/comp-repo.ts";
import {
  CF_PROBLEM_LINK,
  createPendingComp,
  git,
  put,
  state,
} from "../../tests/fixtures/pending-comp.ts";
import { fixedClock } from "../core/clock.ts";
import { sha256Hex } from "../store/code-store.ts";
import { importComp } from "./comp-import.ts";
import { buildCommitMessage, type CommitPlan } from "./commit-message.ts";
import { recordCommit } from "./commit-record.ts";
import {
  commitUnit,
  contestId,
  lastContestName,
  nextContestName,
  pendingChanges,
  problemFor,
  StagedError,
} from "./committer.ts";
import { loadImportRules } from "./config.ts";

const TEMPLATE_WRITEUP = "---\nvideo:\n---\n\n## Experiência no contest\n\n## Soluções\n";

const dirs: string[] = [];
function repo(): string {
  const dir = mkdtempSync(join(tmpdir(), "lubu-commit-"));
  dirs.push(dir);
  createPendingComp(dir);
  return dir;
}
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

const ENV = hermeticGitEnv();
const RULES = loadImportRules();

describe("committer", () => {
  it("pending changes groups main solutions and readmes by unit in order", () => {
    const changes = pendingChanges(repo(), ENV, RULES);

    expect(changes.staged).toEqual([]);
    expect(changes.units.map((u) => [u.unit, u.kind, u.files])).toEqual([
      [
        "contest/189",
        "contest",
        ["contest/189/README.md", "contest/189/a.cpp", "contest/189/b.cpp"],
      ],
      ["questions/mail_delivery", "question", ["questions/mail_delivery/main.cpp"]],
      ["questions/old", "question", ["questions/old/main.cpp"]],
    ]);
  });

  it("pending changes lists what it leaves out with the reason and keeps the files", () => {
    const dir = repo();

    const left = pendingChanges(dir, ENV, RULES).leftOut;

    expect(left.map((f) => f.path)).toEqual([
      "contest/189/c.cpp",
      "contest/189/combined.cpp",
      "contest/189/m",
      "icpc_prep/2026/a.cpp",
    ]);
    expect(left.find((f) => f.path === "contest/189/c.cpp")?.reason).toContain("no output");
    expect(git(dir, "status", "--porcelain", "--untracked-files=all")).toContain("contest/189/m");
  });

  it("pending changes marks virtual contests and gempro lists from the path", () => {
    const dir = repo();
    put(dir, "contest/virtual/8/a.cpp", cpp("v"));
    put(dir, "tem_que_saber/bfs/10/main.cpp", cpp("l"));

    const units = pendingChanges(dir, ENV, RULES).units;

    expect(units.find((u) => u.unit === "contest/virtual/8")?.virtual).toBe(true);
    expect(units.find((u) => u.unit === "tem_que_saber/bfs/10")?.kind).toBe("list");
  });

  it.each<[string, string, string, string | null, string]>([
    ["atcoder", "atcoder beginner contest 485", "contest/189/a.cpp", null, "atcoder:abc485_a"],
    ["codeforces", "codeforces round 1065 div.3", "contest/189/a.cpp", "cf:2276", "cf:2276A"],
    ["codechef", "starters 266", "contest/189/a.cpp", "codechef:START266", "codechef:START266A"],
    [
      "gempro",
      "training contest 8",
      "contest/189/a.cpp",
      null,
      "local:gempro-training-contest-8-a",
    ],
    ["vjudge", "regional 2020", "contest/189/b.cpp", null, "local:vjudge-regional-2020-b"],
    ["cses", "mail delivery", "questions/mail_delivery/main.cpp", null, "local:cses-mail-delivery"],
  ])("problem for %s %s gives the id the importer would give", (site, name, path, contest, id) => {
    const kind = path.startsWith("contest/") ? "contest" : "question";

    const problem = problemFor({
      kind,
      virtual: false,
      site,
      name,
      list: null,
      contest,
      path,
      readmeUrl: null,
    });

    expect(problem.id).toBe(id);
  });

  it("problem for a readme link gives the exact judge id", () => {
    const problem = problemFor({
      kind: "question",
      virtual: false,
      site: "codeforces",
      name: "watermelon",
      list: null,
      contest: null,
      path: "questions/watermelon/main.cpp",
      readmeUrl: CF_PROBLEM_LINK,
    });

    expect(problem.id).toBe("cf:4A");
  });

  it("next contest name increments the first number keeping its width", () => {
    expect(nextContestName("atcoder beginner contest 483")).toBe("atcoder beginner contest 484");
    expect(nextContestName("codeforces round 1065 div.3")).toBe("codeforces round 1066 div.3");
    expect(nextContestName("weekday contest 0109 beta")).toBe("weekday contest 0110 beta");
    expect(nextContestName("seletiva")).toBeNull();
  });

  it("last contest name finds the newest contest of the site in the history", () => {
    const dir = repo();
    expect(lastContestName(dir, ENV, "atcoder")).toBe("atcoder beginner contest 483");
    expect(lastContestName(dir, ENV, "gempro")).toBeNull();
  });

  it("pending changes leaves out links, lone readmes, stray files and new auxiliaries", () => {
    const dir = repo();
    put(dir, "contest/179/a/main.cpp", cpp("another a"));
    put(dir, "questions/lonely/README.md", "# lonely\n");
    put(dir, "scratch/x.cpp", cpp("scratch"));
    symlinkSync("main.cpp", join(dir, "questions/mail_delivery/link.cpp"));

    const changes = pendingChanges(dir, ENV, RULES);

    const reason = (path: string) => changes.leftOut.find((f) => f.path === path)?.reason;
    expect(reason("contest/179/a/main.cpp")).toContain("auxiliary");
    expect(reason("questions/lonely/README.md")).toContain("no pending solution");
    expect(reason("scratch/x.cpp")).toContain("outside every folder layout");
    expect(reason("questions/mail_delivery/link.cpp")).toBe("not a regular file");
    expect(changes.units.map((u) => u.unit)).not.toContain("contest/179");
  });

  it("pending changes leaves out a deleted solution", () => {
    const dir = repo();
    rmSync(join(dir, "contest/179/a.cpp"));

    const left = pendingChanges(dir, ENV, RULES).leftOut;

    expect(left.find((f) => f.path === "contest/179/a.cpp")?.reason).toContain("deleted");
  });

  it("pending changes reads the readme next to a solution before the unit one", () => {
    const dir = repo();
    put(dir, "contest/13/README.md", 'refs: "https://example.org/unit"\n');
    put(dir, "contest/13/a/README.md", 'refs: "https://example.org/a"\n');
    put(dir, "contest/13/a/main.cpp", cpp("13a"));
    put(dir, "contest/13/b/main.cpp", cpp("13b"));

    const unit = pendingChanges(dir, ENV, RULES).units.find((u) => u.unit === "contest/13");

    expect(unit?.mains.map((m) => m.readmeUrl)).toEqual([
      "https://example.org/a",
      "https://example.org/unit",
    ]);
    expect(unit?.files).toEqual([
      "contest/13/README.md",
      "contest/13/a/README.md",
      "contest/13/a/main.cpp",
      "contest/13/b/main.cpp",
    ]);
  });

  it("pending changes includes writeup.md and draw files with their unit", () => {
    const dir = repo();
    put(dir, "contest/codechef/START268B/INCMEX.cpp", cpp("incmex"));
    put(dir, "contest/codechef/START268B/writeup.md", "---\nvideo: https://example.org/v/1\n---\n");
    put(dir, "contest/codechef/START268B/notes.draw", "diagram");

    const changes = pendingChanges(dir, ENV, RULES);
    const unit = changes.units.find((u) => u.unit === "contest/codechef/START268B");

    expect(unit?.files).toEqual([
      "contest/codechef/START268B/INCMEX.cpp",
      "contest/codechef/START268B/notes.draw",
      "contest/codechef/START268B/writeup.md",
    ]);
    expect(changes.leftOut.map((f) => f.path)).not.toContain(
      "contest/codechef/START268B/writeup.md",
    );
    expect(changes.leftOut.map((f) => f.path)).not.toContain(
      "contest/codechef/START268B/notes.draw",
    );
  });

  it("pending changes given a template writeup and an empty draw leaves them out with warnings", () => {
    const dir = repo();
    put(dir, "contest/cf/2297/a.cpp", cpp("a"));
    put(
      dir,
      "contest/cf/2297/writeup.md",
      TEMPLATE_WRITEUP.replace("## Soluções", "## Soluções   ") + "\n\n",
    );
    put(dir, "contest/cf/2297/sketch.draw", "");
    put(dir, "contest/cf/2297/blank.draw", "  \n");
    put(dir, "contest/cf/2297/notes.draw", "diagram");

    const changes = pendingChanges(dir, ENV, RULES);
    const unit = changes.units.find((u) => u.unit === "contest/cf/2297");
    const reason = (path: string) => changes.leftOut.find((f) => f.path === path)?.reason;

    expect(unit?.files).toEqual(["contest/cf/2297/a.cpp", "contest/cf/2297/notes.draw"]);
    expect(reason("contest/cf/2297/writeup.md")).toBe("default writeup: only the template");
    expect(reason("contest/cf/2297/sketch.draw")).toBe("default draw: only the template");
    expect(reason("contest/cf/2297/blank.draw")).toBe("default draw: only the template");
    expect(unit?.warnings).toEqual([
      "default draw left out: contest/cf/2297/blank.draw",
      "default draw left out: contest/cf/2297/sketch.draw",
      "default writeup left out: contest/cf/2297/writeup.md",
    ]);
  });

  it("pending changes given a writeup without video keeps it and warns", () => {
    const dir = repo();
    put(dir, "contest/cf/2297/a.cpp", cpp("a"));
    put(dir, "contest/cf/2297/writeup.md", TEMPLATE_WRITEUP + "\nGreedy on the prefix.\n");
    put(dir, "contest/cf/2298/a.cpp", cpp("b"));
    put(dir, "contest/cf/2298/writeup.md", "# Notas\nSem cabeçalho.\n");
    put(dir, "contest/cf/2299/a.cpp", cpp("c"));
    put(
      dir,
      "contest/cf/2299/writeup.md",
      '---\nvideo: "https://example.org/v/1"\n---\n\nTexto.\n',
    );

    const changes = pendingChanges(dir, ENV, RULES);
    const unit = (name: string) => changes.units.find((u) => u.unit === name);

    expect(unit("contest/cf/2297")?.files).toContain("contest/cf/2297/writeup.md");
    expect(unit("contest/cf/2297")?.warnings).toEqual([
      "contest/cf/2297 has no video (video: is empty in writeup.md)",
    ]);
    expect(unit("contest/cf/2298")?.warnings).toEqual([
      "contest/cf/2298 has no video (video: is empty in writeup.md)",
    ]);
    expect(unit("contest/cf/2299")?.files).toContain("contest/cf/2299/writeup.md");
    expect(unit("contest/cf/2299")?.warnings).toEqual([]);
  });

  it("pending changes given a lone template writeup keeps the lone reason", () => {
    const dir = repo();
    put(dir, "contest/999/writeup.md", TEMPLATE_WRITEUP);
    put(dir, "contest/999/sketch.draw", "");

    const changes = pendingChanges(dir, ENV, RULES);
    const reason = (path: string) => changes.leftOut.find((f) => f.path === path)?.reason;

    expect(reason("contest/999/writeup.md")).toContain("no pending solution");
    expect(reason("contest/999/sketch.draw")).toContain("no pending solution");
  });

  it("pending changes leaves lone writeup.md and draw files out", () => {
    const dir = repo();
    put(dir, "contest/999/writeup.md", "# lonely writeup\n");
    put(dir, "contest/999/notes.draw", "diagram");

    const changes = pendingChanges(dir, ENV, RULES);
    const reason = (path: string) => changes.leftOut.find((f) => f.path === path)?.reason;

    expect(reason("contest/999/writeup.md")).toContain("no pending solution");
    expect(reason("contest/999/notes.draw")).toContain("no pending solution");
  });

  it.each<[string, string]>([
    ["questions", "not the top folder"],
    ["..", "not a git repository"],
  ])("pending changes given the folder %s fails", (folder, message) => {
    const dir = repo();

    expect(() => pendingChanges(join(dir, folder), ENV, RULES)).toThrow(message);
  });

  it.each<[string, string, string]>([
    ["codeforces", "2276", "cf:2276"],
    ["atcoder", "atcoder:abc485", "atcoder:abc485"],
    ["obi", "obi:2024", "obi:2024"],
  ])("contest id of %s %s is %s", (site, text, id) => {
    expect(contestId(site, text)).toBe(id);
  });

  it.each<[string, string, string]>([
    ["atcoder", "cf:2276", "atcoder:<code>"],
    ["cses", "12", "<site>:<code>"],
  ])("contest id of %s given %s fails", (site, text, message) => {
    expect(() => contestId(site, text)).toThrow(message);
  });

  it("problem for a path outside every layout fails", () => {
    expect(() =>
      problemFor({
        kind: "question",
        virtual: false,
        site: "cses",
        name: "x",
        list: null,
        contest: null,
        path: "x.cpp",
        readmeUrl: null,
      }),
    ).toThrow("outside every folder layout");
  });

  it("last contest name skips questions and infers the site from the name", () => {
    const dir = mkdtempSync(join(tmpdir(), "lubu-commit-history-"));
    dirs.push(dir);
    const date = "2026-01-01T12:00:00-03:00";
    createRepo(dir, [
      { subject: "add: contest atcoder beginner contest 406", date, write: { a: "1" } },
      { subject: "add: contest seletiva", date, write: { a: "2" } },
      { subject: "add: question frog from atcoder", date, write: { a: "3" } },
      { subject: "notes", date, write: { a: "4" } },
    ]);

    expect(lastContestName(dir, ENV, "atcoder")).toBe("atcoder beginner contest 406");
  });

  it("last contest name given a repository without commits is null", () => {
    const dir = mkdtempSync(join(tmpdir(), "lubu-commit-empty-"));
    dirs.push(dir);
    createRepo(dir, []);

    expect(lastContestName(dir, ENV, "atcoder")).toBeNull();
  });

  it("commit unit given a refusing hook says the files stay staged", () => {
    const dir = repo();
    put(dir, ".git/hooks/pre-commit", "#!/bin/sh\nexit 1\n");
    chmodSync(join(dir, ".git/hooks/pre-commit"), 0o755);

    expect(() => commitUnit(dir, ENV, ["questions/mail_delivery/main.cpp"], "x\n")).toThrow(
      "stay staged",
    );
    expect(git(dir, "diff", "--cached", "--name-only")).toBe("questions/mail_delivery/main.cpp\n");
  });

  it("commit unit commits only its files with the given message and no extra author", () => {
    const dir = repo();

    commitUnit(
      dir,
      ENV,
      ["questions/mail_delivery/main.cpp"],
      "feat: add question mail delivery from cses\n",
    );

    expect(git(dir, "show", "--name-only", "--format=%s|%an|%b")).toBe(
      "feat: add question mail delivery from cses|Fixture|\n\nquestions/mail_delivery/main.cpp\n",
    );
    expect(git(dir, "diff", "--cached", "--name-only")).toBe("");
  });

  it("commit unit given a file name with a glob character adds only that file", () => {
    const dir = repo();
    put(dir, "questions/star/*.cpp", cpp("star"));
    put(dir, "questions/star/main.cpp", cpp("main"));

    commitUnit(dir, ENV, ["questions/star/*.cpp"], "x\n");

    expect(git(dir, "show", "--name-only", "--format=")).toBe("questions/star/*.cpp\n");
  });

  it("commit unit given something already staged refuses and changes nothing", () => {
    const dir = repo();
    git(dir, "add", "icpc_prep/2026/a.cpp");
    const before = state(dir);

    expect(() => commitUnit(dir, ENV, ["questions/mail_delivery/main.cpp"], "x\n")).toThrow(
      StagedError,
    );
    expect(state(dir)).toEqual(before);
  });
});

const PLAN: CommitPlan = {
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
};
const FILES = PLAN.problems.map((p) => p.path);

describe("commit record", () => {
  afterEach(cleanup);

  async function committed() {
    const dir = repo();
    const box = await sandbox();
    const sha = commitUnit(dir, ENV, FILES, buildCommitMessage(PLAN));
    const options = {
      repo: dir,
      env: ENV,
      rules: RULES,
      db: box.db,
      dataDir: box.dataDir,
      clock: fixedClock(Date.UTC(2026, 11, 3, 12)),
    };
    return { dir, box, sha, options };
  }

  it("commit unit returns the hash of the new commit", async () => {
    const { dir, sha } = await committed();

    expect(git(dir, "rev-parse", "HEAD").trim()).toBe(sha);
  });

  it("record commit stores an accepted attempt per problem with commit code and date", async () => {
    const { box, sha, options } = await committed();

    const result = await recordCommit(options, PLAN, sha);

    expect(result).toEqual({ added: 2, present: 0 });
    const rows = await attemptRows(box.db);
    expect(rows).toMatchObject(
      PLAN.problems.map((p, i) => ({
        problem_id: p.id,
        origin: "commit",
        verdict: "AC",
        verdict_presumed: 1,
        submitted_at_precision: "day",
        language: "C++",
        code_sha256: sha256Hex(Buffer.from(cpp(i === 0 ? "189a" : "189b"))),
        source_ref: p.path,
        commit_sha: sha,
        identity_confidence: "exact",
      })),
    );
    expect(rows[0]?.submitted_at).toBe("2026-12-03T12:00:00.000Z");
    expect(await box.db.selectFrom("contest").select("id").executeTakeFirstOrThrow()).toEqual({
      id: "atcoder:abc485",
    });
  });

  it("record commit given an accepted submit of the same code adds no second attempt", async () => {
    const { box, sha, options } = await committed();
    await seedAttempt(box.db, {
      problem: "atcoder:abc485_a",
      verdict: "AC",
      sha: sha256Hex(Buffer.from(cpp("189a"))),
    });
    await seedAttempt(box.db, {
      problem: "atcoder:abc485_b",
      verdict: "WA",
      sha: sha256Hex(Buffer.from(cpp("189b"))),
    });

    const result = await recordCommit(options, PLAN, sha);

    expect(result).toEqual({ added: 1, present: 1 });
    expect((await attemptRows(box.db)).map((a) => [a.origin, a.verdict, a.commit_sha])).toEqual([
      ["submit", "AC", sha],
      ["submit", "WA", null],
      ["commit", "AC", sha],
    ]);
  });

  it("record commit twice and a later import add nothing", async () => {
    const { dir, box, sha, options } = await committed();
    await recordCommit(options, PLAN, sha);
    const before = await attemptRows(box.db);

    const again = await recordCommit(options, PLAN, sha);
    const report = await importComp({
      repo: dir,
      ref: "HEAD",
      env: ENV,
      rules: RULES,
      overrides: [],
      db: box.db,
      dataDir: box.dataDir,
      clock: options.clock,
    });

    expect(again).toEqual({ added: 0, present: 2 });
    expect(
      report.solutions.filter((s) => s.path.startsWith("contest/189/")).map((s) => s.status),
    ).toEqual(["present", "present"]);
    const after = await attemptRows(box.db);
    expect(after.filter((a) => a.problem_id.startsWith("atcoder:abc485"))).toEqual(before);
  });

  it("record commit of a provisional list item stores its lookup", async () => {
    const dir = repo();
    const box = await sandbox();
    put(dir, "tem_que_saber/bfs/10/main.cpp", cpp("l"));
    const plan: CommitPlan = {
      kind: "list",
      virtual: false,
      site: "gempro",
      name: "10",
      list: "tem que saber - bfs",
      contest: null,
      problems: [
        { id: "local:gempro-tem-que-saber-bfs-10", path: "tem_que_saber/bfs/10/main.cpp" },
      ],
      link: null,
      solvedAt: "2026-11-01",
    };
    const sha = commitUnit(dir, ENV, ["tem_que_saber/bfs/10/main.cpp"], buildCommitMessage(plan));

    await recordCommit(
      { repo: dir, env: ENV, rules: RULES, db: box.db, dataDir: box.dataDir, clock: fixedClock(0) },
      plan,
      sha,
    );

    expect(await box.db.selectFrom("problem_lookup").select(["method", "idx"]).execute()).toEqual([
      { method: "gempro", idx: "10" },
    ]);
    expect((await attemptRows(box.db))[0]?.submitted_at).toBe("2026-11-01T12:00:00.000Z");
  });
});
