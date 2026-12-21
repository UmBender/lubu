import { readFileSync } from "node:fs";
import { join } from "node:path";
import type {
  HttpGet,
  HttpResponse,
  JudgeHttp,
  RequestOptions,
} from "../../src/judges/http.ts";

// Recorded answers of the judges (T04, T05), trimmed from real responses
// taken on 2026-11-26. Handles are replaced by "lubu-owner" and
// "teammate-<n>", team names by "team-<n>", and gym authors are dropped
// (ADR-0003). The gempro login answer is made up (the real one has the
// owner's e-mail); its token is "fixture-token".

/** An empty answer, served inline instead of from a file. */
const EMPTY_LIST = "[]";
const EMPTY_ITEMS = '{"items":[]}';
const CF_NO_RATING_CHANGES =
  '{"status":"FAILED","comment":"contestId: Rating changes are unavailable for this contest"}';
const CF_NO_STANDINGS = '{"status":"FAILED","comment":"contestId: Contest not found"}';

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
    case "codeforces.com/api/contest.ratingChanges":
      return u.searchParams.get("contestId") === "2183"
        ? "codeforces/contest.ratingChanges-2183.json"
        : CF_NO_RATING_CHANGES;
    case "codeforces.com/api/contest.standings":
      return u.searchParams.get("contestId") === "2183"
        ? "codeforces/contest.standings-2183.json"
        : CF_NO_STANDINGS;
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
      return u.searchParams.get("from_second") === "0" ? "atcoder/submissions.json" : EMPTY_LIST;
    case "cses.fi/problemset/":
      return "cses/problemset.html";
    case "api.judge.gempro.group/api/v1/contests":
      return "gempro/contests.json";
    case "api.judge.gempro.group/api/v1/collections":
      return "gempro/collections.json";
    case "api.judge.gempro.group/api/v1/problems":
      // One page: the fixture has fewer problems than a page.
      return (u.searchParams.get("offset") ?? "0") === "0" ? "gempro/problems.json" : EMPTY_ITEMS;
    case "api.judge.gempro.group/api/v1/me/submissions":
      return u.searchParams.has("cursor") ? EMPTY_ITEMS : "gempro/me-submissions.json";
    case "api.judge.gempro.group/api/v1/auth/login":
      return "gempro/login.json";
    // Statement pages (T08): real structure, made-up text (ADR-0003).
    case "codeforces.com/contest/2171/problem/A":
      return "statements/codeforces-2171A.html";
    case "atcoder.jp/contests/abc363/tasks/abc363_c":
      return "statements/atcoder-abc363_c.html";
    case "cses.fi/problemset/task/1072":
      return "statements/cses-1072.html";
    case "api.judge.gempro.group/api/v1/problems/gats-10":
      return "statements/gempro-gats-10.json";
    default: {
      const contest = /^api\.judge\.gempro\.group\/api\/v1\/contests\/([\w-]+)$/.exec(at);
      return contest === null ? null : `gempro/contest-${contest[1]}.json`;
    }
  }
}

/** The body for a fixture name: an inline empty answer or the file. */
function body(file: string): string {
  return file === EMPTY_LIST ||
    file === EMPTY_ITEMS ||
    file === CF_NO_RATING_CHANGES ||
    file === CF_NO_STANDINGS
    ? file
    : fixtureText(file);
}

export interface RecordedRequest {
  url: string;
  options: RequestOptions;
}

export interface FixtureHttp extends JudgeHttp {
  /** Every URL asked, in order. */
  calls: string[];
  /** Every request with its method, headers and body. */
  requests: RecordedRequest[];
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
  const requests: RecordedRequest[] = [];
  return {
    calls,
    requests,
    getText: (url, request = {}) => {
      calls.push(url);
      requests.push({ url, options: request });
      if (options.fail?.(url) === true) return Promise.reject(new Error(`fixture failure: ${url}`));
      const custom = options.override?.(url) ?? null;
      if (custom !== null) return Promise.resolve(custom);
      const file = fixtureFor(url);
      if (file === null) return Promise.reject(new Error(`no fixture for ${url}`));
      return Promise.resolve(body(file));
    },
  };
}

/** A raw getter over the fixtures (200, or 404 for an unknown URL). */
export function fixtureGet(calls: string[] = [], requests: RecordedRequest[] = []): HttpGet {
  return (url, options) => {
    calls.push(url);
    const { timeoutMs, ...request } = options;
    void timeoutMs;
    requests.push({ url, options: request });
    const file = fixtureFor(url);
    const response: HttpResponse =
      file === null ? { status: 404, body: "" } : { status: 200, body: body(file) };
    return Promise.resolve(response);
  };
}
