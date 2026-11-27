import { describe, expect, it } from "vitest";
import { fixtureFor, fixtureHttp } from "../../tests/fixtures/judges.ts";
import { codeforcesApi } from "./codeforces.ts";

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
});
