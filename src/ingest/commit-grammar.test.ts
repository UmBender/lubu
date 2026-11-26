import { describe, expect, it } from "vitest";
import { parseCommitSubject } from "./commit-grammar.ts";
import { inferSite, normalizeSite } from "./sites.ts";

// Real subjects from docs/architecture/Inventário do comp.md and the ~/comp
// history: [subject, rule, kind, name, via, site].
type Row = [string, string, string | null, string, string | null, string | null];
const ROWS: Row[] = [
  [
    "feat: add contest atcoder beginner contest 483 from atcoder",
    "G1",
    "contest",
    "atcoder beginner contest 483",
    null,
    "atcoder",
  ],
  [
    "feat: add question 8 from tem que saber - bfs from gempro",
    "G1",
    "question",
    "8",
    "tem que saber - bfs",
    "gempro",
  ],
  [
    "feat: add contest GEMPRO Contest 1 from GEMPRO Judge",
    "G1",
    "contest",
    "GEMPRO Contest 1",
    null,
    "gempro",
  ],
  [
    "feat: add questions increasing subsequence ii from cses",
    "G1",
    "questions",
    "increasing subsequence ii",
    null,
    "cses",
  ],
  [
    "feat: add question must be rectangular! from atcoder",
    "G1",
    "question",
    "must be rectangular!",
    null,
    "atcoder",
  ],
  [
    "add: contest codeforces round 1065 div.3 from codeforces",
    "G2",
    "contest",
    "codeforces round 1065 div.3",
    null,
    "cf",
  ],
  [
    "add: conest atcoder weekday contest 0110 beta from atcoder",
    "G2",
    "contest",
    "atcoder weekday contest 0110 beta",
    null,
    "atcoder",
  ],
  [
    "add: virtual contest codeforces round 990 div.2 from codeforces",
    "G2",
    "virtual contest",
    "codeforces round 990 div.2",
    null,
    "cf",
  ],
  [
    "add: contest educational codeforces round 181 div.2 from codefoces",
    "G2",
    "contest",
    "educational codeforces round 181 div.2",
    null,
    "cf",
  ],
  [
    "add: contest beginner contest 397 from atoder",
    "G2",
    "contest",
    "beginner contest 397",
    null,
    "atcoder",
  ],
  [
    "add: contest codeforces round 1042 div.3  from codeforces",
    "G2",
    "contest",
    "codeforces round 1042 div.3",
    null,
    "cf",
  ],
  ["add: question cow-libi from usaco 2023 silver", "G2", "question", "cow-libi", null, "usaco"],
  [
    "add: question good partitions from 3rd universal cup stage 15 from qoj",
    "G2",
    "question",
    "good partitions",
    "3rd universal cup stage 15",
    "qoj",
  ],
  [
    "add: question counting tilings from cses implemented using push-dp",
    "G2",
    "question",
    "counting tilings",
    null,
    "cses",
  ],
  [
    "add: questions solutions from gempro contest 6 div.1",
    "G2",
    "questions",
    "solutions",
    null,
    "gempro",
  ],
  ["add: question from cses", "G2", "question", "", null, "cses"],
  [
    "add: contest from 2020 ICPC East-Central NA Regional Virtual Contest from kattis",
    "G2",
    "contest",
    "",
    "2020 ICPC East-Central NA Regional Virtual Contest",
    "kattis",
  ],
  [
    "add: question multisets from m(it)^2 2024 Winter Advanced Round",
    "G2",
    "question",
    "multisets",
    null,
    null,
  ],
  [
    "add: question dag from next dp contest from atcoder",
    "G2",
    "question",
    "dag",
    "next dp contest",
    "atcoder",
  ],
  ["feat: Monsters question from cses", "G3", "question", "Monsters", null, "cses"],
  ["The Luhn Algorithm question from DMOJ", "G3", "question", "The Luhn Algorithm", null, "dmoj"],
  [
    " K-th Largest Connected Components question from atcoder",
    "G3",
    "question",
    "K-th Largest Connected Components",
    null,
    "atcoder",
  ],
  [
    "feat: Dynamic Programming questions from atcoder",
    "G3",
    "questions",
    "Dynamic Programming",
    null,
    "atcoder",
  ],
  ["feat: Dora and C++ question from codeforces", "G3", "question", "Dora and C++", null, "cf"],
  ["feat: 22º contest from atcoder", "G4", "contest", "22º contest", null, "atcoder"],
  ["feat: fifth contest from codeforces", "G4", "contest", "fifth contest", null, "cf"],
  ["feat: first real contest from codeforces", "G4", "contest", "first real contest", null, "cf"],
  ["feat: first contest from usaco", "G4", "contest", "first contest", null, "usaco"],
  [
    "add: contest atcoder beginner contest 406",
    "G5",
    "contest",
    "atcoder beginner contest 406",
    null,
    "atcoder",
  ],
  [
    "add: contest codeforces round 1028 div.2",
    "G5",
    "contest",
    "codeforces round 1028 div.2",
    null,
    "cf",
  ],
  ["feat: add question abc", "G5", "question", "abc", null, null],
  ["add: question shortest routes ii", "G5", "question", "shortest routes ii", null, null],
  [
    "add: atcoder weekday contest 0101 beta from atcoder",
    "G6",
    null,
    "atcoder weekday contest 0101 beta",
    null,
    "atcoder",
  ],
  [
    "feat: add 2023 and 2024 ICPC Brazil Subregional Programming Contest from codeforces",
    "G6",
    null,
    "2023 and 2024 ICPC Brazil Subregional Programming Contest",
    null,
    "cf",
  ],
  [
    "add: qualifying round for the São Paulo programming marathon from vjudge",
    "G6",
    null,
    "qualifying round for the São Paulo programming marathon",
    null,
    "vjudge",
  ],
  [
    "add: group contest from summer 25 teamscode advanced from teamscode",
    "G6",
    null,
    "group contest",
    "summer 25 teamscode advanced",
    "teamscode",
  ],
];

