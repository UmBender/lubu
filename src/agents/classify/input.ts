import type { Kysely } from "kysely";
import type { Database } from "../../store/schema.ts";

// What the agent sees of a problem (ADR-T08-1): the code of the latest AC
// with code, or else the statement read at run time and never stored.

export const CODE_LIMIT_BYTES = 24 * 1024;

export type Tier = "simple" | "strong";

export interface Candidate {
  problemId: string;
  site: string;
  /** The judge's code of the problem (`2171A`, `abc363_c`, a slug). */
  problemCode: string;
  url: string | null;
  title: string | null;
  contestName: string | null;
  idx: string | null;
  /** Judge tags, as hints. */
  tags: string[];
  /** The latest AC attempt with code, cut at CODE_LIMIT_BYTES. */
  code: { text: string; language: string | null; truncated: boolean } | null;
}

export interface ProblemInput {
  problemId: string;
  site: string;
  title: string | null;
  contest: string | null;
  idx: string | null;
  tags: string[];
  language: string | null;
  code: string | null;
  statement: string | null;
}

export function truncateUtf8(text: string, maxBytes: number): { text: string; truncated: boolean } {
  void text;
  void maxBytes;
  throw new Error("todo");
}

/** Every problem of the database (or of `only` sites), by id. */
export async function loadCandidates(
  db: Kysely<Database>,
  dataDir: string,
  options: { only?: readonly string[] },
): Promise<Candidate[]> {
  void db;
  void dataDir;
  void options;
  return Promise.reject(new Error("todo"));
}

/** Simple when there is AC code, strong when only the statement can tell. */
export function tierOf(candidate: Candidate): Tier {
  void candidate;
  throw new Error("todo");
}

export function toInput(candidate: Candidate, statement: string | null): ProblemInput {
  void candidate;
  void statement;
  throw new Error("todo");
}

/**
 * The cache key of an input: everything but the statement (read fresh each
 * time and never stored), with the tags in a fixed order.
 */
export function inputHash(input: ProblemInput): string {
  void input;
  throw new Error("todo");
}
