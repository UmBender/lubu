import { execFileSync } from "node:child_process";
import { lstatSync, readFileSync, unlinkSync } from "node:fs";
import { join, posix } from "node:path";
import type { Env } from "../store/data-dir.ts";
import { parseCommitSubject, type CommitClaim } from "./commit-grammar.ts";
import { buildTitle, canonicalSite, type PlanKind, type TitleParts } from "./commit-message.ts";
import { WRITEUP_TEMPLATE } from "./companion.ts";
import { pathExclusion, ProblemId, type ImportRules } from "./config.ts";
import { GitError } from "./git.ts";
import { readmeLink, resolveIdentity, type Lookup } from "./identity.ts";
import { classifyPath, CONTEST_LAYOUTS, pickMains, type PathLayout } from "./layout.ts";
import { hasOutput } from "./output.ts";
import { normalizeSite, type SiteId } from "./sites.ts";

// What `lubu commit` reads from ~/comp and the only two commands that write
// to it: `git add -- <files>` and `git commit -F -` (ADR-T11-1, ADR-T11-2).

export interface PendingMain {
  layout: PathLayout;
  /** The link of the README.md next to the file or in its unit. */
  readmeUrl: string | null;
}

/** One contest, question or list item with new or modified solutions. */
export interface PendingUnit {
  unit: string;
  kind: PlanKind;
  virtual: boolean;
  /** The pending main solutions, by path. */
  mains: PendingMain[];
  /** What a commit of the unit holds: the mains and the pending READMEs. */
  files: string[];
  /** Default notes left out and a missing video, shown before confirming (ADR-T22-1). */
  warnings: string[];
  /** The unit's default notes, left out of `files` (ADR-T22-1). */
  defaults: string[];
}

export interface LeftOut {
  path: string;
  reason: string;
}

export interface PendingChanges {
  /** Paths already in the index; `lubu commit` refuses to commit over them. */
  staged: string[];
  units: PendingUnit[];
  leftOut: LeftOut[];
}

/** Raised when something is already staged. */
export class StagedError extends Error {
  override name = "StagedError";
  constructor(staged: readonly string[]) {
    super(
      `something is already staged (${staged.join(", ")}); commit or unstage it first, ` +
        "lubu commit only commits what it adds itself",
    );
  }
}

const README = "README.md";
const WRITEUP = "writeup.md";
const DELETED_REASON = "deleted: lubu commit does not remove files";
const IRREGULAR_REASON = "not a regular file";
const NOT_SOURCE_REASON = "not a source file";
const NO_LAYOUT_REASON = "outside every folder layout of the comp (ADR-T01-1)";
const NO_OUTPUT_REASON = "no output: writes nothing, so it was never accepted (ADR-T02-3)";
const AUXILIARY_REASON = "auxiliary: another file of the same problem is its solution (ADR-T01-1)";
const LONE_COMPANION_REASON = "no pending solution next to it";

const normalized = (text: string): string =>
  text
    .split("\n")
    .map((line) => line.trimEnd())
    .join("\n")
    .trim();
const DEFAULT_WRITEUP = normalized(WRITEUP_TEMPLATE);

/** "writeup" or "draw" when the note holds only the template, else null (ADR-T22-1). */
function defaultNote(path: string, text: string): "writeup" | "draw" | null {
  if (path.endsWith(".draw")) return text.trim() === "" ? "draw" : null;
  if (posix.basename(path) === WRITEUP)
    return normalized(text) === DEFAULT_WRITEUP ? "writeup" : null;
  return null;
}

/**
 * Deletes the default notes among `paths` that git does not track and that
 * still hold only the template; returns what was deleted (ADR-T24-1).
 */
export function deleteDefaultNotes(
  repo: string,
  env: Env,
  paths: readonly string[],
): { path: string; kind: "writeup" | "draw" }[] {
  const deleted: { path: string; kind: "writeup" | "draw" }[] = [];
  for (const path of paths) {
    const file = join(repo, path);
    if (!isRegularFile(file)) continue;
    if (read(repo, env, ["ls-files", "-z", "--", path]) !== "") continue;
    const kind = defaultNote(path, readFileSync(file, "utf8"));
    if (kind === null) continue;
    unlinkSync(file);
    deleted.push({ path, kind });
  }
  return deleted;
}

