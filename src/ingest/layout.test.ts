import { describe, expect, it } from "vitest";
import { classifyPath, pickMains } from "./layout.ts";

// Real path shapes from docs/architecture/Inventário do comp.md:
// [path, layout, unit, letter, shape] (shape null = auxiliary file).
type Row = [string, string, string, string | null, number | null];
const ROWS: Row[] = [
  ["contest/183/a.cpp", "L1", "contest/183", "A", 0],
  ["contest/57/main.py", "L1", "contest/57", null, null],
  ["contest/85/base.cpp", "L1", "contest/85", null, null],
  ["contest/115/d-ez.cpp", "L1", "contest/115", null, null],
  ["contest/21/a/main.cpp", "L2", "contest/21", "A", 0],
  ["contest/4/B/main.cpp", "L2", "contest/4", "B", 0],
  ["contest/73/b/main..py", "L2", "contest/73", "B", null],
  ["contest/51/b/oldmain.cpp", "L2", "contest/51", "B", null],
  ["contest/14/b_hard/main.cpp", "L2", "contest/14", null, null],
  ["contest/61/c_ref/main.cpp", "L2", "contest/61", null, null],
  ["contest/virtual/3/a.cpp", "L3", "contest/virtual/3", "A", 0],
  ["contest/virtual/7/d/main.cpp", "L3", "contest/virtual/7", "D", 0],
  ["contest/speed/1/a.cpp", "L3", "contest/speed/1", "A", 0],
  ["contest/USACO/a/main.cpp", "L3", "contest/USACO", "A", 0],
  ["contest/simulado_sbc_2/A/main.cpp", "L3", "contest/simulado_sbc_2", "A", 0],
  ["contest/group/1/a.cpp", "L3", "contest/group/1", "A", 0],
  ["questions/advertisement/main.cpp", "L4", "questions/advertisement", null, 0],
  ["questions/books/a.cpp", "L4", "questions/books", null, 1],
  ["questions/cAPS_lOCK/src/Main.kt", "L4", "questions/cAPS_lOCK", null, 2],
  ["questions/collecting_numbers/main.py", "L4", "questions/collecting_numbers", null, 0],
  ["questions/mystic_permutation/new_main.cpp", "L4", "questions/mystic_permutation", null, null],
  ["questions/alya_and_permutation/convert.py", "L4", "questions/alya_and_permutation", null, null],
  ["tem_que_saber/bfs/5/main.cpp", "L5", "tem_que_saber/bfs/5", null, 0],
  ["dp_study/frog1push/main.cpp", "L6", "dp_study/frog1push", null, 0],
  ["gempro/contest6_div-1/a.cpp", "L7", "gempro/contest6_div-1", "A", 0],
  ["gempro/refs/contest_5/b.cpp", "L7", "gempro/refs/contest_5", "B", 0],
  [
    "gempro/time_needed_to_buy_tickets/main.cpp",
    "L7",
    "gempro/time_needed_to_buy_tickets",
    null,
    0,
  ],
  [
    "gempro/time_needed_to_buy_tickets/Solution.cpp",
    "L7",
    "gempro/time_needed_to_buy_tickets",
    null,
    null,
  ],
];

const OUTSIDE = [
  "algols/dsu/main.cpp",
  "contest/a.cpp",
  "questions/main.cpp",
  "main.cpp",
  "notes/x.cpp",
];

describe("layout", () => {
  it("layout classifier given real paths returns layout, unit and letter", () => {
    // Act
    const got = ROWS.map(([path]) => {
      const c = classifyPath(path);
      return c === null ? [path, null] : [c.path, c.layout, c.unit, c.letter, c.shape];
    });

    // Assert
    expect(got).toEqual(ROWS);
    expect(OUTSIDE.map((p) => classifyPath(p))).toEqual(OUTSIDE.map(() => null));
    expect(classifyPath("questions/Interesting_drink/src/Main.KT")?.ext).toBe("kt");
  });

  it("main picker keeps one source per problem and marks the rest auxiliary", () => {
    // Arrange
    const paths = [
      "contest/73/b/main.cpp",
      "contest/73/b/main.py",
      "contest/73/b/main..py",
      "contest/49/b/test.py",
      "contest/49/b/main.cpp",
      "questions/trident/main.py",
      "questions/trident/main.cpp",
      "questions/x/a.cpp",
      "questions/x/main.cpp",
      "contest/112/c.cpp",
      "contest/112/c2.cpp",
      "contest/57/main.py",
      "contest/5/a.cpp",
      "contest/5/a/main.cpp",
    ];
    const layouts = paths.map((p) => classifyPath(p)).filter((c) => c !== null);

    // Act
    const { mains, auxiliary } = pickMains(layouts, ["cpp", "py", "kt"]);

    // Assert
    expect(mains.map((c) => c.path).sort()).toEqual([
      "contest/112/c.cpp",
      "contest/112/c2.cpp",
      "contest/49/b/main.cpp",
      "contest/5/a.cpp",
      "contest/73/b/main.cpp",
      "questions/trident/main.cpp",
      "questions/x/main.cpp",
    ]);
    expect(auxiliary.map((c) => c.path).sort()).toEqual([
      "contest/49/b/test.py",
      "contest/5/a/main.cpp",
      "contest/57/main.py",
      "contest/73/b/main..py",
      "contest/73/b/main.py",
      "questions/trident/main.py",
      "questions/x/a.cpp",
    ]);
  });

  it("letter with a digit is a subproblem", () => {
    // Act
    const letters = [
      "contest/127/c1.cpp",
      "contest/149/d2.cpp",
      "contest/74/c2/main.cpp",
      "contest/1/b12.cpp",
      "contest/14/b_easy/main.cpp",
    ].map((p) => [classifyPath(p)?.letter ?? null, classifyPath(p)?.shape ?? null]);

    // Assert
    expect(letters).toEqual([
      ["C1", 0],
      ["D2", 0],
      ["C2", 0],
      [null, null],
      [null, null],
    ]);
  });

  it("layout classifier given L8 site contest paths extracts site, contest and problem", () => {
    // Arrange
    const paths = [
      "contest/cf/2293/a.cpp",
      "contest/cf/2293/c1.cpp",
      "contest/cf/2293/gen.cpp",
      "contest/atcoder/abc488/a.cpp",
      "contest/atcoder/abc488/brute.cpp",
      "contest/codechef/START268B/INCMEX.cpp",
      "contest/codechef/START268B/maximaop.cpp",
      "contest/USACO/a/main.cpp",
    ];

    // Act
    const got = paths.map((p) => {
      const c = classifyPath(p);
      return c === null ? null : [c.layout, c.unit, c.letter, c.shape];
    });

    // Assert
    expect(got).toEqual([
      ["L8", "contest/cf/2293", "A", 0],
      ["L8", "contest/cf/2293", "C1", 0],
      ["L8", "contest/cf/2293", null, null],
      ["L8", "contest/atcoder/abc488", "A", 0],
      ["L8", "contest/atcoder/abc488", null, null],
      ["L8", "contest/codechef/START268B", "INCMEX", 0],
      ["L8", "contest/codechef/START268B", "MAXIMAOP", 0],
      ["L3", "contest/USACO", "A", 0],
    ]);
  });
});
