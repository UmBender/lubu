// Parsers of the read-only git commands the comp import runs (ADR-T02-1).
// All of them read `-z` output, so paths come raw, without quoting.

export type ChangeStatus = "A" | "M" | "D" | "T" | "R" | "C";

export interface FileChange {
  status: ChangeStatus;
  path: string;
  /** The old path of a rename or copy. */
  from?: string;
}

export interface CommitRecord {
  hash: string;
  /** Author date as git prints it (`%aI`, ISO 8601 with offset). */
  authorDate: string;
  subject: string;
  changes: FileChange[];
}

/** Format of `git log` that `parseLog` reads. */
export const LOG_FORMAT = "%x1e%H%x1f%aI%x1f%s";

/** `git log --reverse -z --name-status -M --format=LOG_FORMAT`. */
export function parseLog(raw: string): CommitRecord[] {
  void raw;
  throw new Error("todo");
}

export interface TreeEntry {
  hash: string;
  path: string;
}

/** `git ls-tree -r -z <ref>`: regular files only (no links, no submodules). */
export function parseTree(raw: string): TreeEntry[] {
  void raw;
  throw new Error("todo");
}

/** `git cat-file --batch` answers: blob hash → content. */
export function parseBlobBatch(raw: Buffer): Map<string, Buffer> {
  void raw;
  throw new Error("todo");
}

/** Each path alive after `commits` (oldest first) → the commit that first added it. */
export function originCommits(commits: readonly CommitRecord[]): Map<string, CommitRecord> {
  void commits;
  throw new Error("todo");
}
