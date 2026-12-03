import { parseCommitSubject } from "./commit-grammar.ts";
import {
  buildTitle,
  parseCommitMessage,
  type CommitPlan,
  type CommitProblem,
} from "./commit-message.ts";
import type { CommitRecord } from "./git-log.ts";
import { resolveIdentity, type ContestRef, type Identity, type Lookup } from "./identity.ts";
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
  const claims = new Map<string, TrailerClaim>();
  for (const { hash, authorDate, changes } of commits) {
    for (const { status, path, from } of changes) {
      if (status === "R") {
        const old = claims.get(from ?? path);
        claims.delete(from ?? path);
        if (old === undefined) claims.delete(path);
        else claims.set(path, old);
      } else if (status === "A" || status === "C" || status === "D") {
        claims.delete(path);
      }
    }
    const message = messages.get(hash);
    const plan = message === undefined ? null : parseCommitMessage(message);
    for (const problem of plan?.problems ?? []) {
      claims.set(problem.path, {
        commit: hash,
        authorDate,
        plan: plan as CommitPlan,
        problemId: problem.id,
      });
    }
  }
  return claims;
}

/** Whether a problem id is one of the contest's (`cf:2276A` of `cf:2276`). */
const belongsTo = (problemId: string, contestId: string): boolean =>
  problemId.startsWith(contestId) && /^[^0-9]/.test(problemId.slice(contestId.length));

/** The identity of one solution listed in the trailers. */
export function trailerIdentity(
  plan: CommitPlan,
  problem: CommitProblem,
  layout: PathLayout,
  readmeUrl: string | null,
): Identity {
  const { id } = problem;
  const colon = id.indexOf(":");
  const local = id.startsWith("local:");
  const titled = resolveIdentity({
    layout,
    claim: parseCommitSubject(buildTitle(plan)),
    mixed: false,
    readmeUrl,
    override: null,
  });
  const same = titled.problemId === id;
  const manual: Lookup = {
    site: null,
    method: "manual",
    contestName: plan.kind === "contest" ? plan.name : null,
    division: null,
    idx: layout.letter,
    name: plan.kind === "contest" ? null : plan.name,
  };
  let contest: ContestRef | null = null;
  if (plan.contest !== null && (local || belongsTo(id, plan.contest))) {
    const at = plan.contest.indexOf(":");
    contest = {
      id: plan.contest,
      site: plan.contest.slice(0, at),
      code: plan.contest.slice(at + 1),
      name: plan.name,
    };
  }
  return {
    problemId: id,
    site: id.slice(0, colon),
    code: id.slice(colon + 1),
    contest,
    idx: layout.letter ?? (same ? titled.idx : null),
    name: plan.kind === "contest" ? null : plan.name,
    url: same ? titled.url : null,
    grade: "A",
    confidence: "exact",
    lookup: local ? ((same ? titled.lookup : null) ?? manual) : null,
    reason: "lubu commit trailers",
  };
}

/**
 * The `submitted_at` of a `day` precision attempt: the instant `at` when its
 * local day `day` is the solve date, else noon UTC of the solve date.
 */
export function solvedAtStamp(solvedAt: string, day: string, at: number): string {
  return day === solvedAt ? new Date(at).toISOString() : `${solvedAt}T12:00:00.000Z`;
}
