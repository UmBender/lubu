import { describe, expect, it } from "vitest";
import { buildCommitMessage, type CommitPlan } from "./commit-message.ts";
import type { CommitRecord } from "./git-log.ts";
import { classifyPath, type PathLayout } from "./layout.ts";
import { solvedAtStamp, trailerClaims, trailerIdentity } from "./lubu-trailers.ts";

const PLAN: CommitPlan = {
  kind: "contest",
  virtual: false,
  site: "gempro",
  name: "training contest 8",
  list: null,
  contest: null,
  problems: [{ id: "local:gempro-training-contest-8-a", path: "contest/189/a.cpp" }],
  link: null,
  solvedAt: "2026-12-03",
};

function layout(path: string): PathLayout {
  const found = classifyPath(path);
  if (found === null) throw new Error(path);
  return found;
}

function commit(hash: string, changes: CommitRecord["changes"]): CommitRecord {
  return { hash, authorDate: "2026-12-03T22:00:00-03:00", subject: "x", changes };
}

describe("lubu trailers", () => {
  it("trailer claims follow renames and forget deleted files", () => {
    const message = buildCommitMessage({
      ...PLAN,
      problems: [
        { id: "cf:1A", path: "contest/1/a.cpp" },
        { id: "cf:1B", path: "contest/1/b.cpp" },
      ],
    });

    const claims = trailerClaims(
      [
        commit("one", [
          { status: "A", path: "contest/1/a.cpp" },
          { status: "A", path: "contest/1/b.cpp" },
        ]),
        commit("two", [
          { status: "R", from: "contest/1/a.cpp", path: "contest/2/a.cpp" },
          { status: "D", path: "contest/1/b.cpp" },
        ]),
        commit("three", [{ status: "M", path: "contest/2/a.cpp" }]),
      ],
      new Map([["one", message]]),
    );

    expect([...claims.keys()]).toEqual(["contest/2/a.cpp"]);
    expect(claims.get("contest/2/a.cpp")).toMatchObject({ commit: "one", problemId: "cf:1A" });
  });

  it("trailer claims of a later lubu commit replace the earlier ones", () => {
    const first = buildCommitMessage({ ...PLAN, problems: [{ id: "cf:1A", path: "p/a.cpp" }] });
    const second = buildCommitMessage({ ...PLAN, problems: [{ id: "cf:2A", path: "p/a.cpp" }] });

    const claims = trailerClaims(
      [
        commit("one", [{ status: "A", path: "p/a.cpp" }]),
        commit("two", [{ status: "M", path: "p/a.cpp" }]),
      ],
      new Map([
        ["one", first],
        ["two", second],
      ]),
    );

    expect(claims.get("p/a.cpp")?.problemId).toBe("cf:2A");
  });

  it("a message that only mentions the trailer claims nothing", () => {
    const claims = trailerClaims(
      [commit("one", [{ status: "A", path: "p/a.cpp" }])],
      new Map([["one", "docs: about Lubu-Commit\n\nLubu-Commit: 9\n"]]),
    );

    expect(claims.size).toBe(0);
  });

  it("identity of a provisional trailer id is exact and keeps its lookup", () => {
    const identity = trailerIdentity(
      PLAN,
      PLAN.problems[0] ?? { id: "", path: "" },
      layout("contest/189/a.cpp"),
      null,
    );

    expect(identity).toMatchObject({
      problemId: "local:gempro-training-contest-8-a",
      confidence: "exact",
      grade: "A",
      idx: "A",
      lookup: { method: "gempro", contestName: "training contest 8" },
    });
  });

  it("identity of a trailer id the title cannot give waits for a manual lookup", () => {
    const identity = trailerIdentity(
      PLAN,
      { id: "local:something-else", path: "contest/189/a.cpp" },
      layout("contest/189/a.cpp"),
      null,
    );

    expect(identity.lookup).toMatchObject({ method: "manual" });
  });

  it("identity of a judge id takes the contest of the trailers", () => {
    const plan: CommitPlan = { ...PLAN, site: "codeforces", contest: "cf:2276" };

    const mine = trailerIdentity(
      plan,
      { id: "cf:2276A", path: "contest/189/a.cpp" },
      layout("contest/189/a.cpp"),
      null,
    );
    const other = trailerIdentity(
      plan,
      { id: "cf:4A", path: "contest/189/b.cpp" },
      layout("contest/189/b.cpp"),
      null,
    );

    expect(mine.contest).toMatchObject({ id: "cf:2276", site: "cf", code: "2276" });
    expect(mine.lookup).toBeNull();
    expect(other.contest).toBeNull();
  });

  it.each<[string, string]>([
    ["2026-12-03", "2026-12-04T01:00:00.000Z"],
    ["2026-12-01", "2026-12-01T12:00:00.000Z"],
  ])("solved at %s committed late on 2026-12-03 is stored as %s", (solvedAt, expected) => {
    const committed = Date.parse("2026-12-03T22:00:00-03:00");

    expect(solvedAtStamp(solvedAt, "2026-12-03", committed)).toBe(expected);
  });
});
