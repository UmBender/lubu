import type { LookupMethod } from "../store/schema.ts";
import type { CommitClaim } from "./commit-grammar.ts";
import type { Override } from "./config.ts";
import { CONTEST_LAYOUTS, type PathLayout, type SiteContestRef } from "./layout.ts";
import { SITE_NAMES, type SiteId } from "./sites.ts";

export type { LookupMethod } from "../store/schema.ts";

// Which problem a comp solution is, and how sure we are (grades A–D of
// docs/architecture/Inventário do comp.md, ADR-T02-2).

export type Grade = "A" | "B" | "C" | "D";
export type Confidence = "exact" | "heuristic" | "unknown";

/** What a provisional problem waits for (a `problem_lookup` row). */
export interface Lookup {
  site: string | null;
  method: LookupMethod;
  contestName: string | null;
  division: string | null;
  idx: string | null;
  name: string | null;
}

export interface ContestRef {
  id: string;
  site: string;
  code: string;
  name: string;
}

export interface Identity {
  problemId: string;
  site: string;
  code: string;
  /** The contest, when its id is exact. */
  contest: ContestRef | null;
  idx: string | null;
  name: string | null;
  url: string | null;
  grade: Grade;
  confidence: Confidence;
  /** Set for provisional `local:` problems, null otherwise. */
  lookup: Lookup | null;
  /** Why this identity, for the report. */
  reason: string;
}

export interface IdentityInput {
  layout: PathLayout;
  /** The claim of the commit that first added the file. */
  claim: CommitClaim | null;
  /** Whether that commit added main files in more than one unit. */
  mixed: boolean;
  /** The link of the README.md next to the file or in its unit. */
  readmeUrl: string | null;
  /** An override with an identity (never an `ignore` one). */
  override: Override | null;
}

