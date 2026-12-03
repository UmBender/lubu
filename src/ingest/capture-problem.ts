import { basename, dirname } from "node:path";
import { parseCommitSubject } from "./commit-grammar.ts";
import { buildTitle, canonicalSite } from "./commit-message.ts";
import { ProblemId } from "./config.ts";
import {
  fromReadme,
  problemInContest,
  resolveIdentity,
  slugify,
  type Identity,
} from "./identity.ts";
import { classifyPath, type PathLayout } from "./layout.ts";
import { inferSite, normalizeSite, SITE_NAMES, type SiteId } from "./sites.ts";

// Which problem a submitted file is (ADR-T06-1), with the id rules of the
// importer and of `lubu commit`.

/** The contest `lubu contest start` opened. */
export interface OpenContest {
  participationId: number;
  contestId: string;
  name: string;
  mode: string;
  startedAt: string;
}

export interface ProblemContext {
  /** The solution, relative to the comp repository, or null outside it. */
  compPath: string | null;
  /** The file, absolute. */
  file: string;
  /** The link of the README.md next to the file or in its unit. */
  readmeUrl: string | null;
  contest: OpenContest | null;
  /** Letter (uppercase) → id, for the open contest's problems in the database. */
  known: ReadonlyMap<string, string>;
  /** The problem of the last attempt of this comp file. */
  previous: string | null;
}

export interface Inferred {
  identity: Identity;
  reason: "contest" | "readme" | "previous";
}

const LETTER = /^[a-z]\d?$/i;

/** The problem letter the path of a solution gives, uppercase, or null. */
export function fileLetter(file: string, compPath: string | null): string | null {
  const layout = compPath === null ? null : classifyPath(compPath);
  if (layout !== null) return layout.letter;
  const stem = basename(file).replace(/\.[^.]*$/, "");
  const name = stem === "main" ? basename(dirname(file)) : stem;
  return LETTER.test(name) ? name.toUpperCase() : null;
}

/** The identity of a problem named by its id. */
function byId(problemId: string, idx: string | null, reason: string): Identity {
  const colon = problemId.indexOf(":");
  return {
    problemId,
    site: problemId.slice(0, colon),
    code: problemId.slice(colon + 1),
    contest: null,
    idx,
    name: null,
    url: null,
    grade: "A",
    confidence: "exact",
    lookup: null,
    reason,
  };
}

/** Sites whose problem ids follow from the contest id and the letter. */
const EXACT_SITES: readonly string[] = ["cf", "atcoder", "codechef"];

/** The problem of a letter whose id is certain: known, or derived from the contest id. */
function certainInContest(
  contest: OpenContest,
  letter: string,
  known: ReadonlyMap<string, string>,
): Identity | null {
  const found = known.get(letter);
  if (found !== undefined) return byId(found, letter, "problem of the open contest");
  const colon = contest.contestId.indexOf(":");
  const site = contest.contestId.slice(0, colon);
  const code = contest.contestId.slice(colon + 1);
  if (!EXACT_SITES.includes(site)) return null;
  return {
    ...byId(problemInContest(site, code, letter), letter, "letter of the open contest"),
    contest: { id: contest.contestId, site, code, name: contest.name },
  };
}

/** The contest name without a leading name of its site. */
function withoutSite(name: string, site: SiteId): string {
  const lower = name.toLowerCase().trim();
  const prefix = [...SITE_NAMES[site]]
    .sort((a, b) => b.length - a.length)
    .find((siteName) => lower.startsWith(`${siteName} `));
  return prefix === undefined ? lower : lower.slice(prefix.length).trim();
}

/** The id `lubu commit` gives letter `letter` of a contest known by its name. */
function claimedInContest(contest: OpenContest, letter: string): Identity {
  const idSite = contest.contestId.slice(0, contest.contestId.indexOf(":"));
  const site = idSite === "local" ? inferSite(contest.name) : (normalizeSite(idSite)?.site ?? null);
  if (site !== null) {
    const title = buildTitle({
      kind: "contest",
      virtual: contest.mode === "virtual",
      site: canonicalSite(site),
      name: withoutSite(contest.name, site),
      list: null,
    });
    const layout: PathLayout = {
      path: `contest/open/${letter.toLowerCase()}`,
      layout: "L1",
      unit: "contest/open",
      letter,
      shape: 0,
      ext: "",
    };
    return resolveIdentity({
      layout,
      claim: parseCommitSubject(title),
      mixed: false,
      readmeUrl: null,
      override: null,
    });
  }
  const id = `local:${slugify(contest.name) || "contest"}-${letter.toLowerCase()}`;
  return {
    ...byId(id, letter, "letter of the open contest"),
    grade: "C",
    confidence: "heuristic",
    lookup: {
      site: null,
      method: "manual",
      contestName: contest.name,
      division: null,
      idx: letter,
      name: null,
    },
  };
}

const NUMBERED_CF = /^(\d+)([a-z]\d?)$/i;

/** The problem of `--problem` or of an answer: an id, a URL or a letter. */
export function problemFromText(text: string, context: ProblemContext): Identity {
  const clean = text.trim();
  if (/^https?:\/\//i.test(clean)) {
    const linked = fromReadme(clean, fileLetter(context.file, context.compPath));
    if (linked !== null) return linked;
  } else if (ProblemId.safeParse(clean).success) {
    const id = clean.startsWith("cf:")
      ? clean.replace(/[a-z](?=\d?$)/, (letter) => letter.toUpperCase())
      : clean;
    return byId(id, null, "given id");
  } else {
    const numbered = NUMBERED_CF.exec(clean);
    if (numbered !== null) {
      const [, contest = "", letter = ""] = numbered;
      return byId(`cf:${contest}${letter.toUpperCase()}`, letter.toUpperCase(), "given id");
    }
    if (context.contest !== null && LETTER.test(clean)) {
      const letter = clean.toUpperCase();
      return (
        certainInContest(context.contest, letter, context.known) ??
        claimedInContest(context.contest, letter)
      );
    }
  }
  throw new Error(
    `unknown problem "${text}": give it as <site>:<code>, a problem URL or a letter of the open contest`,
  );
}

/** The problem without being told, or null when it is ambiguous. */
export function inferProblem(context: ProblemContext): Inferred | null {
  const { contest, compPath, readmeUrl, previous } = context;
  const letter = fileLetter(context.file, compPath);
  const linked = readmeUrl === null ? null : fromReadme(readmeUrl, letter);
  if (contest !== null && letter !== null) {
    const certain = certainInContest(contest, letter, context.known);
    if (certain !== null) return { identity: certain, reason: "contest" };
    if (linked !== null) return { identity: linked, reason: "readme" };
    return { identity: claimedInContest(contest, letter), reason: "contest" };
  }
  if (linked !== null) return { identity: linked, reason: "readme" };
  if (previous === null || compPath === null || classifyPath(compPath) === null) return null;
  return { identity: byId(previous, letter, "previous attempt of the file"), reason: "previous" };
}
