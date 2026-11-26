import { execFileSync } from "node:child_process";
import { mkdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

// A small stand-in for ~/comp (docs/architecture/Inventário do comp.md),
// built in a temporary folder by the tests. It has every layout (L1–L7),
// every commit rule (G1–G6) and the odd cases: a mass commit, commits that
// mix problems, a rename, a copy of the AtCoder Library, a combined.cpp,
// auxiliary files, a source without output and uncommitted changes.
// Nothing here comes from the real ~/comp.

/** Git settings that ignore the user's own configuration and hooks. */
export function hermeticGitEnv(): Record<string, string> {
  return {
    PATH: process.env["PATH"] ?? "/usr/bin:/bin",
    GIT_CONFIG_GLOBAL: "/dev/null",
    GIT_CONFIG_NOSYSTEM: "1",
    GIT_AUTHOR_NAME: "Fixture",
    GIT_AUTHOR_EMAIL: "fixture@example.com",
    GIT_COMMITTER_NAME: "Fixture",
    GIT_COMMITTER_EMAIL: "fixture@example.com",
  };
}

export interface FixtureCommit {
  subject: string;
  /** Author and committer date, ISO 8601 with offset. */
  date: string;
  write?: Record<string, string>;
  move?: Record<string, string>;
}

export const cpp = (tag: string): string =>
  `#include <bits/stdc++.h>\nusing namespace std;\n\nint main() {\n  cout << "${tag}" << '\\n';\n}\n`;
export const py = (tag: string): string => `print("${tag}")\n`;
export const kt = (tag: string): string => `fun main() {\n    println("${tag}")\n}\n`;

/** The owner's template with nothing solved: no output at all. */
export const STUB = [
  "// clang-format off",
  "#include <bits/stdc++.h>",
  "using namespace std;",
  "// clang-format on",
  "",
  "void solution() {}",
  "",
  "int32_t main() {",
  "  ios_base::sync_with_stdio(false);",
  "  cin.tie(nullptr), cout.tie(nullptr);",
  "  solution();",
  "}",
  "",
].join("\n");

const README_TEMPLATE = '# Hello World\n\n<br>\n\nrefs: ""\n';
const readme = (url: string): string => `# Problem\n\nrefs: "${url}"\n`;

export const COMP_HISTORY: FixtureCommit[] = [
  {
    subject: "Creation of my competite programming repo",
    date: "2024-01-07T10:00:00-03:00",
    write: { "README.md": "# comp\n", "refs/book/heap.cpp": cpp("book") },
  },
  {
    subject: "alpaca racing question from DMOJ",
    date: "2024-01-10T12:00:00-03:00",
    write: {
      "questions/alpaca_racing/main.cpp": cpp("alpaca"),
      "questions/alpaca_racing/README.md": readme("https://dmoj.ca/problem/aac1p2"),
    },
  },
  {
    subject: "feat: Monsters question from cses",
    date: "2024-02-01T12:00:00-03:00",
    write: {
      "questions/monsters/main.cpp": cpp("monsters"),
      "questions/monsters/Makefile": "all:\n\tg++ main.cpp\n",
      "questions/monsters/input.txt": "1\n",
    },
  },
  {
    subject: "feat: fifth contest from codeforces",
    date: "2024-03-01T12:00:00-03:00",
    write: {
      "contest/5/a/main.cpp": cpp("5a"),
      "contest/5/b/main.cpp": cpp("5b"),
      "contest/5/b/oldmain.cpp": cpp("5b old"),
    },
  },
  {
    subject: "feat: Find minimum operations question from codeforces",
    date: "2024-04-01T12:00:00-03:00",
    write: {
      "questions/find_minimum_operations/main.cpp": cpp("fmo"),
      "questions/other_thing/main.cpp": cpp("other"),
    },
  },
  {
    subject: "feat: add notes about dynamic programming",
    date: "2024-05-01T12:00:00-03:00",
    write: { "notes/dp.md": "# DP\n" },
  },
  {
    subject: "feat: 13º contest from codeforces",
    date: "2024-06-01T12:00:00-03:00",
    write: {
      "contest/13/README.md": readme("https://codeforces.com/contest/1989"),
      "contest/13/a/main.cpp": cpp("13a"),
      "contest/13/c/main.cpp": cpp("13c"),
    },
  },
  {
    subject: "feat: cAPS lOCK question from codeforces",
    date: "2024-07-01T12:00:00-03:00",
    write: { "questions/cAPS_lOCK/src/Main.kt": kt("caps") },
  },
  {
    subject: "feat: migration to new OS",
    date: "2024-12-10T12:00:00-03:00",
    write: { "contest/10/a/main.cpp": cpp("10a") },
  },
  {
    subject: "add: question two knights from cses",
    date: "2025-01-15T12:00:00-03:00",
    write: { "questions/two_knights/a.cpp": cpp("knights"), "questions/two_knights/m": "\u007fELF" },
  },
  {
    subject: "add: contest codeforces round 1065 div.3 from codeforces",
    date: "2025-02-01T12:00:00-03:00",
    write: {
      "contest/57/a.cpp": cpp("57a"),
      "contest/57/c1.cpp": cpp("57c1"),
      "contest/57/c2.cpp": cpp("57c2"),
      "contest/57/main.py": py("57 scratch"),
      "contest/57/base.cpp": STUB,
    },
  },
  {
    subject: "add: contest atcoder beginner contest 406",
    date: "2025-03-01T12:00:00-03:00",
    write: {
      "contest/60/a.cpp": cpp("60a"),
      "contest/60/b.cpp": cpp("60b"),
      "contest/60/atcoder/segtree.cpp": cpp("acl"),
      "contest/60/combined.cpp": cpp("60a with acl"),
    },
  },
  {
    subject: "add: atcoder weekday contest 0101 beta from atcoder",
    date: "2025-04-01T12:00:00-03:00",
    write: { "contest/61/a.cpp": cpp("61a") },
  },
  {
    subject: "add: contest beginner contest 397 from atoder",
    date: "2025-05-01T12:00:00-03:00",
    write: { "contest/speed/1/a.cpp": cpp("speed a") },
  },
  {
    subject: "add: question paired up from usaco 2017 silver",
    date: "2025-06-01T12:00:00-03:00",
    write: { "questions/paired_up/a.cpp": cpp("paired") },
  },
  {
    subject: "add: question tree distances i from cses",
    date: "2025-07-01T12:00:00-03:00",
    write: {
      "questions/tree_distances_i/main.cpp": cpp("tree"),
      "contest/virtual/5/a.cpp": cpp("virtual 5a"),
    },
  },
  {
    subject: "add: question multisets from m(it)^2 2024 Winter Advanced Round",
    date: "2025-08-01T12:00:00-03:00",
    write: { "questions/multisets/a.cpp": cpp("multisets") },
  },
  {
    subject: "add: contest starters 265 from codechef",
    date: "2025-09-01T12:00:00-03:00",
    write: { "contest/100/a.cpp": cpp("100a") },
  },
  {
    subject: "feat: add contest training contest 8 from gempro judge",
    date: "2025-10-01T12:00:00-03:00",
    write: { "contest/101/a.cpp": cpp("101a") },
  },
  {
    subject: "add: qualifying round for the São Paulo programming marathon from vjudge",
    date: "2025-10-15T12:00:00-03:00",
    write: { "gempro/seletiva/a.cpp": cpp("seletiva") },
  },
  {
    subject: "feat: add question 8 from tem que saber - bfs from gempro",
    date: "2026-01-01T12:00:00-03:00",
    write: { "tem_que_saber/bfs/8/main.cpp": cpp("bfs 8") },
  },
  {
    subject: "add: question frog1 implemented in a push version",
    date: "2026-02-01T12:00:00-03:00",
    write: { "dp_study/frog1push/main.cpp": cpp("frog") },
  },
  {
    subject: "feat: add contest gempro contest 5 from gempro",
    date: "2026-03-01T12:00:00-03:00",
    write: { "gempro/refs/contest_5/a.cpp": cpp("gempro 5a") },
  },
  {
    subject: "feat: add question stub thing from cses",
    date: "2026-04-01T12:00:00-03:00",
    write: { "questions/stub_thing/main.cpp": STUB },
  },
  {
    subject: "mv: rename the monsters folder",
    date: "2026-05-01T12:00:00-03:00",
    move: { "questions/monsters/main.cpp": "questions/monsters_cses/main.cpp" },
  },
  {
    subject: "feat: add contest atcoder beginner contest 483 from atcoder",
    date: "2026-06-01T12:00:00-03:00",
    write: { "contest/186/a.cpp": cpp("186a"), "contest/186/b.py": py("186b") },
  },
];

/** Subject of the fixture's mass commit, excluded by a commit rule in the tests. */
export const MASS_COMMIT_SUBJECT = "feat: migration to new OS";

/** Every main solution of the fixture: path → [problem id, confidence]. */
export const EXPECTED_SOLUTIONS: Record<string, [string, string]> = {
  "questions/alpaca_racing/main.cpp": ["dmoj:aac1p2", "exact"],
  "questions/monsters_cses/main.cpp": ["local:cses-monsters", "heuristic"],
  "contest/5/a/main.cpp": ["local:cf-fifth-contest-a", "heuristic"],
  "contest/5/b/main.cpp": ["local:cf-fifth-contest-b", "heuristic"],
  "questions/find_minimum_operations/main.cpp": ["local:cf-find-minimum-operations", "heuristic"],
  "questions/other_thing/main.cpp": ["local:cf-other-thing", "heuristic"],
  "contest/13/a/main.cpp": ["cf:1989A", "exact"],
  "contest/13/c/main.cpp": ["cf:1989C", "exact"],
  "questions/cAPS_lOCK/src/Main.kt": ["local:cf-caps-lock", "heuristic"],
  "questions/two_knights/a.cpp": ["local:cses-two-knights", "heuristic"],
  "contest/57/a.cpp": ["local:cf-round-1065-div-3-a", "heuristic"],
  "contest/57/c1.cpp": ["local:cf-round-1065-div-3-c1", "heuristic"],
  "contest/57/c2.cpp": ["local:cf-round-1065-div-3-c2", "heuristic"],
  "contest/60/a.cpp": ["atcoder:abc406_a", "exact"],
  "contest/60/b.cpp": ["atcoder:abc406_b", "exact"],
  "contest/61/a.cpp": ["atcoder:awc0101_a", "exact"],
  "contest/speed/1/a.cpp": ["atcoder:abc397_a", "exact"],
  "questions/paired_up/a.cpp": ["local:usaco-paired-up", "heuristic"],
  "questions/tree_distances_i/main.cpp": ["local:cses-tree-distances-i", "heuristic"],
  "contest/virtual/5/a.cpp": ["local:comp-contest-virtual-5-a", "unknown"],
  "questions/multisets/a.cpp": ["local:comp-questions-multisets", "unknown"],
  "contest/100/a.cpp": ["local:codechef-starters-265-a", "heuristic"],
  "contest/101/a.cpp": ["local:gempro-training-contest-8-a", "heuristic"],
  "tem_que_saber/bfs/8/main.cpp": ["local:gempro-tem-que-saber-bfs-8", "heuristic"],
  "dp_study/frog1push/main.cpp": ["local:comp-dp-study-frog1push", "unknown"],
  "gempro/refs/contest_5/a.cpp": ["local:gempro-contest-5-a", "heuristic"],
  "contest/186/a.cpp": ["atcoder:abc483_a", "exact"],
  "contest/186/b.py": ["atcoder:abc483_b", "exact"],
};

/** Every excluded source of the fixture: path → rule (the mass commit is "commit"). */
export const EXPECTED_EXCLUSIONS: Record<string, string> = {
  "refs/book/heap.cpp": "root refs/",
  "contest/5/b/oldmain.cpp": "auxiliary",
  "contest/10/a/main.cpp": "commit",
  "contest/57/main.py": "auxiliary",
  "contest/57/base.cpp": "file base.cpp",
  "contest/60/atcoder/segtree.cpp": "dir atcoder",
  "contest/60/combined.cpp": "file combined.cpp",
  "gempro/seletiva/a.cpp": "root gempro/seletiva/",
  "questions/stub_thing/main.cpp": "no-output",
};

/** Tracked files at HEAD that are not source code. */
export const EXPECTED_NON_SOURCE = 7;

function git(dir: string, args: string[], env: Record<string, string> = {}): string {
  return execFileSync("git", ["-C", dir, ...args], {
    env: { ...hermeticGitEnv(), ...env },
    encoding: "utf8",
  });
}

function put(dir: string, path: string, content: string): void {
  const file = join(dir, path);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, content);
}

