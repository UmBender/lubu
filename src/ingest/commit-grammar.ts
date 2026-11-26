import type { SiteMatch } from "./sites.ts";

// Commit subjects of ~/comp, rules G1–G6 of docs/architecture/Inventário
// do comp.md.

export type GrammarRule = "G1" | "G2" | "G3" | "G4" | "G5" | "G6";
export type CommitKind = "contest" | "virtual contest" | "question" | "questions";

export interface CommitClaim {
  rule: GrammarRule;
  /** Null when the subject names no type (G6). */
  kind: CommitKind | null;
  /** The contest or problem name as written (may be empty). */
  name: string;
  /** Between the first and the last `from` (a list or contest), if any. */
  via: string | null;
  /** After the last `from`, as written. */
  siteText: string | null;
  /** The site, normalized, or inferred from the name. */
  site: SiteMatch | null;
  /** The number of an ordinal contest (G4), else null. */
  ordinal: number | null;
}

/** The claim of a commit subject, or null when it is outside the grammar. */
export function parseCommitSubject(subject: string): CommitClaim | null {
  void subject;
  throw new Error("todo");
}
