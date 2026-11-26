import { describe, expect, it } from "vitest";
import type { ImportedSolution, ImportReport, SolutionStatus } from "./comp-import.ts";
import type { Grade, Identity, LookupMethod } from "./identity.ts";
import { renderReport, renderSummary } from "./report.ts";

function solution(
  path: string,
  unit: string,
  problemId: string,
  grade: Grade,
  status: SolutionStatus,
  lookup: { site: string | null; method: LookupMethod; idx: string | null } | null,
): ImportedSolution {
  const confidence = grade === "A" ? "exact" : grade === "D" ? "unknown" : "heuristic";
  const [site, code] = problemId.split(":") as [string, string];
  const identity: Identity = {
    problemId,
    site,
    code,
    contest: null,
    idx: lookup?.idx ?? null,
    name: null,
    url: null,
    grade,
    confidence,
    lookup:
      lookup === null
        ? null
        : {
            site: lookup.site,
            method: lookup.method,
            contestName: null,
            division: null,
            idx: lookup.idx,
            name: null,
          },
    reason: `reason of ${path}`,
  };
  return {
    path,
    unit,
    commit: "f".repeat(40),
    subject: "subject",
    date: "2025-01-01T00:00:00.000Z",
    layout: "L1",
    language: "C++",
    sha256: "e".repeat(64),
    identity,
    problemId,
    status,
  };
}

const REPORT: ImportReport = {
  repo: "/home/u/comp",
  ref: "HEAD",
  head: "1234567890abcdef1234567890abcdef12345678",
  solutions: [
    solution("contest/60/a.cpp", "contest/60", "atcoder:abc406_a", "A", "inserted", null),
    solution(
      "questions/two_knights/a.cpp",
      "questions/two_knights",
      "local:cses-two-knights",
      "B",
      "inserted",
      {
        site: "cses",
        method: "cses-name",
        idx: null,
      },
    ),
    solution("contest/5/a/main.cpp", "contest/5", "local:cf-fifth-contest-a", "C", "unchanged", {
      site: "cf",
      method: "contest-name",
      idx: "A",
    }),
    solution("contest/5/b/main.cpp", "contest/5", "local:cf-fifth-contest-b", "C", "moved", {
      site: "cf",
      method: "contest-name",
      idx: "B",
    }),
    solution(
      "questions/multisets/a.cpp",
      "questions/multisets",
      "local:comp-questions-multisets",
      "D",
      "present",
      {
        site: null,
        method: "manual",
        idx: null,
      },
    ),
  ],
  excluded: [
    { path: "refs/book/heap.cpp", rule: "root refs/", reason: "third party" },
    { path: "questions/stub_thing/main.cpp", rule: "no-output", reason: "no output statement" },
    { path: "contest/5/b/oldmain.cpp", rule: "auxiliary", reason: "not the main source" },
  ],
  nonSource: 4,
  removedProvisional: 1,
};

describe("import report", () => {
  it("summary counts imported, excluded and ambiguous solutions", () => {
    // Act
    const lines = renderSummary(REPORT).split("\n");

    // Assert
    expect(lines).toEqual(
      expect.arrayContaining([
        "comp import of /home/u/comp at 1234567 (HEAD)",
        "solutions: 5 imported (2 new, 1 unchanged, 1 moved, 1 already present)",
        "  by grade: A 1, B 1, C 2, D 1",
        "  by confidence: exact 1, heuristic 3, unknown 1",
        "  by site: atcoder 1, cf 2, cses 1, unknown 1",
        "excluded: 3 files (auxiliary 1, no-output 1, root refs/ 1)",
        "not source code: 4 files",
        "provisional problems removed: 1",
        "ambiguous: 3 solutions in 2 folders (grades C and D)",
      ]),
    );
    expect(renderSummary(REPORT)).toContain("--report");
  });

  it("detailed report lists exclusions by rule and ambiguous folders with an override suggestion", () => {
    // Act
    const text = renderReport(REPORT);
    const lines = text.split("\n");

    // Assert
    expect(lines).toContain(
      "solutions: 5 imported (2 new, 1 unchanged, 1 moved, 1 already present)",
    );
    expect(text).not.toContain("--report");
    expect(lines).toEqual(
      expect.arrayContaining([
        "excluded files",
        "  auxiliary (1): not the main source",
        "    contest/5/b/oldmain.cpp",
        "  root refs/ (1): third party",
        "    refs/book/heap.cpp",
        "ambiguous folders",
        "  contest/5: 2 solutions, grade C, site cf, reason of contest/5/a/main.cpp",
        "    contest/5/a/main.cpp -> local:cf-fifth-contest-a",
        "    contest/5/b/main.cpp -> local:cf-fifth-contest-b",
        "    suggested override:",
        "      - path: contest/5",
        "        contest: cf:<id>",
        "        reason: <why>",
        "  questions/multisets: 1 solution, grade D, site unknown, reason of questions/multisets/a.cpp",
        "      - path: questions/multisets",
        "        problem: <site>:<id>",
      ]),
    );
    expect(text).not.toContain("questions/two_knights/a.cpp ->");
    expect(text.indexOf("  auxiliary (1)")).toBeLessThan(text.indexOf("  root refs/ (1)"));
  });
});
