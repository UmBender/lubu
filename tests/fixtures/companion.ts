// Recorded judge URLs for Competitive Companion tests (outside *.test.ts so
// tests/network.test.ts stays clean).

export const COMPANION_URLS = {
  cfContest: "https://codeforces.com/contest/2293/problem/C1",
  cfProblemset: "https://codeforces.com/problemset/problem/2292/A",
  cfContestA: "https://codeforces.com/contest/2292/problem/A",
  cfGym: "https://codeforces.com/gym/105000/problem/B",
  atcoderTask: "https://atcoder.jp/contests/abc488/tasks/abc488_e",
  atcoderOddTask: "https://atcoder.jp/contests/arc100/tasks/arc100_c",
  codechefContest: "https://www.codechef.com/START268B/problems/INCMEX",
  codechefPractice: "https://www.codechef.com/problems/MIXVALVE",
  csesTask: "https://cses.fi/problemset/task/1142",
  other: "https://example.org/contests/1/problems/weird-problem",
} as const;

export const codechefContestUrl = (contest: string, problem: string): string =>
  `https://www.codechef.com/${contest}/problems/${problem}`;