/** The first URL of the `refs:` line of a README, if any. */
export function readmeLink(text: string): string | null {
  for (const line of text.split("\n")) {
    if (!line.trimStart().startsWith("refs:")) continue;
    const url = /https?:\/\/[^\s"']+/.exec(line);
    if (url !== null) return url[0];
  }
  return null;
}

/** Lowercase ASCII kebab-case. */
export function slugify(text: string): string {
  return text
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

const CONFIDENCE: Record<Grade, Confidence> = {
  A: "exact",
  B: "heuristic",
  C: "heuristic",
  D: "unknown",
};

/** `<site>:<code>` split at the first colon. */
function splitId(id: string): { site: string; code: string } {
  const colon = id.indexOf(":");
  return { site: id.slice(0, colon), code: id.slice(colon + 1) };
}

interface Parts {
  problemId: string;
  contest?: ContestRef | null;
  idx?: string | null;
  name?: string | null;
  url?: string | null;
  grade: Grade;
  lookup?: Lookup | null;
  reason: string;
}

function build(parts: Parts): Identity {
  return {
    problemId: parts.problemId,
    ...splitId(parts.problemId),
    contest: parts.contest ?? null,
    idx: parts.idx ?? null,
    name: parts.name ?? null,
    url: parts.url ?? null,
    grade: parts.grade,
    confidence: CONFIDENCE[parts.grade],
    lookup: parts.lookup ?? null,
    reason: parts.reason,
  };
}

/** The problem id of letter `letter` in contest `<site>:<code>`. */
export function problemInContest(site: string, code: string, letter: string): string {
  switch (site) {
    case "cf":
    case "codechef":
      return `${site}:${code}${letter.toUpperCase()}`;
    case "atcoder":
      return `${site}:${code}_${letter.toLowerCase()}`;
    default:
      return `${site}:${code}-${letter.toLowerCase()}`;
  }
}

function contestRef(id: string, name?: string): ContestRef {
  const { site, code } = splitId(id);
  return { id, site, code, name: name ?? code };
}

function fromOverride(override: Override, letter: string | null): Identity {
  const reason = `override: ${override.reason}`;
  const common = { grade: "A" as const, name: override.name, url: override.url, reason };
  if (override.problem !== null) {
    return build({ ...common, problemId: override.problem, idx: letter });
  }
  const contestId = override.contest ?? "";
  if (letter === null) {
    throw new Error(`override of ${override.path}: a contest override needs a problem letter`);
  }
  const contest = contestRef(contestId);
  return build({
    ...common,
    problemId: problemInContest(contest.site, contest.code, letter),
    contest,
    idx: letter,
  });
}

/** The exact identity a problem or contest link gives, or null. */
export function fromReadme(url: string, letter: string | null): Identity | null {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  const host = parsed.hostname.replace(/^www\./, "");
  const path = parsed.pathname.split("/").filter((s) => s !== "");
  const reason = "readme link";
  // A link to one problem is its url; a contest link plus the letter is not.
  const exact = (
    problemId: string,
    idx: string | null,
    contestId: string | null,
    problemUrl: string | null,
  ): Identity =>
    build({
      problemId,
      idx,
      contest: contestId === null ? null : contestRef(contestId),
      grade: "A",
      reason,
      url: problemUrl,
    });
  const [first, second, third, fourth] = path;
  if (host === "codeforces.com") {
    if (first === "contest" && second && third === "problem" && fourth) {
      return exact(`cf:${second}${fourth}`, fourth, `cf:${second}`, url);
    }
    if (first === "problemset" && second === "problem" && third && fourth) {
      return exact(`cf:${third}${fourth}`, fourth, `cf:${third}`, url);
    }
    if (first === "contest" && second && path.length === 2 && letter !== null) {
      return exact(problemInContest("cf", second, letter), letter, `cf:${second}`, null);
    }
  } else if (host === "atcoder.jp" && first === "contests" && second) {
    if (third === "tasks" && fourth) {
      const idx = (fourth.split("_").at(-1) ?? "").toUpperCase();
      return exact(`atcoder:${fourth}`, idx, `atcoder:${second}`, url);
    }
    if (path.length === 2 && letter !== null) {
      return exact(problemInContest("atcoder", second, letter), letter, `atcoder:${second}`, null);
    }
  } else if (host === "cses.fi" && first === "problemset" && second === "task" && third) {
    return exact(`cses:${third}`, null, null, url);
  } else if (host === "dmoj.ca" && first === "problem" && second) {
    return exact(`dmoj:${second}`, null, null, url);
  }
  return null;
}

/** Lowercase letters and digits only, to compare a claim name with a folder. */
const squash = (text: string): string => text.toLowerCase().replace(/[^a-z0-9]/g, "");

const ATCODER_CONTEST = /^(?:atcoder )?(beginner|regular|grand) contest (\d+)\b/;
const ATCODER_WEEKDAY = /^(?:atcoder )?weekday contest (\d+)(?: beta)?\b/;
const ATCODER_PREFIX: Record<string, string> = { beginner: "abc", regular: "arc", grand: "agc" };
const CF_ROUND = [
  /\bround\s*#?\d+/,
  /^(?:good bye|hello) \d{4}/,
  /^(?:contest )?\d+(?: div|$)/,
  /kotlin heroes/,
];
const CF_DIVISION = /div\.?\s*(\d)(?:\s*\+\s*(?:div\.?\s*)?(\d))?/i;
const CODECHEF_STARTERS = /\bstarters \d+/;

/** The contest name without a leading name of its site ("codeforces round 1" → "round 1"). */
function withoutSiteName(name: string, site: SiteId): string {
  const lower = name.toLowerCase().trim();
  for (const siteName of SITE_NAMES[site]) {
    if (lower.startsWith(`${siteName} `)) return lower.slice(siteName.length + 1);
  }
  return lower;
}

function unknownIdentity(layout: PathLayout, reason: string, name: string | null): Identity {
  const suffix = layout.letter === null ? "" : `-${layout.letter.toLowerCase()}`;
  return build({
    problemId: `local:comp-${slugify(layout.unit)}${suffix}`,
    idx: layout.letter,
    name,
    grade: "D",
    reason,
    lookup: {
      site: null,
      method: "manual",
      contestName: null,
      division: null,
      idx: layout.letter,
      name,
    },
  });
}

function contestIdentity(
  layout: PathLayout,
  claim: CommitClaim,
  site: SiteId,
  applies: boolean,
): Identity {
  const lastFolder = layout.unit.split("/").at(-1) ?? layout.unit;
  const ownName =
    applies && claim.name !== "" && claim.kind !== "question" && claim.kind !== "questions";
  const contestName = ownName ? claim.name : (claim.via ?? lastFolder);
  const lower = contestName.toLowerCase().trim();
  const letter = layout.letter;
  const reasonTail = applies ? "" : " (the commit mixes folders, its name is not this one)";

  if (site === "atcoder" && applies && letter !== null) {
    const abc = ATCODER_CONTEST.exec(lower);
    const awc = ATCODER_WEEKDAY.exec(lower);
    let code: string | null = null;
    if (abc !== null)
      code = `${ATCODER_PREFIX[abc[1] ?? ""] ?? ""}${(abc[2] ?? "").padStart(3, "0")}`;
    else if (awc !== null) code = `awc${(awc[1] ?? "").padStart(4, "0")}`;
    if (code !== null) {
      return build({
        problemId: problemInContest("atcoder", code, letter),
        contest: { id: `atcoder:${code}`, site: "atcoder", code, name: contestName },
        idx: letter.toUpperCase(),
        grade: "A",
        reason: "atcoder contest name",
      });
    }
  }

  let grade: Grade = "C";
  let method: LookupMethod;
  let division: string | null = null;
  if (site === "cf" && applies && CF_ROUND.some((r) => r.test(lower))) {
    grade = "B";
    method = "cf-round";
    const div = CF_DIVISION.exec(lower);
    if (div !== null)
      division = div[2] === undefined ? (div[1] ?? null) : `${div[1] ?? ""}+${div[2]}`;
  } else if (site === "codechef" && applies && CODECHEF_STARTERS.test(lower)) {
    grade = "B";
    method = "codechef-contest";
  } else if (site === "gempro") {
    method = "gempro";
  } else if (site === "cf" || site === "atcoder") {
    method = "contest-name";
  } else {
    method = "manual";
  }
  const suffix = letter === null ? "" : `-${letter.toLowerCase()}`;
  return build({
    problemId: `local:${site}-${slugify(withoutSiteName(contestName, site))}${suffix}`,
    idx: letter,
    grade,
    reason: `${method} lookup of contest "${contestName}"${reasonTail}`,
    lookup: { site, method, contestName, division, idx: letter, name: null },
  });
}

function questionIdentity(
  layout: PathLayout,
  claim: CommitClaim,
  site: SiteId,
  applies: boolean,
  mixed: boolean,
): Identity {
  const folders = layout.unit.split("/");
  if (layout.layout === "L5") {
    const contestName = claim.via ?? folders[1] ?? "";
    const item = folders[2] ?? "";
    return build({
      problemId: `local:gempro-${slugify(contestName)}-${slugify(item)}`,
      idx: item,
      grade: "C",
      reason: `gempro lookup of item ${item} of "${contestName}"`,
      lookup: {
        site: "gempro",
        method: "gempro",
        contestName,
        division: null,
        idx: item,
        name: null,
      },
    });
  }
  const fromClaim = applies && claim.name !== "";
  const name = fromClaim ? claim.name : (folders.at(-1) ?? "").replace(/_/g, " ");
  let grade: Grade = "C";
  let method: LookupMethod;
  if (site === "cses") {
    method = "cses-name";
    if (fromClaim && !mixed) grade = "B";
  } else if (site === "cf" || site === "atcoder") {
    method = "problem-name";
  } else if (site === "gempro") {
    method = "gempro";
  } else {
    method = "manual";
  }
  const reasonTail = applies ? "" : " (the commit mixes folders, the name comes from the folder)";
  return build({
    problemId: `local:${site}-${slugify(name)}`,
    name,
    grade,
    reason: `${method} lookup of "${name}"${reasonTail}`,
    lookup: { site, method, contestName: null, division: null, idx: null, name },
  });
}

function fromSiteContest(ref: SiteContestRef): Identity {
  const idx = ref.problem.toUpperCase();
  let contestCode = ref.contest;
  let problemId: string;
  switch (ref.site) {
    case "cf":
      problemId = `cf:${contestCode}${idx}`;
      break;
    case "atcoder":
      contestCode = ref.contest.toLowerCase();
      problemId = `atcoder:${contestCode}_${ref.problem.toLowerCase()}`;
      break;
    case "codechef":
      contestCode = ref.contest.toUpperCase();
      problemId = `codechef:${idx}`;
      break;
    default:
      problemId = problemInContest(ref.site, contestCode, ref.problem);
      break;
  }
  return build({
    problemId,
    contest: contestRef(`${ref.site}:${contestCode}`),
    idx,
    grade: "A",
    reason: "L8 site contest path",
  });
}

/** The identity of one main solution. Throws on an override it cannot apply. */
export function resolveIdentity(input: IdentityInput): Identity {
  const { layout, claim, mixed, readmeUrl, override } = input;
  if (override !== null) return fromOverride(override, layout.letter);
  if (readmeUrl !== null) {
    const fromLink = fromReadme(readmeUrl, layout.letter);
    if (fromLink !== null) return fromLink;
  }
  if (layout.siteContest !== undefined) return fromSiteContest(layout.siteContest);
  if (claim === null) return unknownIdentity(layout, "commit outside the grammar", null);

  const contestLike = CONTEST_LAYOUTS.has(layout.layout);
  const fits =
    claim.kind === null ||
    claim.kind === "questions" ||
    (claim.kind === "question" ? !contestLike : contestLike);
  if (!fits) return unknownIdentity(layout, "commit kind does not match the folder", null);

  const lastFolder = layout.unit.split("/").at(-1) ?? "";
  const applies = !mixed || squash(lastFolder) === squash(claim.name);
  if (claim.site === null) {
    return unknownIdentity(layout, "site not recognized", applies ? claim.name : null);
  }
  return contestLike
    ? contestIdentity(layout, claim, claim.site.site, applies)
    : questionIdentity(layout, claim, claim.site.site, applies, mixed);
}
