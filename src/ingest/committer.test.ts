import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { hermeticGitEnv, cpp } from "../../tests/fixtures/comp-repo.ts";
import { createPendingComp, git, put, state } from "../../tests/fixtures/pending-comp.ts";
import {
  commitUnit,
  lastContestName,
  nextContestName,
  pendingChanges,
  problemFor,
  StagedError,
} from "./committer.ts";
import { loadImportRules } from "./config.ts";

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
      readmeUrl: "https://codeforces.com/problemset/problem/4/A",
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
