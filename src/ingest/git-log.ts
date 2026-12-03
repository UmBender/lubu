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
  const tokens = raw.split("\0");
  if (tokens.at(-1) === "") tokens.pop();
  const commits: CommitRecord[] = [];
  let current: CommitRecord | undefined;
  let i = 0;
  const nextPath = (): string => {
    const path = tokens[i++];
    if (path === undefined) throw new Error("git log output ends in the middle of a change");
    return path;
  };
  while (i < tokens.length) {
    const token = nextPath();
    if (token.startsWith("\x1e")) {
      current = parseHeader(token.slice(1));
      commits.push(current);
      continue;
    }
    if (current === undefined) throw new Error("git log output starts without a commit header");
    const status = parseStatus(token.startsWith("\n") ? token.slice(1) : token);
    if (status === "R" || status === "C") {
      const from = nextPath();
      current.changes.push({ status, from, path: nextPath() });
    } else {
      current.changes.push({ status, path: nextPath() });
    }
  }
  return commits;
}

const HASH = /^[0-9a-f]{40}$/;

function parseHeader(text: string): CommitRecord {
  const fields = text.split("\x1f");
  const [hash, authorDate, subject] = fields;
  if (fields.length !== 3 || hash === undefined || !HASH.test(hash)) {
    throw new Error(`unexpected git log header: ${JSON.stringify(text)}`);
  }
  return { hash, authorDate: authorDate ?? "", subject: subject ?? "", changes: [] };
}

function parseStatus(text: string): ChangeStatus {
  const match = /^([AMDTRC])\d*$/.exec(text);
  if (match?.[1] === undefined) {
    throw new Error(`unexpected git log status: ${JSON.stringify(text)}`);
  }
  return match[1] as ChangeStatus;
}

/** Format of `git log` that `parseMessages` reads. */
export const MESSAGE_FORMAT = "%H%x1f%B";

/** `git log -z --format=MESSAGE_FORMAT`: commit hash → full message. */
export function parseMessages(raw: string): Map<string, string> {
  const messages = new Map<string, string>();
  for (const record of raw.split("\0")) {
    if (record === "") continue;
    const separator = record.indexOf("\x1f");
    const hash = record.slice(0, separator);
    if (separator === -1 || !HASH.test(hash)) {
      throw new Error(`unexpected git log message: ${JSON.stringify(record)}`);
    }
    messages.set(hash, record.slice(separator + 1));
  }
  return messages;
}

export interface TreeEntry {
  hash: string;
  path: string;
}

/** `git ls-tree -r -z <ref>`: regular files only (no links, no submodules). */
export function parseTree(raw: string): TreeEntry[] {
  const entries: TreeEntry[] = [];
  for (const record of raw.split("\0")) {
    if (record === "") continue;
    const match = /^(\d{6}) ([a-z]+) ([0-9a-f]{40,64})\t([\s\S]+)$/.exec(record);
    if (match === null) throw new Error(`unexpected git ls-tree record: ${JSON.stringify(record)}`);
    const [, mode, type, hash, path] = match as unknown as [string, string, string, string, string];
    if (type === "blob" && mode !== "120000") entries.push({ hash, path });
  }
  return entries;
}

/** `git cat-file --batch` answers: blob hash → content. */
export function parseBlobBatch(raw: Buffer): Map<string, Buffer> {
  const blobs = new Map<string, Buffer>();
  let offset = 0;
  while (offset < raw.length) {
    const newline = raw.indexOf(0x0a, offset);
    const end = newline === -1 ? raw.length : newline;
    const header = raw.subarray(offset, end).toString("utf8");
    const match = /^(\S+) (\S+) (\d+)$/.exec(header);
    if (match === null) {
      throw new Error(`git cat-file: object missing or unreadable: ${JSON.stringify(header)}`);
    }
    const [, hash, , sizeText] = match as unknown as [string, string, string, string];
    const start = end + 1;
    const size = Number(sizeText);
    if (start + size > raw.length) throw new Error("git cat-file output is truncated");
    blobs.set(hash, Buffer.from(raw.subarray(start, start + size)));
    offset = start + size + 1;
  }
  return blobs;
}

/** Each path alive after `commits` (oldest first) → the commit that first added it. */
export function originCommits(commits: readonly CommitRecord[]): Map<string, CommitRecord> {
  const origin = new Map<string, CommitRecord>();
  for (const commit of commits) {
    for (const change of commit.changes) {
      switch (change.status) {
        case "A":
        case "C":
          origin.set(change.path, commit);
          break;
        case "R": {
          const from = change.from ?? change.path;
          const first = origin.get(from) ?? commit;
          origin.delete(from);
          origin.set(change.path, first);
          break;
        }
        case "D":
          origin.delete(change.path);
          break;
        case "M":
        case "T":
          if (!origin.has(change.path)) origin.set(change.path, commit);
          break;
      }
    }
  }
  return origin;
}
