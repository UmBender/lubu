import { describe, expect, it } from "vitest";
import { README_CASES, README_TEXTS } from "../../tests/fixtures/comp-repo.ts";
import { parseCommitSubject } from "./commit-grammar.ts";
import { findOverride, type Override } from "./config.ts";
import { readmeLink, resolveIdentity, type Identity } from "./identity.ts";
import { classifyPath } from "./layout.ts";

function identity(
  path: string,
  subject: string | null,
  extra: { mixed?: boolean; readmeUrl?: string | null; override?: Override | null } = {},
): Identity {
  const layout = classifyPath(path);
  if (layout === null) throw new Error(`no layout for ${path}`);
  return resolveIdentity({
    layout,
    claim: subject === null ? null : parseCommitSubject(subject),
    mixed: extra.mixed ?? false,
    readmeUrl: extra.readmeUrl ?? null,
    override: extra.override ?? null,
  });
}

const brief = (i: Identity) => [i.problemId, i.grade, i.confidence];

function override(fields: Partial<Override> & { path: string }): Override {
  return {
    ignore: false,
    problem: null,
    contest: null,
    name: null,
    url: null,
    reason: "test",
    ...fields,
  };
}

describe("identity", () => {
  it("readme link is the first url of the refs line", () => {
    // Act and Assert
    expect(README_TEXTS.map((r) => readmeLink(r.text))).toEqual(README_TEXTS.map((r) => r.url));
  });

  it("identity from a readme link is exact", () => {
    // Act
    const got = README_CASES.map(({ url, path }) => identity(path, null, { readmeUrl: url }));

    // Assert
    README_CASES.forEach(({ problem }, i) => {
      const id = got[i];
      if (problem === null) expect(id?.grade).not.toBe("A");
      else expect(id && brief(id)).toEqual([problem, "A", "exact"]);
    });
    const contest = identity("contest/13/a/main.cpp", "feat: 13º contest from codeforces", {
      readmeUrl: README_CASES[0]?.url ?? null,
    });
    expect(contest.contest).toEqual({ id: "cf:1989", site: "cf", code: "1989", name: "1989" });
    expect(contest.idx).toBe("A");
    expect(contest.lookup).toBeNull();
  });

  it("atcoder contests are exact from the name", () => {
    // Act
    const abc = identity("contest/60/a.cpp", "add: contest atcoder beginner contest 406");
    const awc = identity("contest/61/b.cpp", "add: atcoder weekday contest 0101 beta from atcoder");
    const awcShort = identity(
      "contest/62/a.cpp",
      "add: contest atcoder weekday contest 102 beta from atcoder",
    );
    const awcInferred = identity(
      "contest/63/c.cpp",
      "add: contest AtCoder Weekday Contest 0104 Beta",
    );
    const virtual = identity(
      "contest/virtual/2/c.cpp",
      "add: virtual contest beginner contest 326 from atcoder",
    );
    const arc = identity(
      "contest/64/d.cpp",
      "feat: add contest atcoder regular contest 190 from atcoder",
    );
    const agc = identity("contest/65/a/main.cpp", "add: contest grand contest 70 from atcoder");

    // Assert
    expect([abc, awc, awcShort, awcInferred, virtual, arc, agc].map(brief)).toEqual([
      ["atcoder:abc406_a", "A", "exact"],
      ["atcoder:awc0101_b", "A", "exact"],
      ["atcoder:awc0102_a", "A", "exact"],
      ["atcoder:awc0104_c", "A", "exact"],
      ["atcoder:abc326_c", "A", "exact"],
      ["atcoder:arc190_d", "A", "exact"],
      ["atcoder:agc070_a", "A", "exact"],
    ]);
    expect(abc.contest).toEqual({
      id: "atcoder:abc406",
      site: "atcoder",
      code: "abc406",
      name: "atcoder beginner contest 406",
    });
    expect([abc.site, abc.code, abc.idx]).toEqual(["atcoder", "abc406_a", "A"]);
  });

  it("codeforces rounds, cses names and codechef starters become provisional with a lookup", () => {
    // Act
    const round = identity(
      "contest/135/a.cpp",
      "add: contest codeforces round 1065 div.3 from codeforces",
    );
    const global = identity(
      "contest/141/b.cpp",
      "add: contest codeforces global round 31 div.1 + div.2 from codeforces",
    );
    const neowise = identity(
      "contest/70/a/main.cpp",
      "add: contest neowise labs contest 1 round 1018 div.1+2 from codeforces",
    );
    const edu = identity(
      "contest/80/c1.cpp",
      "add: contest educational round 177 div.2 from codeforces",
    );
    const goodbye = identity("contest/146/a.cpp", "add: contest good bye 2025 from codeforces");
    const bare = identity("contest/90/a.cpp", "add: contest 1005 div.2 from codeforces");
    const cses = identity("questions/two_knights/a.cpp", "add: question two knights from cses");
    const chef = identity("contest/184/c.cpp", "add: contest starters 265 from codechef");

    // Assert
    expect([round, global, neowise, edu, goodbye, bare, cses, chef].map(brief)).toEqual([
      ["local:cf-round-1065-div-3-a", "B", "heuristic"],
      ["local:cf-global-round-31-div-1-div-2-b", "B", "heuristic"],
      ["local:cf-neowise-labs-contest-1-round-1018-div-1-2-a", "B", "heuristic"],
      ["local:cf-educational-round-177-div-2-c1", "B", "heuristic"],
      ["local:cf-good-bye-2025-a", "B", "heuristic"],
      ["local:cf-1005-div-2-a", "B", "heuristic"],
      ["local:cses-two-knights", "B", "heuristic"],
      ["local:codechef-starters-265-c", "B", "heuristic"],
    ]);
    expect(round.lookup).toEqual({
      site: "cf",
      method: "cf-round",
      contestName: "codeforces round 1065 div.3",
      division: "3",
      idx: "A",
      name: null,
    });
    expect([global.lookup?.division, neowise.lookup?.division, goodbye.lookup?.division]).toEqual([
      "1+2",
      "1+2",
      null,
    ]);
    expect(round.contest).toBeNull();
    expect([round.site, round.code]).toEqual(["local", "cf-round-1065-div-3-a"]);
    expect(cses.lookup).toEqual({
      site: "cses",
      method: "cses-name",
      contestName: null,
      division: null,
      idx: null,
      name: "two knights",
    });
    expect(chef.lookup).toEqual({
      site: "codechef",
      method: "codechef-contest",
      contestName: "starters 265",
      division: null,
      idx: "C",
      name: null,
    });
  });

  it("questions on codeforces or atcoder by name are heuristic", () => {
    // Act
    const cf = identity("questions/kayaking/a.cpp", "add: question kayaking from codeforces");
    const ac = identity("questions/taro/main.cpp", "feat: Taro question from atcoder");
    const usaco = identity(
      "questions/paired_up/a.cpp",
      "add: question paired up from usaco 2017 silver",
    );
    const japan = identity("contest/japan/a/main.cpp", "add: contest ICPC japan from codeforces");
    const ordinal = identity("contest/5/a/main.cpp", "feat: fifth contest from codeforces");
    const gempro = identity(
      "contest/170/a.cpp",
      "feat: add contest training contest 8 from gempro judge",
    );
    const list = identity(
      "tem_que_saber/bfs/8/main.cpp",
      "feat: add question 8 from tem que saber - bfs from gempro",
    );
    const refs = identity(
      "gempro/refs/contest_5/a.cpp",
      "feat: add contest gempro contest 5 from gempro",
    );

    // Assert
    expect([cf, ac, usaco, japan, ordinal, gempro, list, refs].map(brief)).toEqual([
      ["local:cf-kayaking", "C", "heuristic"],
      ["local:atcoder-taro", "C", "heuristic"],
      ["local:usaco-paired-up", "C", "heuristic"],
      ["local:cf-icpc-japan-a", "C", "heuristic"],
      ["local:cf-fifth-contest-a", "C", "heuristic"],
      ["local:gempro-training-contest-8-a", "C", "heuristic"],
      ["local:gempro-tem-que-saber-bfs-8", "C", "heuristic"],
      ["local:gempro-contest-5-a", "C", "heuristic"],
    ]);
    expect([cf, usaco, japan, ordinal, gempro].map((i) => i.lookup?.method)).toEqual([
      "problem-name",
      "manual",
      "contest-name",
      "contest-name",
      "gempro",
    ]);
    expect(list.lookup).toEqual({
      site: "gempro",
      method: "gempro",
      contestName: "tem que saber - bfs",
      division: null,
      idx: "8",
      name: null,
    });
    expect(cf.name).toBe("kayaking");
  });

  it("mixed commit gives the name only to the matching folder", () => {
    // Arrange
    const subject = "feat: Find minimum operations question from codeforces";

    // Act
    const matching = identity("questions/find_minimum_operations/main.cpp", subject, {
      mixed: true,
    });
    const other = identity("questions/other_thing/main.cpp", subject, { mixed: true });
    const cses = identity("questions/two_sets/main.cpp", "add: questions from cses", {
      mixed: true,
    });

    // Assert
    expect([matching, other, cses].map(brief)).toEqual([
      ["local:cf-find-minimum-operations", "C", "heuristic"],
      ["local:cf-other-thing", "C", "heuristic"],
      ["local:cses-two-sets", "C", "heuristic"],
    ]);
    expect(matching.lookup?.name).toBe("Find minimum operations");
    expect(other.lookup?.name).toBe("other thing");
    expect(other.reason).toMatch(/mix/);
    expect(cses.lookup?.method).toBe("cses-name");
  });

  it("unknown site or kind mismatch gives an unknown identity", () => {
    // Act
    const mismatch = identity(
      "contest/virtual/5/a.cpp",
      "add: question tree distances i from cses",
      { mixed: true },
    );
    const site = identity(
      "questions/multisets/a.cpp",
      "add: question multisets from m(it)^2 2024 Winter Advanced Round",
    );
    const none = identity("dp_study/frog1/main.cpp", null);
    const noSite = identity(
      "dp_study/frog1push/main.cpp",
      "add: question frog1 implemented in a push version",
    );

    // Assert
    expect([mismatch, site, none, noSite].map(brief)).toEqual([
      ["local:comp-contest-virtual-5-a", "D", "unknown"],
      ["local:comp-questions-multisets", "D", "unknown"],
      ["local:comp-dp-study-frog1", "D", "unknown"],
      ["local:comp-dp-study-frog1push", "D", "unknown"],
    ]);
    expect(mismatch.lookup).toEqual({
      site: null,
      method: "manual",
      contestName: null,
      division: null,
      idx: "A",
      name: null,
    });
    expect(site.lookup?.name).toBe("multisets");
  });

  it("override problem or contest wins over the commit", () => {
    // Act
    const byContest = identity("contest/5/b/main.cpp", "feat: fifth contest from codeforces", {
      override: override({ path: "contest/5", contest: "cf:1990" }),
    });
    const byProblem = identity(
      "questions/paired_up/a.cpp",
      "add: question paired up from usaco 2017 silver",
      {
        override: override({
          path: "questions/paired_up",
          problem: "local:usaco-2017-silver-paired-up",
          name: "Paired Up",
          url: "https://example.com/paired-up",
        }),
      },
    );
    const atcoder = identity("contest/30/d/main.cpp", null, {
      override: override({ path: "contest/30", contest: "atcoder:abc221" }),
    });

    // Assert
    expect([byContest, byProblem, atcoder].map(brief)).toEqual([
      ["cf:1990B", "A", "exact"],
      ["local:usaco-2017-silver-paired-up", "A", "exact"],
      ["atcoder:abc221_d", "A", "exact"],
    ]);
    expect(byContest.contest).toEqual({ id: "cf:1990", site: "cf", code: "1990", name: "1990" });
    expect([byProblem.name, byProblem.url, byProblem.lookup, byProblem.reason]).toEqual([
      "Paired Up",
      "https://example.com/paired-up",
      null,
      "override: test",
    ]);
    expect(() =>
      identity("questions/x/main.cpp", null, {
        override: override({ path: "questions/x", contest: "cf:1990" }),
      }),
    ).toThrow(/letter/);
  });

  it("most specific override path wins", () => {
    // Arrange
    const overrides = [
      override({ path: "contest/5", contest: "cf:1990" }),
      override({ path: "contest/5/b/main.cpp", problem: "cf:1991B" }),
      override({ path: "contest/50", ignore: true }),
    ];

    // Act and Assert
    expect(findOverride("contest/5/b/main.cpp", overrides)?.problem).toBe("cf:1991B");
    expect(findOverride("contest/5/a/main.cpp", overrides)?.contest).toBe("cf:1990");
    expect(findOverride("contest/50/a.cpp", overrides)?.ignore).toBe(true);
    expect(findOverride("contest/500/a.cpp", overrides)).toBeNull();
  });

  it("identity given an L8 path returns exact problem and contest ids", () => {
    // Act
    const cf = identity("contest/cf/2293/c1.cpp", null);
    const ac = identity("contest/atcoder/abc488/a.cpp", null);
    const chef = identity("contest/codechef/START268B/INCMEX.cpp", null);
    const gempro = identity("contest/gempro/training-8/b.cpp", null);

    // Assert
    expect([cf, ac, chef, gempro].map(brief)).toEqual([
      ["cf:2293C1", "A", "exact"],
      ["atcoder:abc488_a", "A", "exact"],
      ["codechef:INCMEX", "A", "exact"],
      ["gempro:training-8-b", "A", "exact"],
    ]);
    expect(cf.contest).toEqual({ id: "cf:2293", site: "cf", code: "2293", name: "2293" });
    expect(ac.contest).toEqual({
      id: "atcoder:abc488",
      site: "atcoder",
      code: "abc488",
      name: "abc488",
    });
    expect(chef.contest).toEqual({
      id: "codechef:START268B",
      site: "codechef",
      code: "START268B",
      name: "START268B",
    });
    expect(chef.idx).toBe("INCMEX");
    expect(chef.lookup).toBeNull();
  });

  it("identity given an L8 path lets override and readme take precedence", () => {
    // Act
    const withOverride = identity("contest/cf/2293/a.cpp", null, {
      override: override({ path: "contest/cf/2293/a.cpp", problem: "cf:9999Z" }),
    });
    const withReadme = identity("contest/cf/2293/a.cpp", null, {
      readmeUrl: "https://codeforces.com/contest/1989/problem/B",
    });

    // Assert
    expect(brief(withOverride)).toEqual(["cf:9999Z", "A", "exact"]);
    expect(brief(withReadme)).toEqual(["cf:1989B", "A", "exact"]);
  });
});
