import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { HttpGet, HttpResponse, JudgeHttp } from "../../src/judges/http.ts";

// Recorded answers of the judges (T04), trimmed from real responses taken on
// 2026-11-26. Handles are replaced by "lubu-owner" and "teammate-<n>", team
// names by "team-<n>", and gym authors are dropped (ADR-0003).

export const JUDGE_FIXTURES = join(import.meta.dirname, "judges");

export function fixtureText(path: string): string {
  return readFileSync(join(JUDGE_FIXTURES, path), "utf8");
}

export function fixtureJson(path: string): unknown {
  return JSON.parse(fixtureText(path));
}

/** The fixture file that answers a judge URL, or null for an unknown URL. */
export function fixtureFor(url: string): string | null {
  const u = new URL(url);
  const at = `${u.hostname}${u.pathname}`;
  switch (at) {
    case "codeforces.com/api/problemset.problems":
      return "codeforces/problemset.problems.json";
    case "codeforces.com/api/contest.list":
      return u.searchParams.get("gym") === "true"
        ? "codeforces/contest.list.gym.json"
        : "codeforces/contest.list.json";
    case "codeforces.com/api/user.status":
      return "codeforces/user.status.json";
    case "codeforces.com/api/user.rating":
      return "codeforces/user.rating.json";
    case "kenkoooo.com/atcoder/resources/problems.json":
      return "atcoder/problems.json";
    case "kenkoooo.com/atcoder/resources/problem-models.json":
      return "atcoder/problem-models.json";
    case "kenkoooo.com/atcoder/resources/contests.json":
      return "atcoder/contests.json";
    case "kenkoooo.com/atcoder/resources/contest-problem.json":
      return "atcoder/contest-problem.json";
    case "kenkoooo.com/atcoder/atcoder-api/v3/user/submissions":
      // One page: everything is after second 0, nothing after the last one.
      return u.searchParams.get("from_second") === "0" ? "atcoder/submissions.json" : "[]";
    case "cses.fi/problemset/":
      return "cses/problemset.html";
    default:
      return null;
  }
}

export interface FixtureHttp extends JudgeHttp {
  /** Every URL asked, in order. */
  calls: string[];
}

/**
 * A judge client that serves the fixtures. `fail` makes matching URLs throw
 * (a network failure after the retries); `override` answers a URL with
 * another body.
 */
export function fixtureHttp(
  options: { fail?: (url: string) => boolean; override?: (url: string) => string | null } = {},
): FixtureHttp {
  const calls: string[] = [];
  return {
    calls,
    getText: (url) => {
      calls.push(url);
      if (options.fail?.(url) === true) return Promise.reject(new Error(`fixture failure: ${url}`));
      const custom = options.override?.(url) ?? null;
      if (custom !== null) return Promise.resolve(custom);
      const file = fixtureFor(url);
      if (file === null) return Promise.reject(new Error(`no fixture for ${url}`));
      return Promise.resolve(file === "[]" ? "[]" : fixtureText(file));
    },
  };
}

/** A raw getter over the fixtures (200, or 404 for an unknown URL). */
export function fixtureGet(calls: string[] = []): HttpGet {
  return (url) => {
    calls.push(url);
    const file = fixtureFor(url);
    const response: HttpResponse =
      file === null
        ? { status: 404, body: "" }
        : { status: 200, body: file === "[]" ? "[]" : fixtureText(file) };
    return Promise.resolve(response);
  };
}
