import type { CommitPlan, CommitProblem } from "./commit-message.ts";
import type { CommitRecord } from "./git-log.ts";
import type { Identity } from "./identity.ts";
import type { PathLayout } from "./layout.ts";

// The exact data `lubu commit` writes in its trailers, read back (T11 AC-7,
// ADR-T06-1).

export interface TrailerClaim {
  commit: string;
  authorDate: string;
  plan: CommitPlan;
  problemId: string;
}

/** Current path → what the latest lubu commit listing the file says. */
export function trailerClaims(
  commits: readonly CommitRecord[],
  messages: ReadonlyMap<string, string>,
): Map<string, TrailerClaim> {
  throw new Error(`todo ${commits.length} ${messages.size}`);
}

/** The identity of one solution listed in the trailers. */
export function trailerIdentity(
  plan: CommitPlan,
  problem: CommitProblem,
  layout: PathLayout,
  readmeUrl: string | null,
): Identity {
  throw new Error(`todo ${plan.site} ${problem.id} ${layout.path} ${readmeUrl ?? ""}`);
}

/**
 * The `submitted_at` of a `day` precision attempt: the instant `at` when its
 * local day `day` is the solve date, else noon UTC of the solve date.
 */
export function solvedAtStamp(solvedAt: string, day: string, at: number): string {
  throw new Error(`todo ${solvedAt} ${day} ${at}`);
}
