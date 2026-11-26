// Judges and group sites as the comp commit messages name them
// (docs/architecture/Inventário do comp.md, "Sites como aparecem").

/** Site ids used in problem ids (`<site>:<code>`, ADR-T03-2). */
export const SITE_IDS = [
  "cf",
  "atcoder",
  "cses",
  "codechef",
  "gempro",
  "dmoj",
  "spoj",
  "kattis",
  "qoj",
  "uva",
  "usaco",
  "vjudge",
  "teamscode",
] as const;
export type SiteId = (typeof SITE_IDS)[number];

/** The names (lowercase, typos included) of each site in commit messages. */
export const SITE_NAMES: Record<SiteId, readonly string[]> = {
  cf: ["codeforces", "codefoces"],
  atcoder: ["atcoder", "atoder"],
  cses: ["cses"],
  codechef: ["codechef"],
  gempro: ["gempro judge", "gempro"],
  dmoj: ["dmoj"],
  spoj: ["spoj"],
  kattis: ["kattis"],
  qoj: ["qoj"],
  uva: ["uva"],
  usaco: ["usaco"],
  vjudge: ["vjudge"],
  teamscode: ["teamscode"],
};

export interface SiteMatch {
  site: SiteId;
  /** What follows the site name ("2017 silver" in "usaco 2017 silver"). */
  detail: string;
  year?: number;
  division?: string;
}

/** The site named by the text after the last `from`, or null. */
export function normalizeSite(text: string): SiteMatch | null {
  void text;
  throw new Error("todo");
}

/** The site whose name starts a contest name ("atcoder beginner contest 426"). */
export function inferSite(name: string): SiteId | null {
  void name;
  throw new Error("todo");
}
