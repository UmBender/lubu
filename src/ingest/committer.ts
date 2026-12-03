import type { Env } from "../store/data-dir.ts";
import type { PlanKind, TitleParts } from "./commit-message.ts";
import type { ImportRules } from "./config.ts";
import type { PathLayout } from "./layout.ts";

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

/** The new and modified files of the repository, grouped by unit (reads only). */
export function pendingChanges(_repo: string, _env: Env, _rules: ImportRules): PendingChanges {
  throw new Error("todo");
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
}

/** The id `lubu import comp` gives this solution, or the one of `contest`. */
export function problemFor(_input: ProblemInput): CommitIdentity {
  throw new Error("todo");
}

/** The contest name with its first number plus one, or null without a number. */
export function nextContestName(_name: string): string | null {
  throw new Error("todo");
}

/** The name of the newest contest of `site` in the history, or null. */
export function lastContestName(_repo: string, _env: Env, _site: string): string | null {
  throw new Error("todo");
}

/** Adds exactly `files` and commits them with `message`. */
export function commitUnit(
  _repo: string,
  _env: Env,
  _files: readonly string[],
  _message: string,
): void {
  throw new Error("todo");
}
