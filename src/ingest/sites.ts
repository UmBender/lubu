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
  const clean = text
    .toLowerCase()
    .trim()
    .replace(/^["']+|["']+$/g, "")
    .replace(/[.,;:!]+$/, "")
    .trim();
  const found = matchSitePrefix(clean);
  if (found === null) return null;
  const match: SiteMatch = { site: found.site, detail: found.rest };
  if (found.site === "usaco") {
    const year = /\b(?:19|20)\d\d\b/.exec(found.rest);
    if (year) match.year = Number(year[0]);
    const division = /\b(bronze|silver|gold|platinum)\b/.exec(found.rest);
    if (division?.[1] !== undefined) match.division = division[1];
  }
  return match;
}

/** The site whose name starts a contest name ("atcoder beginner contest 426"). */
export function inferSite(name: string): SiteId | null {
  return matchSitePrefix(name.toLowerCase().trim())?.site ?? null;
}

/** Every (site, name) pair, the longest names first. */
const NAMES_BY_LENGTH: readonly (readonly [SiteId, string])[] = SITE_IDS.flatMap((site) =>
  SITE_NAMES[site].map((name) => [site, name] as const),
).sort((a, b) => b[1].length - a[1].length);

/** The site whose name is `text` or starts it as a whole word, and the rest. */
function matchSitePrefix(text: string): { site: SiteId; rest: string } | null {
  for (const [site, name] of NAMES_BY_LENGTH) {
    if (text === name) return { site, rest: "" };
    if (text.startsWith(`${name} `)) return { site, rest: text.slice(name.length).trim() };
  }
  return null;
}