/** Creates a git repository in `dir` with `commits`; returns their hashes in order. */
export function createRepo(dir: string, commits: readonly FixtureCommit[]): string[] {
  git(dir, ["init", "-q", "-b", "main"]);
  return commits.map((commit) => {
    for (const [path, content] of Object.entries(commit.write ?? {})) put(dir, path, content);
    for (const [from, to] of Object.entries(commit.move ?? {})) {
      mkdirSync(dirname(join(dir, to)), { recursive: true });
      renameSync(join(dir, from), join(dir, to));
    }
    git(dir, ["add", "-A"]);
    const dates = { GIT_AUTHOR_DATE: commit.date, GIT_COMMITTER_DATE: commit.date };
    git(dir, ["commit", "-q", "--no-verify", "-m", commit.subject], dates);
    return git(dir, ["rev-parse", "HEAD"]).trim();
  });
}

/**
 * The fixture comp: the history above plus uncommitted changes, which the
 * importer must ignore (a deleted solution, an untracked one and an edit).
 */
export function createCompFixture(dir: string): { hashes: string[]; massCommit: string } {
  const hashes = createRepo(dir, COMP_HISTORY);
  rmSync(join(dir, "questions/two_knights/a.cpp"));
  put(dir, "questions/untracked/main.cpp", cpp("untracked"));
  put(dir, "contest/186/a.cpp", cpp("edited on disk"));
  const index = COMP_HISTORY.findIndex((c) => c.subject === MASS_COMMIT_SUBJECT);
  return { hashes, massCommit: hashes[index] ?? "" };
}

