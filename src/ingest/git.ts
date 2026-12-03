import { execFileSync } from "node:child_process";
import type { Env } from "../store/data-dir.ts";
import {
  LOG_FORMAT,
  MESSAGE_FORMAT,
  parseBlobBatch,
  parseLog,
  parseMessages,
  parseTree,
  type CommitRecord,
  type TreeEntry,
} from "./git-log.ts";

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
  /** Full messages of the commits that mention a `Lubu-Commit` trailer. */
  messages: Map<string, string>;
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
  const options = { env: { ...env, GIT_OPTIONAL_LOCKS: "0" }, maxBuffer: 1 << 30 };
  const git = (args: readonly string[]): string =>
    execFileSync("git", ["-C", path, ...args], {
      ...options,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
  try {
    git(["rev-parse", "--git-dir"]);
  } catch {
    throw new GitError(`not a git repository: ${path}`);
  }
  let head: string;
  try {
    head = git(["rev-parse", "--verify", "--quiet", `${ref}^{commit}`]).trim();
  } catch {
    throw new GitError(`unknown git ref in ${path}: ${ref}`);
  }
  const commits = parseLog(
    git([
      "log",
      "--reverse",
      "-z",
      "--name-status",
      "-M",
      "--no-color",
      `--format=${LOG_FORMAT}`,
      head,
    ]),
  );
  const tree = parseTree(git(["ls-tree", "-r", "-z", "--full-tree", head]));
  const read = (hashes: readonly string[]): Map<string, Buffer> => {
    if (hashes.length === 0) return new Map();
    const raw = execFileSync("git", ["-C", path, "cat-file", "--batch"], {
      ...options,
      input: `${hashes.join("\n")}\n`,
      stdio: ["pipe", "pipe", "pipe"],
    });
    return parseBlobBatch(raw);
  };
  const messages = parseMessages(
    git([
      "log",
      "-z",
      "--no-color",
      "--grep=^Lubu-Commit:",
      `--format=${MESSAGE_FORMAT}`,
      head,
    ]),
  );
  return { head, commits, tree, read, messages };
}
