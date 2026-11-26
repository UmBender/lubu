import type { LookupMethod } from "../store/schema.ts";
import type { CommitClaim } from "./commit-grammar.ts";
import type { Override } from "./config.ts";
import type { PathLayout } from "./layout.ts";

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
  void text;
  throw new Error("todo");
}

/** Lowercase ASCII kebab-case. */
export function slugify(text: string): string {
  void text;
  throw new Error("todo");
}

/** The identity of one main solution. Throws on an override it cannot apply. */
export function resolveIdentity(input: IdentityInput): Identity {
  void input;
  throw new Error("todo");
}