/** README links and what they identify, for a solution at `path`. */
export const README_CASES: { url: string; path: string; problem: string | null }[] = [
  { url: "https://codeforces.com/contest/1989", path: "contest/13/a/main.cpp", problem: "cf:1989A" },
  { url: "https://codeforces.com/contest/1989/problem/C", path: "questions/x/main.cpp", problem: "cf:1989C" },
  { url: "https://codeforces.com/problemset/problem/1008/A", path: "questions/x/main.cpp", problem: "cf:1008A" },
  { url: "https://codeforces.com/contest/1989", path: "questions/x/main.cpp", problem: null },
  { url: "https://atcoder.jp/contests/abc370/tasks/abc370_a", path: "questions/x/main.cpp", problem: "atcoder:abc370_a" },
  { url: "https://atcoder.jp/contests/abc372", path: "contest/20/e/main.cpp", problem: "atcoder:abc372_e" },
  { url: "https://atcoder.jp/contests/dp/tasks/dp_e", path: "questions/x/main.cpp", problem: "atcoder:dp_e" },
  { url: "https://cses.fi/problemset/task/1069/", path: "questions/x/main.cpp", problem: "cses:1069" },
  { url: "https://cses.fi/problemset/result/8979293/", path: "questions/x/main.cpp", problem: null },
  { url: "https://dmoj.ca/problem/ccc03j1", path: "questions/x/main.cpp", problem: "dmoj:ccc03j1" },
  { url: "https://leetcode.com/problems/time-needed-to-buy-tickets", path: "gempro/t/main.cpp", problem: null },
];

/** README texts and the link the importer reads from them. */
export const README_TEXTS: { text: string; url: string | null }[] = [
  { text: readme("https://cses.fi/problemset/task/1069/"), url: "https://cses.fi/problemset/task/1069/" },
  { text: 'refs:"https://codeforces.com/problemset/problem/1345/B"\n', url: "https://codeforces.com/problemset/problem/1345/B" },
  {
    text: '# Treino\n\nrefs: "https://codeforces.com/contest/1996", DIV 3, Codeforces Round 962\n',
    url: "https://codeforces.com/contest/1996",
  },
  { text: README_TEMPLATE, url: null },
  { text: "# Codeforces Round 972 (Div. 2)\n- [X] A\n- [X] B1\n", url: null },
];
