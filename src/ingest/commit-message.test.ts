import { describe, expect, it } from "vitest";
import { parseCommitSubject } from "./commit-grammar.ts";
import {
  buildCommitMessage,
  buildTitle,
  canonicalSite,
  parseCommitMessage,
  type CommitPlan,
} from "./commit-message.ts";

const PLAN: CommitPlan = {
  kind: "contest",
  virtual: false,
  site: "atcoder",
  name: "atcoder beginner contest 485",
  list: null,
  contest: "atcoder:abc485",
  problems: [
    { id: "atcoder:abc485_a", path: "contest/186/a.cpp" },
    { id: "atcoder:abc485_b", path: "contest/186/b.cpp" },
  ],
  link: null,
  solvedAt: "2026-11-21",
};

describe("commit message", () => {
  it("build commit message given a contest writes the G1 title and the trailers", () => {
    expect(buildCommitMessage(PLAN)).toBe(
      [
        "feat: add contest atcoder beginner contest 485 from atcoder",
        "",
        "Kind: contest",
        "Contest: atcoder:abc485",
        "Problem: atcoder:abc485_a contest/186/a.cpp",
        "Problem: atcoder:abc485_b contest/186/b.cpp",
        "Solved-At: 2026-11-21",
        "Lubu-Commit: 1",
        "",
      ].join("\n"),
    );
  });

  it.each<[Partial<CommitPlan>, string]>([
    [{ virtual: true }, "feat: add virtual contest atcoder beginner contest 485 from atcoder"],
    [
      { kind: "question", site: "cses", name: "mail delivery", contest: null },
      "feat: add question mail delivery from cses",
    ],
    [
      { kind: "list", site: "gempro", name: "9", list: "tem que saber - bfs", contest: null },
      "feat: add question 9 from tem que saber - bfs from gempro",
    ],
  ])("build title given %o follows the G1 rule", (change, title) => {
    const plan = { ...PLAN, ...change };
    expect(buildTitle(plan)).toBe(title);
    expect(parseCommitSubject(title)?.rule).toBe("G1");
    expect(parseCommitMessage(buildCommitMessage(plan))).toEqual(plan);
  });

  it("build commit message given a link writes a Link trailer that reads back", () => {
    const plan = { ...PLAN, contest: null, link: "https://example.org/p/1" };
    expect(buildCommitMessage(plan)).toContain("\nLink: https://example.org/p/1\n");
    expect(parseCommitMessage(buildCommitMessage(plan))).toEqual(plan);
  });

  it("parse commit message given a message without lubu trailers returns null", () => {
    expect(parseCommitMessage("feat: add question x from cses\n")).toBeNull();
    expect(parseCommitMessage("fix: readme\n\nKind: contest\n")).toBeNull();
  });

  it.each<[string, string]>([
    ["a title of another kind", "feat: add notes\n\nKind: contest\nLubu-Commit: 1\n"],
    ["trailers without a Kind", "feat: add question x from cses\n\nLubu-Commit: 1\n"],
    [
      "no problem",
      "feat: add question x from cses\n\nKind: question\nloose line\nLubu-Commit: 1\n",
    ],
    ["a title alone", "Lubu-Commit: 1\n"],
  ])("parse commit message given %s returns null", (_what, message) => {
    expect(parseCommitMessage(message)).toBeNull();
  });

  it("canonical site given a known alias returns the name used in titles", () => {
    expect(canonicalSite("CF")).toBe("codeforces");
    expect(canonicalSite("codefoces")).toBe("codeforces");
    expect(canonicalSite("gempro judge")).toBe("gempro");
    expect(canonicalSite("usaco 2017 silver")).toBe("usaco 2017 silver");
    expect(canonicalSite(" OBI ")).toBe("obi");
  });
});
