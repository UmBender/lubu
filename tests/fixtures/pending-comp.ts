import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { cpp, createRepo, hermeticGitEnv, STUB } from "./comp-repo.ts";

// A comp with one commit and uncommitted work in several layouts, for
// `lubu commit`. Nothing here comes from the real ~/comp.

// Links of the tests live here: a test file never names a real URL.
export const CF_CONTEST_LINK = "https://codeforces.com/contest/2276";
export const CF_PROBLEM_LINK = "https://codeforces.com/problemset/problem/4/A";

export function put(dir: string, path: string, content: string): void {
  mkdirSync(dirname(join(dir, path)), { recursive: true });
  writeFileSync(join(dir, path), content);
}

export function git(dir: string, ...args: string[]): string {
  return execFileSync("git", ["-C", dir, ...args], { env: hermeticGitEnv(), encoding: "utf8" });
}

export function createPendingComp(dir: string): void {
  createRepo(dir, [
    {
      subject: "feat: add contest atcoder beginner contest 483 from atcoder",
      date: "2026-11-01T12:00:00-03:00",
      write: { "contest/179/a.cpp": cpp("179a"), "questions/old/main.cpp": cpp("old") },
    },
  ]);
  put(dir, "contest/189/a.cpp", cpp("189a"));
  put(dir, "contest/189/b.cpp", cpp("189b"));
  put(dir, "contest/189/c.cpp", STUB);
  put(dir, "contest/189/m", "binary");
  put(dir, "contest/189/combined.cpp", cpp("combined"));
  put(dir, "contest/189/README.md", '# x\n\nrefs: ""\n');
  put(dir, "questions/mail_delivery/main.cpp", cpp("mail"));
  put(dir, "questions/old/main.cpp", cpp("old fixed"));
  put(dir, "icpc_prep/2026/a.cpp", cpp("team"));
}

/** HEAD, the index and the status, to show that nothing changed. */
export function state(dir: string): string[] {
  return [
    git(dir, "rev-parse", "HEAD"),
    git(dir, "diff", "--cached", "--name-status"),
    git(dir, "status", "--porcelain", "--untracked-files=all"),
  ];
}
