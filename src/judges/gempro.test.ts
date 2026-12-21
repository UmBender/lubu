import { describe, expect, it } from "vitest";
import { fixtureFor, fixtureHttp } from "../../tests/fixtures/judges.ts";
import { GEMPRO_PAGE, gemproApi, gemproBenchmarkSource, gemproCredentials } from "./gempro.ts";

const USER = "owner-handle";
const PASSWORD = "fixture-secret-pw";

describe("gempro client", () => {
  it("gempro client parses the recorded contests and a contest detail", async () => {
    // Arrange
    const api = gemproApi(fixtureHttp());

    // Act
    const contests = await api.contests();
    const detail = await api.contest("training-19");

    // Assert
    expect(contests).toHaveLength(6);
    expect(contests).toContainEqual({
      slug: "pratica-3",
      title: "Contest de Prática 3",
      startsAt: "2026-11-23T18:00:00Z",
      endsAt: "2026-11-23T20:00:00Z",
    });
    expect(detail.title).toBe("Training Contest 19");
    expect(detail.problems[0]).toEqual({
      slug: "training-19-a",
      title: "Virada de caixa",
      label: "A",
    });
    expect(detail.problems).toHaveLength(6);
  });

  it("gempro client parses the recorded collections", async () => {
    // Act
    const collections = await gemproApi(fixtureHttp()).collections();

    // Assert
    expect(collections).toHaveLength(1);
    expect(collections[0]?.slug).toBe("tqs-bfs");
    expect(collections[0]?.title).toBe("Tem Que Saber - BFS");
    expect(collections[0]?.problemSlugs).toHaveLength(19);
  });

  it("gempro client pages problems until a short page", async () => {
    // Arrange
    const full = Array.from({ length: GEMPRO_PAGE }, (_, i) => ({
      slug: `p-${i}`,
      title: `P ${i}`,
      solveCount: 0,
    }));
    const http = fixtureHttp({
      override: (url) => {
        if (!url.includes("/problems")) return null;
        const offset = new URL(url).searchParams.get("offset");
        return JSON.stringify({
          items: offset === "0" ? full : [{ slug: "last", title: "Last", solveCount: 1 }],
        });
      },
    });

    // Act
    const problems = await gemproApi(http).problems();

    // Assert
    expect(problems).toHaveLength(GEMPRO_PAGE + 1);
    expect(problems.at(-1)).toEqual({ slug: "last", title: "Last" });
    expect(http.calls.map((u) => new URL(u).searchParams.get("offset"))).toEqual(["0", "100"]);
  });

  it("gempro client reads the recorded problem catalog", async () => {
    // Act
    const problems = await gemproApi(fixtureHttp()).problems();

    // Assert
    expect(problems).toContainEqual({ slug: "gats-10", title: "Gats and the Milk Trail" });
    expect(problems.length).toBe(59);
  });

  it("gempro client pages my submissions by cursor", async () => {
    // Arrange
    const page1 = { items: [{ ...submission("s1"), contestId: "c-1" }], nextCursor: "abc" };
    const page2 = { items: [submission("s2")] };
    const http = fixtureHttp({
      override: (url) =>
        url.includes("/me/submissions")
          ? JSON.stringify(new URL(url).searchParams.get("cursor") === "abc" ? page2 : page1)
          : null,
    });

    // Act
    const submissions = await gemproApi(http).mySubmissions("fixture-token");

    // Assert
    expect(submissions.map((s) => s.id)).toEqual(["s1", "s2"]);
    expect(submissions[0]?.contestId).toBe("c-1");
    expect(submissions[1]?.contestId).toBeNull();
    expect(http.requests[0]?.options.headers).toEqual({ authorization: "Bearer fixture-token" });
  });

  it("gempro client parses the recorded submissions", async () => {
    // Act
    const submissions = await gemproApi(fixtureHttp()).mySubmissions("fixture-token");

    // Assert
    expect(submissions).toHaveLength(10);
    expect(submissions[0]).toEqual({
      id: "b93a943b-4e29-418a-a679-e39f6b368259",
      problemSlug: "tqs-bfs-09",
      contestId: null,
      languageKey: "cpp20",
      status: "finished",
      verdict: "accepted",
      submittedAt: "2026-11-24T18:59:52.928016549Z",
      maxTimeMs: 164,
      peakMemoryKb: 0,
    });
  });

  it("gempro client given an answer that is not JSON throws", async () => {
    // Arrange
    const http = fixtureHttp({ override: () => "<html>maintenance</html>" });

    // Act and Assert
    await expect(gemproApi(http).contests()).rejects.toThrow(
      "gempro: contests did not answer JSON",
    );
  });

  it("gempro client given an unexpected shape throws", async () => {
    // Arrange
    const http = fixtureHttp({ override: () => '{"items":"nope"}' });

    // Act and Assert
    await expect(gemproApi(http).contests()).rejects.toThrow(/gempro: contests/);
  });
});