/** Whether the front matter of a writeup has a non-empty `video:`. */
export function hasVideo(text: string): boolean {
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/);
  if (lines[0]?.trim() !== "---") return false;
  for (const line of lines.slice(1)) {
    const trimmed = line.trim();
    if (trimmed === "---") return false;
    const match = /^video:(.*)$/.exec(trimmed);
    if (match !== null)
      return (
        (match[1] ?? "")
          .trim()
          .replace(/^["']|["']$/g, "")
          .trim() !== ""
      );
  }
  return false;
}

/** A video warning for a unit (ADR-T22-1). */
export const noVideoWarning = (unit: string): string =>
  `${unit} has no video (video: is empty in ${WRITEUP})`;

function isCompanionFile(path: string): boolean {
  const name = posix.basename(path);
  return name === README || name === WRITEUP || name.endsWith(".draw");
}

/** Runs a git command that only reads; never refreshes the index. */
function read(repo: string, env: Env, args: readonly string[]): string {
  return execFileSync("git", ["-C", repo, ...args], {
    env: { ...env, GIT_OPTIONAL_LOCKS: "0" },
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    maxBuffer: 1 << 28,
  });
}

/** The bytes of `path` as commit `sha` holds them. */
export function committedBytes(repo: string, env: Env, sha: string, path: string): Buffer {
  return execFileSync("git", ["-C", repo, "cat-file", "blob", `${sha}:${path}`], {
    env: { ...env, GIT_OPTIONAL_LOCKS: "0" },
    stdio: ["ignore", "pipe", "pipe"],
    maxBuffer: 1 << 28,
  });
}

const nulList = (text: string): string[] => text.split("\0").filter((entry) => entry !== "");

function stagedPaths(repo: string, env: Env): string[] {
  return nulList(read(repo, env, ["diff", "--cached", "--name-only", "--no-renames", "-z"]));
}

function assertTopFolder(repo: string, env: Env): void {
  let prefix: string;
  try {
    prefix = read(repo, env, ["rev-parse", "--show-prefix"]).trim();
  } catch {
    throw new GitError(`not a git repository: ${repo}`);
  }
  if (prefix !== "") throw new GitError(`not the top folder of a repository: ${repo}`);
}

const isRegularFile = (path: string): boolean =>
  lstatSync(path, { throwIfNoEntry: false })?.isFile() === true;

/** The layout of a solution the importer would accept, or why it is none. */
function checkSource(
  repo: string,
  path: string,
  rules: ImportRules,
): { layout: PathLayout } | { reason: string } {
  const file = join(repo, path);
  if (!isRegularFile(file)) return { reason: IRREGULAR_REASON };
  const ext = posix.extname(path).slice(1).toLowerCase();
  if (!rules.languages.some((l) => l.ext === ext)) return { reason: NOT_SOURCE_REASON };
  const rule = pathExclusion(path, rules);
  if (rule !== null) return { reason: `${rule.kind} ${rule.value}: ${rule.reason}` };
  const layout = classifyPath(path);
  if (layout === null) return { reason: NO_LAYOUT_REASON };
  if (!hasOutput(readFileSync(file, "utf8"), ext)) return { reason: NO_OUTPUT_REASON };
  return { layout };
}

/** The link of the README.md next to the file, else of the one in its unit. */
export function workingReadmeLink(repo: string, layout: PathLayout): string | null {
  for (const folder of [posix.dirname(layout.path), layout.unit]) {
    const file = join(repo, folder, README);
    if (isRegularFile(file)) return readmeLink(readFileSync(file, "utf8"));
  }
  return null;
}

function unitKind(layout: PathLayout): PlanKind {
  if (CONTEST_LAYOUTS.has(layout.layout)) return "contest";
  return layout.layout === "L5" ? "list" : "question";
}

const naturalOrder = new Intl.Collator("en", { numeric: true });
const byPath = (a: { path: string }, b: { path: string }): number =>
  a.path < b.path ? -1 : a.path > b.path ? 1 : 0;

/** The new and modified files of the repository, grouped by unit (reads only). */
export function pendingChanges(repo: string, env: Env, rules: ImportRules): PendingChanges {
  assertTopFolder(repo, env);
  const status = nulList(
    read(repo, env, ["status", "--porcelain=v1", "-z", "--untracked-files=all", "--no-renames"]),
  ).map((entry) => ({ index: entry.charAt(0), tree: entry.charAt(1), path: entry.slice(3) }));
  const staged = status.filter((s) => s.index !== " " && s.index !== "?").map((s) => s.path);

  const leftOut: LeftOut[] = [];
  const companions: string[] = [];
  const pending = new Map<string, PathLayout>();
  for (const { tree, path } of status) {
    if (tree === " ") continue;
    if (tree === "D") leftOut.push({ path, reason: DELETED_REASON });
    else if (isCompanionFile(path) && isRegularFile(join(repo, path))) companions.push(path);
    else {
      const checked = checkSource(repo, path, rules);
      if ("reason" in checked) leftOut.push({ path, reason: checked.reason });
      else pending.set(path, checked.layout);
    }
  }

  // The main file of a problem is chosen among all its files, not only the new
  // ones, so a new auxiliary file never passes for a solution.
  const unitNames = new Set([...pending.values()].map((l) => l.unit));
  const committed = nulList(read(repo, env, ["ls-files", "-z"])).flatMap((path) => {
    if (pending.has(path) || !unitNames.has(classifyPath(path)?.unit ?? "")) return [];
    const checked = checkSource(repo, path, rules);
    return "reason" in checked ? [] : [checked.layout];
  });
  const picked = pickMains(
    [...pending.values(), ...committed],
    rules.languages.map((l) => l.ext),
  );
  for (const { path } of picked.auxiliary) {
    if (pending.has(path)) leftOut.push({ path, reason: AUXILIARY_REASON });
  }

  const units = new Map<string, PendingUnit>();
  for (const layout of picked.mains.filter((l) => pending.has(l.path)).sort(byPath)) {
    const unit = units.get(layout.unit) ?? {
      unit: layout.unit,
      kind: unitKind(layout),
      virtual: layout.unit.startsWith("contest/virtual/"),
      mains: [],
      files: [],
      warnings: [],
      defaults: [],
    };
    unit.mains.push({ layout, readmeUrl: workingReadmeLink(repo, layout) });
    unit.files.push(layout.path);
    units.set(layout.unit, unit);
  }
  for (const path of companions) {
    const folder = posix.dirname(path);
    const owner = [...units.values()].find(
      (u) => u.unit === folder || u.mains.some((m) => posix.dirname(m.layout.path) === folder),
    );
    if (owner === undefined) {
      leftOut.push({ path, reason: LONE_COMPANION_REASON });
      continue;
    }
    const text = readFileSync(join(repo, path), "utf8");
    const note = defaultNote(path, text);
    if (note !== null) {
      leftOut.push({ path, reason: `default ${note}: only the template` });
      owner.warnings.push(`default ${note} left out: ${path}`);
      owner.defaults.push(path);
    } else {
      owner.files.push(path);
      if (posix.basename(path) === WRITEUP && !hasVideo(text)) {
        owner.warnings.push(noVideoWarning(owner.unit));
      }
    }
  }
  for (const unit of units.values()) unit.files.sort();

  return {
    staged,
    units: [...units.values()].sort((a, b) => naturalOrder.compare(a.unit, b.unit)),
    leftOut: leftOut.sort(byPath),
  };
}

/** Sites whose problem ids follow from the contest id and the letter. */
const EXACT_SITES: readonly SiteId[] = ["cf", "atcoder", "codechef"];

/**
 * The contest id of `--contest`: `<site>:<code>`, or the bare code on the CF,
 * AtCoder and CodeChef.
 */
export function contestId(site: string, text: string): string {
  const match = normalizeSite(site);
  const exact = match !== null && EXACT_SITES.includes(match.site) ? match.site : null;
  const id = text.includes(":") || exact === null ? text : `${exact}:${text}`;
  if (!ProblemId.safeParse(id).success) {
    throw new Error(`--contest ${text}: give the contest id as <site>:<code> for ${site}`);
  }
  if (exact !== null && !id.startsWith(`${exact}:`)) {
    throw new Error(`--contest ${text}: a contest of ${site} is ${exact}:<code>`);
  }
  return id;
}

export interface ProblemInput extends TitleParts {
  /** `<site>:<code>` given by the user, or null. */
  contest: string | null;
  path: string;
  readmeUrl: string | null;
}

export interface CommitIdentity {
  id: string;
  /** The contest, when the id says which it is. */
  contest: string | null;
  /** What a provisional id waits for, null otherwise. */
  lookup: Lookup | null;
}

/** The id `lubu import comp` gives this solution, or the one of `contest`. */
export function problemFor(input: ProblemInput): CommitIdentity {
  const { contest, path, readmeUrl } = input;
  const layout = classifyPath(path);
  if (layout === null) throw new Error(`${path}: ${NO_LAYOUT_REASON}`);
  const exact =
    contest !== null &&
    layout.letter !== null &&
    EXACT_SITES.some((site) => contest.startsWith(`${site}:`));
  const identity = resolveIdentity({
    layout,
    claim: parseCommitSubject(buildTitle(input)),
    mixed: false,
    readmeUrl,
    override: exact
      ? { path, ignore: false, problem: null, contest, name: null, url: null, reason: "--contest" }
      : null,
  });
  return {
    id: identity.problemId,
    contest: identity.contest?.id ?? null,
    lookup: identity.lookup,
  };
}

/** The contest name with its first number plus one, or null without a number. */
export function nextContestName(name: string): string | null {
  const number = /\d+/.exec(name);
  if (number === null) return null;
  const digits = number[0];
  const next = String(Number(digits) + 1).padStart(digits.length, "0");
  return name.slice(0, number.index) + next + name.slice(number.index + digits.length);
}

const claimedSite = (claim: CommitClaim): string =>
  canonicalSite(claim.siteText ?? claim.site?.site ?? "");

/** The name of the newest contest of `site` in the history, or null. */
export function lastContestName(repo: string, env: Env, site: string): string | null {
  let log: string;
  try {
    log = read(repo, env, ["log", "-z", "--format=%s"]);
  } catch {
    return null; // a repository without commits
  }
  const wanted = canonicalSite(site);
  for (const subject of nulList(log)) {
    const claim = parseCommitSubject(subject);
    if (claim === null || claim.name === "") continue;
    if (claim.kind !== "contest" && claim.kind !== "virtual contest") continue;
    if (claimedSite(claim) === wanted) return claim.name;
  }
  return null;
}

/** Adds exactly `files`, commits them with `message` and returns the new commit. */
export function commitUnit(
  repo: string,
  env: Env,
  files: readonly string[],
  message: string,
): string {
  const staged = stagedPaths(repo, env);
  if (staged.length > 0) throw new StagedError(staged);
  // Literal pathspecs: a file named `*.cpp` adds that file only.
  execFileSync("git", ["-C", repo, "add", "--", ...files], {
    env: { ...env, GIT_LITERAL_PATHSPECS: "1" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  try {
    execFileSync("git", ["-C", repo, "commit", "-F", "-"], {
      env: { ...env },
      input: message,
      stdio: ["pipe", "pipe", "pipe"],
    });
  } catch (error) {
    throw new Error(`git commit failed and the files stay staged: ${String(error)}`, {
      cause: error,
    });
  }
  return read(repo, env, ["rev-parse", "HEAD"]).trim();
}
