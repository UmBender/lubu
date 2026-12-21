import { describe, expect, it } from "vitest";
import { fixtureFor, fixtureHttp } from "../../tests/fixtures/judges.ts";
import { computePeerBenchmarks } from "./benchmarks.ts";
import { codeforcesApi, codeforcesBenchmarkSource } from "./codeforces.ts";

describe("codeforces client", () => {
  it("codeforces client parses the recorded problemset", async () => {
    // Arrange
    const api = codeforcesApi(fixtureHttp());

    // Act
    const problems = await api.problemset();

    // Assert
    expect(problems).toHaveLength(29);
    expect(problems).toContainEqual({
      contestId: 2171,
      index: "A",
      name: "Shizuku Hoshikawa and Farm Legs",
      rating: 800,
      tags: ["brute force", "math"],
    });
    expect(problems.find((p) => p.contestId === 2171 && p.index === "C2")?.name).toBe(
      "Renako Amaori and XOR Game (hard version)",
    );
  });

  it("codeforces problemset given statistics returns the solved counts", async () => {
    // Arrange
    const http = fixtureHttp();
    const api = codeforcesApi(http);

    // Act
    const catalog = await api.catalog();

    // Assert
    expect(catalog.problems).toHaveLength(29);
    expect(catalog.solvedCounts.size).toBe(29);
    expect(catalog.solvedCounts.get("2178A")).toBe(27209);
    expect(catalog.solvedCounts.get("2183D2")).toBe(2697);
    expect(http.calls).toHaveLength(1);
  });

  it("codeforces client parses the recorded contest list", async () => {
    // Arrange
    const http = fixtureHttp();
    const api = codeforcesApi(http);

    // Act
    const contests = await api.contests(false);

    // Assert
    expect(contests).toHaveLength(31);
    expect(contests).toContainEqual({
      id: 2171,
      name: "Codeforces Round 1065 (Div. 3)",
      startTimeSeconds: 1763649300,
      durationSeconds: 9000,
    });
    expect(http.calls.map(fixtureFor)).toEqual(["codeforces/contest.list.json"]);
  });

  it("codeforces client parses the recorded gym contest list", async () => {
    // Arrange
    const http = fixtureHttp();

    // Act
    const gyms = await codeforcesApi(http).contests(true);

    // Assert
    expect(gyms).toEqual([
      {
        id: 106796,
        name: "2025-2026 ICPC North America Championship (NAC 2026)",
        startTimeSeconds: 1793793600,
        durationSeconds: 18000,
      },
    ]);
    expect(http.calls.map(fixtureFor)).toEqual(["codeforces/contest.list.gym.json"]);
  });

  it("codeforces client parses the recorded user status", async () => {
    // Arrange
    const http = fixtureHttp();

    // Act
    const submissions = await codeforcesApi(http).userStatus("lubu owner");

    // Assert
    expect(http.calls.map(fixtureFor)).toEqual(["codeforces/user.status.json"]);
    expect(new URL(http.calls[0] ?? "").searchParams.get("handle")).toBe("lubu owner");
    expect(submissions).toHaveLength(11);
    expect(submissions.find((s) => s.id === 391709468)).toEqual({
      id: 391709468,
      contestId: 1110,
      creationTimeSeconds: 1790109722,
      problem: {
        contestId: 1110,
        index: "C",
        name: "Meaningless Operations",
        rating: 1500,
        tags: ["constructive algorithms", "math", "number theory"],
      },
      author: {
        participantType: "PRACTICE",
        members: [{ handle: "lubu-owner" }],
        startTimeSeconds: 1549546500,
      },
      programmingLanguage: "C++23 (GCC 14-64, msys2)",
      verdict: "WRONG_ANSWER",
      passedTestCount: 2,
      timeConsumedMillis: 31,
      memoryConsumedBytes: 0,
    });
  });

  it("codeforces client parses the recorded user rating", async () => {
    // Arrange
    const http = fixtureHttp();

    // Act
    const changes = await codeforcesApi(http).userRating("lubu-owner");

    // Assert
    expect(http.calls.map(fixtureFor)).toEqual(["codeforces/user.rating.json"]);
    expect(changes).toContainEqual({
      contestId: 2183,
      contestName: "Hello 2026",
      rank: 741,
      ratingUpdateTimeSeconds: 1767807300,
      oldRating: 1676,
      newRating: 1797,
    });
  });

  it("codeforces client given a FAILED status throws its comment", async () => {
    // Arrange
    const http = fixtureHttp({
      override: () => '{"status":"FAILED","comment":"handle: User with handle x not found"}',
    });

    // Act and Assert
    await expect(codeforcesApi(http).userStatus("x")).rejects.toThrow(
      "codeforces: handle: User with handle x not found",
    );
  });

  it("codeforces client given an unexpected shape throws", async () => {
    // Arrange
    const http = fixtureHttp({ override: () => '{"status":"OK","result":[{"id":"nope"}]}' });

    // Act and Assert
    await expect(codeforcesApi(http).contests(false)).rejects.toThrow(/codeforces/);
  });

  it("codeforces adapter fetches contest standings and rating changes for peer benchmarks", async () => {
    // Arrange
    const http = fixtureHttp();
    const source = codeforcesBenchmarkSource(http);

    // Act
    const result = await source.fetchContestSamples({
      contestId: "cf:2183",
      site: "cf",
      contestCode: "2183",
      userRating: 1676,
    });

    // Assert
    expect(http.calls.map(fixtureFor)).toEqual([
      "codeforces/contest.ratingChanges-2183.json",
      "codeforces/contest.standings-2183.json",
    ]);
    expect(result.status).toBe("ok");
    if (result.status !== "ok") return;
    expect(result.source).toBe("cf-api");

    // Verify no handles leak out of the adapter
    const d2Samples = result.samplesByProblem.get("cf:2183D2") ?? [];
    for (const s of d2Samples) {
      expect(Object.keys(s).sort()).toEqual(["rating", "solveMinutes"]);
    }
    // 9 peers + 9 higher + 1 outside (newcomer oldRating=0, out-of-competition, team and unsolved excluded)
    expect(d2Samples).toHaveLength(19);

    const bands = computePeerBenchmarks(d2Samples, 1676);
    expect(bands).toEqual([
      {
        band: "peer",
        p25Minutes: 16,
        medianMinutes: 20,
        p75Minutes: 24,
        sampleSize: 9,
        ratingLow: 1576,
        ratingHigh: 1776,
      },
      {
        band: "higher",
        p25Minutes: 8,
        medianMinutes: 10,
        p75Minutes: 12,
        sampleSize: 9,
        ratingLow: 1876,
        ratingHigh: 2076,
      },
    ]);
  });

  it("codeforces adapter handles gyms, missing ratings, unrated contests and out-of-order solves", async () => {
    // Arrange
    const http = fixtureHttp();
    const source = codeforcesBenchmarkSource(http);

    // Act
    const gym = await source.fetchContestSamples({
      contestId: "cf:106796",
      site: "cf",
      contestCode: "106796",
      userRating: 1700,
    });
    const noRating = await source.fetchContestSamples({
      contestId: "cf:2183",
      site: "cf",
      contestCode: "2183",
      userRating: null,
    });
    const unrated = await source.fetchContestSamples({
      contestId: "cf:2162",
      site: "cf",
      contestCode: "2162",
      userRating: 1540,
    });
    const emptyRatingsHttp = fixtureHttp({
      override: (u) => (u.includes("contest.ratingChanges") ? '{"status":"OK","result":[]}' : null),
    });
    const emptyRatings = await codeforcesBenchmarkSource(emptyRatingsHttp).fetchContestSamples({
      contestId: "cf:2183",
      site: "cf",
      contestCode: "2183",
      userRating: 1676,
    });
    // Out-of-order solve: solves B at 10m first, then A at 15m -> B=10m, A=5m
    const outOfOrderHttp = fixtureHttp({
      override: (u) => {
        if (u.includes("contest.ratingChanges")) {
          return JSON.stringify({
            status: "OK",
            result: [{ contestId: 2200, handle: "c1", oldRating: 1800, newRating: 1810 }],
          });
        }
        if (u.includes("contest.standings")) {
          return JSON.stringify({
            status: "OK",
            result: {
              contest: { id: 2200, name: "R" },
              problems: [
                { index: "A", name: "A" },
                { index: "B", name: "B" },
              ],
              rows: [
                {
                  party: { members: [{ handle: "c1" }], participantType: "CONTESTANT" },
                  problemResults: [
                    { points: 500, bestSubmissionTimeSeconds: 900 },
                    { points: 1000, bestSubmissionTimeSeconds: 600 },
                  ],
                },
              ],
            },
          });
        }
        return null;
      },
    });
    const outOfOrder = await codeforcesBenchmarkSource(outOfOrderHttp).fetchContestSamples({
      contestId: "cf:2200",
      site: "cf",
      contestCode: "2200",
      userRating: 1800,
    });
    const invalidId = await source.fetchContestSamples({
      contestId: "cf:not-a-number",
      site: "cf",
      contestCode: "not-a-number",
      userRating: 1676,
    });
    const failedStandingsHttp = fixtureHttp({
      fail: (u) => u.includes("contest.standings"),
    });
    const failedStandings = await codeforcesBenchmarkSource(
      failedStandingsHttp,
    ).fetchContestSamples({
      contestId: "cf:2183",
      site: "cf",
      contestCode: "2183",
      userRating: 1676,
    });

    // Assert
    expect(gym.status).toBe("unavailable");
    if (gym.status === "unavailable") expect(gym.reason).toMatch(/gym/i);
    expect(noRating.status).toBe("unavailable");
    if (noRating.status === "unavailable") expect(noRating.reason).toMatch(/rating/i);
    expect(unrated.status).toBe("unavailable");
    expect(emptyRatings.status).toBe("unavailable");
    if (emptyRatings.status === "unavailable") expect(emptyRatings.reason).toMatch(/rating/i);
    expect(invalidId.status).toBe("unavailable");
    if (invalidId.status === "unavailable") expect(invalidId.reason).toMatch(/invalid/i);
    expect(failedStandings.status).toBe("unavailable");
    if (failedStandings.status === "unavailable")
      expect(failedStandings.reason).toMatch(/fixture failure/i);
    // Gym and missing-rating made 0 calls; unrated stopped after ratingChanges (1 call)
    expect(http.calls).toHaveLength(1);
    expect(outOfOrder.status).toBe("ok");
    if (outOfOrder.status === "ok") {
      expect(outOfOrder.samplesByProblem.get("cf:2200B")).toEqual([
        { rating: 1800, solveMinutes: 10 },
      ]);
      expect(outOfOrder.samplesByProblem.get("cf:2200A")).toEqual([
        { rating: 1800, solveMinutes: 5 },
      ]);
    }
  });
});