describe("gempro login", () => {
  it("gempro credentials come from the environment", () => {
    // Act and Assert
    expect(gemproCredentials({})).toBeNull();
    expect(gemproCredentials({ LUBU_GEMPRO_USER: USER })).toBeNull();
    expect(gemproCredentials({ LUBU_GEMPRO_USER: USER, LUBU_GEMPRO_PASSWORD: PASSWORD })).toEqual({
      user: USER,
      password: PASSWORD,
    });
    expect(
      gemproCredentials({
        LUBU_GEMPRO_TOKEN: "t",
        LUBU_GEMPRO_USER: USER,
        LUBU_GEMPRO_PASSWORD: PASSWORD,
      }),
    ).toEqual({ token: "t" });
  });

  it("gempro login posts the handle and password and returns the token", async () => {
    // Arrange
    const http = fixtureHttp();

    // Act
    const token = await gemproApi(http).login({ user: USER, password: PASSWORD });
    const given = await gemproApi(http).login({ token: "ready" });

    // Assert
    expect(token).toBe("fixture-token");
    expect(given).toBe("ready");
    expect(http.calls.map(fixtureFor)).toEqual(["gempro/login.json"]);
    expect(http.requests[0]?.options).toEqual({
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ handleOrEmail: USER, password: PASSWORD }),
    });
  });

  it("gempro login refused keeps secrets out of the error", async () => {
    // Arrange
    const refused = fixtureHttp({ fail: (url) => url.includes("/auth/login") });
    const odd = fixtureHttp({
      override: (url) => (url.includes("/auth/login") ? `{"error":"bad ${PASSWORD}"}` : null),
    });

    // Act
    const errors = await Promise.all(
      [refused, odd].map((http) =>
        gemproApi(http)
          .login({ user: USER, password: PASSWORD })
          .then(
            () => "no error",
            (e: unknown) => (e as Error).message,
          ),
      ),
    );

    // Assert
    for (const message of errors) {
      expect(message).toMatch(/^gempro: login/);
      expect(message).not.toContain(USER);
      expect(message).not.toContain(PASSWORD);
    }
  });

  it("gempro benchmark source reports explicit unavailability without network calls", async () => {
    // Arrange
    const source = gemproBenchmarkSource();

    // Act
    const result = await source.fetchContestSamples({
      contestId: "gempro:pratica-3",
      site: "gempro",
      contestCode: "pratica-3",
      userRating: null,
    });

    // Assert
    expect(source.site).toBe("gempro");
    expect(result.status).toBe("unavailable");
    if (result.status === "unavailable") {
      expect(result.reason).toMatch(/gempro.*standings/i);
    }
  });
});

function submission(id: string) {
  return {
    id,
    problemSlug: "tqs-bfs-01",
    languageKey: "cpp20",
    status: "finished",
    verdict: "accepted",
    stale: false,
    submittedAt: "2026-11-24T18:59:52Z",
    maxTimeMs: 10,
    peakMemoryKb: 0,
  };
}
