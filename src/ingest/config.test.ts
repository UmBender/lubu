import { describe, expect, it } from "vitest";
import {
  loadImportRules,
  loadOverrides,
  parseImportRules,
  parseOverrides,
  pathExclusion,
  ruleMatches,
} from "./config.ts";

// Real main solutions of each layout; no exclusion rule may touch them.
const MAIN_EXAMPLES = [
  "contest/183/a.cpp",
  "contest/127/c1.cpp",
  "contest/21/a/main.cpp",
  "contest/virtual/3/a.cpp",
  "contest/speed/1/a.cpp",
  "contest/USACO/a/main.cpp",
  "questions/advertisement/main.cpp",
  "questions/books/a.cpp",
  "questions/cAPS_lOCK/src/Main.kt",
  "tem_que_saber/bfs/5/main.cpp",
  "dp_study/frog1push/main.cpp",
  "gempro/contest6_div-1/a.cpp",
  "gempro/refs/contest_5/a.cpp",
];

describe("import rules and overrides", () => {
  it("import rules file loads and every path rule excludes its examples", () => {
    // Act
    const rules = loadImportRules();
    const pathRules = rules.exclude.filter((r) => r.kind !== "commit");
    const commitRules = rules.exclude.filter((r) => r.kind === "commit");

    // Assert
    expect(rules.languages.map((l) => l.ext)).toEqual(expect.arrayContaining(["cpp", "py", "kt"]));
    expect(rules.languages[0]?.ext).toBe("cpp");
    expect(pathRules.map((r) => `${r.kind} ${r.value}`)).toEqual(
      expect.arrayContaining([
        "root refs/",
        "root icpc_prep/",
        "root advent_of_code/",
        "root kotlin/",
        "root algols/",
        "root gempro/seletiva/",
        "dir atcoder",
        "file combined.cpp",
        "file expander.py",
        "file base.cpp",
        "file template.cpp",
      ]),
    );
    expect(commitRules.map((r) => r.value)).toEqual([
      "a7b51390",
      "0d3ced03",
      "a909100f",
      "991c2b2e",
    ]);
    for (const rule of pathRules) {
      expect(rule.examples.length).toBeGreaterThan(0);
      for (const example of rule.examples) {
        expect(ruleMatches(rule, example)).toBe(true);
        expect(pathExclusion(example, rules)).not.toBeNull();
      }
    }
  });

  it("import rules never exclude a main solution example", () => {
    // Arrange
    const rules = loadImportRules();

    // Act
    const hits = MAIN_EXAMPLES.filter((p) => pathExclusion(p, rules) !== null);

    // Assert
    expect(hits).toEqual([]);
    expect(pathExclusion("gempro/refs/contest_5/a.cpp", rules)).toBeNull();
    expect(pathExclusion("refs/contest_5/a.cpp", rules)?.value).toBe("refs/");
  });

  it("import rules given an invalid file report the field", () => {
    // Arrange
    const missingReason =
      "version: 1\nlanguages: [{ ext: cpp, name: C++ }]\nexclude:\n  - root: refs/\n    examples: [refs/x.cpp]\n";
    const twoKinds =
      "version: 1\nlanguages: [{ ext: cpp, name: C++ }]\nexclude:\n  - root: refs/\n    file: x.cpp\n    reason: r\n    examples: [refs/x.cpp]\n";
    const shortCommit =
      "version: 1\nlanguages: [{ ext: cpp, name: C++ }]\nexclude:\n  - commit: abc\n    subject: s\n    reason: r\n";
    const notYaml = "version: [1";

    // Act and Assert
    expect(() => parseImportRules(missingReason)).toThrow(/exclude\.0\.reason/);
    expect(() => parseImportRules(twoKinds)).toThrow(/exclude\.0/);
    expect(() => parseImportRules(shortCommit)).toThrow(/exclude\.0\.commit/);
    expect(() => parseImportRules(notYaml)).toThrow(/YAML/);
  });

  it("overrides file loads", () => {
    // Act
    const overrides = loadOverrides();

    // Assert
    expect(Array.isArray(overrides)).toBe(true);
    for (const o of overrides) expect(o.reason.length).toBeGreaterThan(0);
    expect(parseOverrides("version: 1\noverrides: []\n")).toEqual([]);
    expect(
      parseOverrides(
        "version: 1\noverrides:\n  - path: contest/5/\n    contest: cf:1990\n    reason: found it\n",
      ),
    ).toEqual([
      {
        path: "contest/5",
        ignore: false,
        problem: null,
        contest: "cf:1990",
        name: null,
        url: null,
        reason: "found it",
      },
    ]);
  });

  it("override given both ignore and problem is rejected", () => {
    // Arrange
    const both =
      "version: 1\noverrides:\n  - path: a\n    ignore: true\n    problem: cf:1A\n    reason: r\n";
    const none = "version: 1\noverrides:\n  - path: a\n    reason: r\n";
    const badId =
      "version: 1\noverrides:\n  - path: a\n    problem: codeforces 1A\n    reason: r\n";
    const noReason = "version: 1\noverrides:\n  - path: a\n    ignore: true\n";

    // Act and Assert
    expect(() => parseOverrides(both)).toThrow(/overrides\.0/);
    expect(() => parseOverrides(none)).toThrow(/overrides\.0/);
    expect(() => parseOverrides(badId)).toThrow(/overrides\.0\.problem/);
    expect(() => parseOverrides(noReason)).toThrow(/overrides\.0\.reason/);
  });
});
