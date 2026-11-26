import type { Env } from "../store/data-dir.ts";
import type { CommitRecord, TreeEntry } from "./git-log.ts";

/** What the importer needs from a repository, read at one ref. */
export interface RepoSnapshot {
  /** Full hash of the ref. */
  head: string;
  /** Commits reachable from the ref, oldest first. */
  commits: CommitRecord[];
  /** Regular files at the ref. */
  tree: TreeEntry[];
  /** Contents of these blobs. */
  read(hashes: readonly string[]): Map<string, Buffer>;
}

/** Raised when `path` is not a git repository or `ref` does not exist. */
export class GitError extends Error {
  override name = "GitError";
}

/**
 * Reads `ref` of the repository at `path` with read-only git commands
 * (`rev-parse`, `log`, `ls-tree`, `cat-file`); never the working tree.
 */
export function readRepo(path: string, ref: string, env: Env): RepoSnapshot {
  void path;
  void ref;
  void env;
  throw new Error("todo");
}
