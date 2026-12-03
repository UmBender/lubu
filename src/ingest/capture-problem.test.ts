import { describe, expect, it } from "vitest";
import {
  CF_CONTEST_URL,
  CF_PROBLEM_URL,
  CF_PROBLEMSET_URL,
  OTHER_URL,
} from "../../tests/fixtures/capture.ts";
import {
  fileLetter,
  inferProblem,
  problemFromText,
  type OpenContest,
  type ProblemContext,
} from "./capture-problem.ts";

function contest(contestId: string, name: string = contestId): OpenContest {
  return {
    participationId: 1,
    contestId,
    name,
    mode: "live",
    startedAt: "2026-12-03T12:00:00.000Z",
  };
}

function context(fields: Partial<ProblemContext> = {}): ProblemContext {
  return {
    compPath: "contest/189/b.cpp",
    file: "/work/comp/contest/189/b.cpp",
    readmeUrl: null,
    contest: null,
    known: new Map(),
    previous: null,
    ...fields,
  };
}

describe("capture problem", () => {
  it.each<[string, string | null, string | null]>([
    ["/work/comp/contest/189/b.cpp", "contest/189/b.cpp", "B"],
    ["/work/comp/contest/5/c/main.cpp", "contest/5/c/main.cpp", "C"],
    ["/work/comp/questions/foo/a.cpp", "questions/foo/a.cpp", null],
    ["/tmp/x/d1.py", null, "D1"],
    ["/tmp/x/e/main.cpp", null, "E"],
    ["/tmp/work/main.cpp", null, null],
    ["/tmp/x/solution.cpp", null, null],
    ["/work/comp/scratch/f.cpp", "scratch/f.cpp", "F"],
  ])("file letter of %s (comp path %s) is %s", (file, compPath, expected) => {
    expect(fileLetter(file, compPath)).toBe(expected);
  });

  it.each<[string, OpenContest | null, string]>([
    ["cf:2154B", null, "cf:2154B"],
    ["cf:2154b", null, "cf:2154B"],
    ["2154F1", null, "cf:2154F1"],
    ["atcoder:abc485_c", null, "atcoder:abc485_c"],
    ["gempro:pratica-3-a", null, "gempro:pratica-3-a"],
    [CF_PROBLEM_URL, null, "cf:2154B"],
    [CF_PROBLEMSET_URL, null, "cf:4A"],
    [CF_CONTEST_URL, null, "cf:2154B"],
    ["c", contest("cf:2154"), "cf:2154C"],
    ["D", contest("atcoder:abc485"), "atcoder:abc485_d"],
  ])("problem given as %s is read", (text, open, expected) => {
    expect(problemFromText(text, context({ contest: open })).problemId).toBe(expected);
  });

  it.each(["c", "nonsense", OTHER_URL, ""])(
    "problem given as %o without a contest throws",
    (text) => {
      expect(() => problemFromText(text, context())).toThrow("<site>:<code>");
    },
  );

  it.each<[string, string, string]>([
    ["cf:2154", "Contest 2154", "cf:2154B"],
    ["atcoder:abc485", "abc485", "atcoder:abc485_b"],
    ["codechef:START266", "START266", "codechef:START266B"],
    [
      "local:gempro-training-contest-8",
      "gempro training contest 8",
      "local:gempro-training-contest-8-b",
    ],
    ["local:treino-de-sabado", "treino de sabado", "local:treino-de-sabado-b"],
    ["gempro:training-8", "training-8", "local:gempro-training-8-b"],
    [
      "local:codeforces-round-1065-div-3",
      "codeforces round 1065 div.3",
      "local:cf-round-1065-div-3-b",
    ],
    ["local:atcoder-weekend-open", "atcoder weekend open", "local:atcoder-weekend-open-b"],
  ])("letter B in the open contest %s (%s) is %s", (id, name, expected) => {
    const found = inferProblem(context({ contest: contest(id, name) }));

    expect(found?.reason).toBe("contest");
    expect(found?.identity.problemId).toBe(expected);
  });

  it("problem of a free named gempro contest waits for the gempro lookup", () => {
    const found = inferProblem(
      context({
        contest: contest("local:gempro-training-contest-8", "gempro training contest 8"),
      }),
    );

    expect(found?.identity.lookup).toMatchObject({
      site: "gempro",
      method: "gempro",
      contestName: "training contest 8",
      idx: "B",
    });
  });

  it("problem of a contest without a known site waits for a manual lookup", () => {
    const found = inferProblem(context({ contest: contest("local:treino", "treino") }));

    expect(found?.identity.lookup).toMatchObject({ site: null, method: "manual", idx: "B" });
  });

  it("known problem of the open contest wins over a derived id", () => {
    const found = inferProblem(
      context({
        contest: contest("gempro:training-8"),
        known: new Map([["B", "gempro:two-sum"]]),
      }),
    );

    expect(found?.identity.problemId).toBe("gempro:two-sum");
  });

  it("exact contest wins over a readme link and a non exact one does not", () => {
    const exact = inferProblem(
      context({ contest: contest("cf:2154"), readmeUrl: CF_PROBLEMSET_URL }),
    );
    const other = inferProblem(
      context({ contest: contest("local:treino", "treino"), readmeUrl: CF_PROBLEMSET_URL }),
    );

    expect(exact?.identity.problemId).toBe("cf:2154B");
    expect(other?.identity.problemId).toBe("cf:4A");
  });

  it("without a contest the readme link wins over the previous attempt", () => {
    const found = inferProblem(context({ readmeUrl: CF_PROBLEMSET_URL, previous: "cf:1A" }));

    expect(found?.reason).toBe("readme");
    expect(found?.identity.problemId).toBe("cf:4A");
  });

  it("without contest or readme the previous attempt of the comp file is used", () => {
    const found = inferProblem(context({ previous: "cf:1A", readmeUrl: OTHER_URL }));

    expect(found?.reason).toBe("previous");
    expect(found?.identity.problemId).toBe("cf:1A");
  });

  it("a file without a letter ignores the open contest", () => {
    const found = inferProblem(
      context({
        compPath: "questions/foo/main.cpp",
        file: "/work/comp/questions/foo/main.cpp",
        contest: contest("cf:2154"),
      }),
    );

    expect(found).toBeNull();
  });

  it("a file outside the comp never reuses a previous attempt", () => {
    const found = inferProblem(
      context({ compPath: null, file: "/tmp/x/main.cpp", previous: "cf:1A" }),
    );

    expect(found).toBeNull();
  });
});
