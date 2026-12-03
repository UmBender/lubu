import type { Identity } from "./identity.ts";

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

/** The problem letter the path of a solution gives, uppercase, or null. */
export function fileLetter(file: string, compPath: string | null): string | null {
  throw new Error(`todo ${file} ${compPath ?? ""}`);
}

/** The problem of `--problem` or of an answer: an id, a URL or a letter. */
export function problemFromText(text: string, context: ProblemContext): Identity {
  throw new Error(`todo ${text} ${context.file}`);
}

/** The problem without being told, or null when it is ambiguous. */
export function inferProblem(context: ProblemContext): Inferred | null {
  throw new Error(`todo ${context.file}`);
}
