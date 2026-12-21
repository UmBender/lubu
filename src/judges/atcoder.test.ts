import { describe, expect, it } from "vitest";
import { fixtureFor, fixtureHttp } from "../../tests/fixtures/judges.ts";
import { atcoderApi, atcoderBenchmarkSource, homeContests, SUBMISSIONS_PAGE } from "./atcoder.ts";

function submission(id: number, second: number) {
  return {
    id,
    epoch_second: second,
    problem_id: "abc363_a",
    contest_id: "abc363",
    user_id: "lubu-owner",
    language: "C++ 20 (gcc 12.2)",
    point: 100,
    length: 480,
    result: "AC",
    execution_time: 1,
  };
}

describe("atcoder client", () => {
  it("atcoder client parses the recorded problems, models and contests", async () => {
    // Arrange
    const api = atcoderApi(fixtureHttp());

    // Act
    const problems = await api.problems();
    const models = await api.models();
    const contests = await api.contests();
    const links = await api.contestProblems();

    // Assert
    expect(problems).toHaveLength(10);
    expect(problems).toContainEqual({
      id: "abc363_a",
      contestId: "adt_easy_20261119_2",
      index: "A",
      name: "Piling Up",
    });
    expect(models.get("abc363_c")).toBe(602);
    expect(models.get("abc221_a")).toBe(-1081);
    expect(contests).toContainEqual({
      id: "abc020",
      title: "AtCoder Beginner Contest 020",
      startEpochSecond: 1426939200,
      durationSecond: 7200,
    });
    expect(links).toContainEqual({ contestId: "abc363", problemId: "abc363_a", index: "A" });
  });

  it("atcoder client parses the recorded submissions", async () => {
    // Arrange
    const http = fixtureHttp();

    // Act
    const submissions = await atcoderApi(http).submissions("lubu owner");

    // Assert
    expect(submissions).toHaveLength(7);
    expect(submissions[0]).toEqual({
      id: 55773725,
      epochSecond: 1721477064,
      problemId: "abc363_a",
      contestId: "abc363",
      language: "C++ 20 (gcc 12.2)",
      result: "AC",
      executionTime: 1,
    });
    expect(http.calls.map(fixtureFor)).toEqual(["atcoder/submissions.json"]);
    expect(new URL(http.calls[0] ?? "").searchParams.get("user")).toBe("lubu owner");
  });

  it("atcoder client pages submissions until a short page", async () => {
    // Arrange
    const first = Array.from({ length: SUBMISSIONS_PAGE }, (_, i) => submission(i + 1, i + 1));
    const second = [submission(500, 500), submission(501, 501), submission(502, 503)];
    const http = fixtureHttp({
      override: (url) => {
        const from = new URL(url).searchParams.get("from_second");
        return JSON.stringify(from === "0" ? first : from === "500" ? second : []);
      },
    });

    // Act
    const submissions = await atcoderApi(http).submissions("me");

    // Assert
    expect(http.calls.map((u) => new URL(u).searchParams.get("from_second"))).toEqual(["0", "500"]);
    expect(submissions).toHaveLength(502);
    expect(submissions.map((s) => s.id)).toEqual(Array.from({ length: 502 }, (_, i) => i + 1));
  });

  it("atcoder client given an unexpected shape throws", async () => {
    // Arrange
    const http = fixtureHttp({ override: () => '{"not":"a list"}' });

    // Act and Assert
    await expect(atcoderApi(http).problems()).rejects.toThrow(/atcoder/);
  });

  it("atcoder home contest of a problem is the earliest contest that has it", async () => {
    // Arrange
    const api = atcoderApi(fixtureHttp());
    const links = await api.contestProblems();
    const contests = await api.contests();

    // Act
    const home = homeContests(links, contests);

    // Assert
    expect(home.get("abc363_a")).toEqual({ contestId: "abc363", index: "A" });
    expect(home.get("abc221_b")).toEqual({ contestId: "abc221", index: "B" });
    expect(home.get("abc020_b")).toEqual({ contestId: "abc020", index: "B" });
  });

  it("atcoder benchmark source reports explicit unavailability without network calls", async () => {
    // Arrange
    const source = atcoderBenchmarkSource();

    // Act
    const result = await source.fetchContestSamples({
      contestId: "atcoder:abc363",
      site: "atcoder",
      contestCode: "abc363",
      userRating: 1600,
    });

    // Assert
    expect(source.site).toBe("atcoder");
    expect(result.status).toBe("unavailable");
    if (result.status === "unavailable") {
      expect(result.reason).toMatch(/atcoder.*standings/i);
    }
  });
});