const OUTSIDE = [
  "asdf",
  "fix: base stuff",
  "feat: migration to new OS",
  "fix: the questions were in the wrong directory",
  "rm: trash from editing type",
  "mv: moved some notes of binary search for a proper file",
  "tidy: make the implementation more concise",
  "change: change theme to nord",
  "feat: add notes about dynamic programming and the coin problem",
  "feat: add the book cracking the code interview",
  "feat: implementation of a generic binary search",
  "add: Sparse Table algorithm implementation",
  "add: first question of dp study",
  "add: add configuration for obsidian vault",
  "add: create a list of questions to do for training",
  "Creation of my competite programming repo",
  'Revert "feat: Building Teams question from cses"',
  "",
];

describe("commit grammar", () => {
  it("commit grammar given real messages returns rule, kind, name and site", () => {
    // Act
    const parsed = ROWS.map(([subject]) => {
      const claim = parseCommitSubject(subject);
      return claim === null
        ? [subject, null]
        : [subject, claim.rule, claim.kind, claim.name, claim.via, claim.site?.site ?? null];
    });

    // Assert
    expect(parsed).toEqual(ROWS);
  });

  it("commit grammar reads the ordinal of 2024 contests", () => {
    // Act
    const ordinals = [
      "feat: 22º contest from atcoder",
      "feat: fifth contest from codeforces",
      "feat: first real contest from codeforces",
    ].map((s) => parseCommitSubject(s)?.ordinal);

    // Assert
    expect(ordinals).toEqual([22, 5, 1]);
    expect(parseCommitSubject("add: contest round 1026 div.2 from codeforces")?.ordinal).toBeNull();
  });

  it("commit grammar given maintenance or notes messages returns none", () => {
    // Act
    const parsed = OUTSIDE.map((s) => parseCommitSubject(s));

    // Assert
    expect(parsed).toEqual(OUTSIDE.map(() => null));
  });

  it("site normalizer fixes typos and splits the usaco year and division", () => {
    // Act and Assert
    expect(normalizeSite("codefoces")).toEqual({ site: "cf", detail: "" });
    expect(normalizeSite("atoder")).toEqual({ site: "atcoder", detail: "" });
    expect(normalizeSite('cses"')).toEqual({ site: "cses", detail: "" });
    expect(normalizeSite("GEMPRO Judge")).toEqual({ site: "gempro", detail: "" });
    expect(normalizeSite("gempro contest 6 div.1")).toEqual({
      site: "gempro",
      detail: "contest 6 div.1",
    });
    expect(normalizeSite("DMOJ")).toEqual({ site: "dmoj", detail: "" });
    expect(normalizeSite("usaco 2017 silver")).toEqual({
      site: "usaco",
      detail: "2017 silver",
      year: 2017,
      division: "silver",
    });
    expect(normalizeSite("usaco silver 2016")).toEqual({
      site: "usaco",
      detail: "silver 2016",
      year: 2016,
      division: "silver",
    });
    expect(normalizeSite("usaco")).toEqual({ site: "usaco", detail: "" });
    for (const site of ["spoj", "kattis", "qoj", "uva", "codechef", "vjudge", "teamscode"]) {
      expect(normalizeSite(site)).toEqual({ site, detail: "" });
    }
    expect(normalizeSite("m(it)^2 2024 Winter Advanced Round")).toBeNull();
    expect(normalizeSite("2025 guc winter camp")).toBeNull();
    expect(normalizeSite("polish collegiate programming contest")).toBeNull();
    expect(normalizeSite("csesx")).toBeNull();
  });

  it("site normalizer infers the site from the contest name", () => {
    // Act and Assert
    expect(inferSite("atcoder beginner contest 426")).toBe("atcoder");
    expect(inferSite("AtCoder Weekday Contest 0104 Beta")).toBe("atcoder");
    expect(inferSite("codeforces round 1028 div.2")).toBe("cf");
    expect(inferSite("beginner contest 404")).toBeNull();
    expect(inferSite("shortest routes ii")).toBeNull();
  });
});
