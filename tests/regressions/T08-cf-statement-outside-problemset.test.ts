// The statement of a Codeforces problem was read from /problemset/problem/,
// which redirects to an empty page for contests outside the problem set
// (Kotlin Heroes: Practice 13, problem 2142A), so the problem was skipped;
// it should be read from /contest/<contest>/problem/<letter>.
import { describe, expect, it } from "vitest";
import { statementUrl } from "../../src/judges/statements.ts";

describe("regression T08 cf-statement-outside-problemset", () => {
  it("statement url of a codeforces problem is its contest page", () => {
    // Act
    const url = statementUrl({ site: "cf", code: "2142A", url: null });

    // Assert
    expect(url === null ? null : new URL(url).pathname).toBe("/contest/2142/problem/A");
  });
});
