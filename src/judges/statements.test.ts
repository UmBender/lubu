import { load } from "cheerio";
import { describe, expect, it } from "vitest";
import { fixtureFor, fixtureHttp, fixtureJson, fixtureText } from "../../tests/fixtures/judges.ts";
import { extractStatement, fetchStatement, STATEMENT_LIMIT, statementUrl } from "./statements.ts";

const squash = (text: string) => text.replace(/\s+/g, " ").trim();

describe("judge statements", () => {
  it("statement url points to the problem page of each site", () => {
    // Act
    const urls = [
      statementUrl({ site: "cf", code: "2171A", url: null }),
      statementUrl({ site: "cf", code: "106796A", url: null }),
      statementUrl({ site: "cf", code: "2171C1", url: null }),
      statementUrl({
        site: "atcoder",
        code: "abc363_c",
        url: "x://atcoder/contests/abc363/tasks/abc363_c",
      }),
      statementUrl({ site: "cses", code: "1072", url: null }),
      statementUrl({ site: "gempro", code: "gats-10", url: null }),
      statementUrl({ site: "local", code: "cf-x", url: null }),
      statementUrl({ site: "atcoder", code: "abc1_a", url: null }),
    ];

    // Assert
    expect(urls.map((u) => (u === null ? null : (fixtureFor(u) ?? new URL(u).pathname)))).toEqual([
      "statements/codeforces-2171A.html",
      "/gym/106796/problem/A",
      "/problemset/problem/2171/C1",
      "/contests/abc363/tasks/abc363_c",
      "statements/cses-1072.html",
      "statements/gempro-gats-10.json",
      null,
      null,
    ]);
  });

  it("statement text of a codeforces page is the problem statement block", () => {
    // Arrange
    const html = fixtureText("statements/codeforces-2171A.html");

    // Act
    const text = extractStatement("cf", html);

    // Assert
    expect(text).toBe(squash(load(html)(".problem-statement").text()));
    expect(text).toContain("Synthetic sentence");
  });

  it("statement text of an atcoder page is its english part", () => {
    // Arrange
    const html = fixtureText("statements/atcoder-abc363_c.html");

    // Act
    const text = extractStatement("atcoder", html);

    // Assert
    expect(text).toBe(squash(load(html)("#task-statement .lang-en").text()));
  });

  it("statement text of a cses page is its content block", () => {
    // Arrange
    const html = fixtureText("statements/cses-1072.html");

    // Act and Assert
    expect(extractStatement("cses", html)).toBe(squash(load(html)(".content").first().text()));
  });

  it("statement text of a gempro problem joins its statement, input and output", () => {
    // Arrange
    const json = fixtureJson("statements/gempro-gats-10.json") as Record<string, string>;

    // Act
    const text = extractStatement("gempro", JSON.stringify(json));

    // Assert
    expect(text).toBe(
      `${json["statementBody"]}\n\nInput: ${json["inputDescription"]}\n\nOutput: ${json["outputDescription"]}`,
    );
  });

  it("statement text without the expected block is null and a long one is cut", () => {
    // Act and Assert
    expect(extractStatement("cf", "<html><body>nothing</body></html>")).toBeNull();
    expect(extractStatement("gempro", "not json")).toBeNull();
    expect(extractStatement("spoj", "<p>x</p>")).toBeNull();
    const long = `<div class="problem-statement">${"word ".repeat(STATEMENT_LIMIT)}</div>`;
    expect(extractStatement("cf", long)?.length).toBe(STATEMENT_LIMIT);
  });

  it("fetch statement asks the page once and returns its text", async () => {
    // Arrange
    const http = fixtureHttp();

    // Act
    const text = await fetchStatement(http, { site: "cses", code: "1072", url: null });
    const none = await fetchStatement(http, { site: "local", code: "x", url: null });

    // Assert
    expect(text).toContain("Synthetic sentence");
    expect(none).toBeNull();
    expect(http.calls.map(fixtureFor)).toEqual(["statements/cses-1072.html"]);
  });
});
