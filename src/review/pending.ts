import type { Kysely } from "kysely";
import { recentAttempts, type LoggedAttempt } from "../ingest/attempt-log.ts";
import { problemFromText, type ProblemContext } from "../ingest/capture-problem.ts";
import { parseContest } from "../ingest/contest-session.ts";
import { followAlias } from "../ingest/problem-rows.ts";
import { FAILURES } from "../skills/outcomes.ts";
import type { Database } from "../store/schema.ts";
import { currentCauses } from "./causes.ts";

// What is left to review (ADR-T12b-1). It only reads.

export type ReviewScope =
  /** No target: my most recent live or virtual participation. */
  | {
      kind: "latest";
      contestId: string;
      mode: string;
      startedAt: string | null;
      participationId: number;
    }
  | { kind: "contest"; contestId: string; participationIds: number[] }
  | { kind: "problem"; problemId: string };

export type PendingReason = "failure" | "uncaptured" | "diverged" | "fix";

export interface PendingAttempt {
  attempt: LoggedAttempt;
  reasons: PendingReason[];
}

/** Without a file or an open contest, only ids and URLs name a problem. */
const NO_CONTEXT: ProblemContext = {
  compPath: null,
  file: "",
  readmeUrl: null,
  contest: null,
  known: new Map(),
  previous: null,
};

/** What `read` returns, or null when it cannot make sense of the text. */
function attempted(read: () => string): string | null {
  try {
    return read();
  } catch {
    return null;
  }
}

const startOf = (date: string | null): number => (date === null ? -Infinity : Date.parse(date));

async function latestScope(db: Kysely<Database>): Promise<ReviewScope | null> {
  const rows = await db
    .selectFrom("participation")
    .select(["id", "contest_id", "mode", "started_at", "captured_start_at"])
    .where("mode", "in", ["live", "virtual"])
    .orderBy("id", "desc")
    .execute();
  const dated = rows.map((row) => ({ ...row, start: row.started_at ?? row.captured_start_at }));
  // A stable sort: among equal starts the highest id stays first.
  const [latest] = dated.sort((a, b) => {
    const [x, y] = [startOf(a.start), startOf(b.start)];
    return x === y ? 0 : y - x;
  });
  if (latest === undefined) return null;
  return {
    kind: "latest",
    contestId: latest.contest_id,
    mode: latest.mode,
    startedAt: latest.start,
    participationId: latest.id,
  };
}

async function contestScope(db: Kysely<Database>, contestId: string): Promise<ReviewScope | null> {
  const contest = await db
    .selectFrom("contest")
    .select("id")
    .where("id", "=", contestId)
    .executeTakeFirst();
  if (contest === undefined) return null;
  const rows = await db
    .selectFrom("participation")
    .select("id")
    .where("contest_id", "=", contestId)
    .orderBy("id")
    .execute();
  return { kind: "contest", contestId, participationIds: rows.map((row) => row.id) };
}

async function problemScope(db: Kysely<Database>, id: string): Promise<ReviewScope | null> {
  const problemId = await followAlias(db, id);
  const problem = await db
    .selectFrom("problem")
    .select("id")
    .where("id", "=", problemId)
    .executeTakeFirst();
  return problem === undefined ? null : { kind: "problem", problemId };
}

/** A known problem wins; a link or number of an unknown one is not its contest. */
async function targetScope(db: Kysely<Database>, target: string): Promise<ReviewScope> {
  const text = target.trim();
  const problemId = attempted(() => problemFromText(text, NO_CONTEXT).problemId);
  let scope = problemId === null ? null : await problemScope(db, problemId);
  // `<site>:<code>` is also how a contest is named.
  if (scope === null && (problemId === null || problemId.toLowerCase() === text.toLowerCase())) {
    const contestId = attempted(() => parseContest(text).id);
    scope = contestId === null ? null : await contestScope(db, contestId);
  }
  if (scope === null) {
    throw new Error(
      `unknown contest or problem "${target}": nothing about it in the database ` +
        `(give <site>:<code>, a URL, a contest like 2154 or a problem like 2154B)`,
    );
  }
  return scope;
}

/** What `target` means, or without one the latest participation (null when none). */
export function reviewScope(db: Kysely<Database>, target?: string): Promise<ReviewScope | null> {
  return target === undefined ? latestScope(db) : targetScope(db, target);
}

/** Every attempt inside the scope. */
export async function scopeAttempts(
  db: Kysely<Database>,
  scope: ReviewScope,
): Promise<LoggedAttempt[]> {
  const limit = Number.MAX_SAFE_INTEGER;
  if (scope.kind === "problem") return recentAttempts(db, { limit, problem: scope.problemId });
  const participations = scope.kind === "latest" ? [scope.participationId] : scope.participationIds;
  const inside = await db
    .selectFrom("attempt")
    .select("id")
    .where("participation_id", "in", participations)
    .execute();
  const wanted = new Set(inside.map((row) => row.id));
  return (await recentAttempts(db, { limit })).filter((attempt) => wanted.has(attempt.id));
}

const byTimeThenId = (a: LoggedAttempt, b: LoggedAttempt): number =>
  Date.parse(a.at) - Date.parse(b.at) || a.id - b.id;

/** First AC per problem that has a failure strictly before it. */
export function findFixTargets(attempts: readonly LoggedAttempt[]): Set<number> {
  const byProblem = new Map<string, LoggedAttempt[]>();
  for (const attempt of attempts) {
    const group = byProblem.get(attempt.problemId);
    if (group === undefined) byProblem.set(attempt.problemId, [attempt]);
    else group.push(attempt);
  }
  const targets = new Set<number>();
  for (const group of byProblem.values()) {
    group.sort(byTimeThenId);
    let failed = false;
    for (const attempt of group) {
      if (attempt.verdict === "AC") {
        if (failed) targets.add(attempt.id);
        break;
      }
      if (FAILURES.has(attempt.verdict)) failed = true;
    }
  }
  return targets;
}

/** Why an attempt is still to be reviewed; `caused` when it has a failure cause. */
export function pendingReasons(
  attempt: LoggedAttempt,
  caused: boolean,
  needsFix = false,
): PendingReason[] {
  if (caused) return [];
  const { verdict, claimedVerdict, uncaptured, note } = attempt;
  const reasons: PendingReason[] = [];
  if (FAILURES.has(verdict)) reasons.push("failure");
  if (uncaptured && note === null) reasons.push("uncaptured");
  if (claimedVerdict !== null && claimedVerdict !== verdict && note === null) {
    reasons.push("diverged");
  }
  if (needsFix) reasons.push("fix");
  return reasons;
}

/** The attempts with a reason, by date then id. */
export function pendingAttempts(
  attempts: readonly LoggedAttempt[],
  caused: ReadonlySet<number>,
  fixTargets: ReadonlySet<number> = new Set(),
  fixed: ReadonlySet<number> = new Set(),
): PendingAttempt[] {
  return attempts
    .map((attempt) => ({
      attempt,
      reasons: pendingReasons(
        attempt,
        caused.has(attempt.id),
        fixTargets.has(attempt.id) && !fixed.has(attempt.id),
      ),
    }))
    .filter((pending) => pending.reasons.length > 0)
    .sort((a, b) => byTimeThenId(a.attempt, b.attempt));
}

export async function pendingInScope(
  db: Kysely<Database>,
  scope: ReviewScope,
): Promise<PendingAttempt[]> {
  const inScope = await scopeAttempts(db, scope);
  const failureCauses = await currentCauses(db, "failure");
  const fixCauses = await currentCauses(db, "fix");
  const caused = new Set(failureCauses.keys());
  const fixed = new Set(fixCauses.keys());
  if (scope.kind === "problem") {
    return pendingAttempts(inScope, caused, findFixTargets(inScope), fixed);
  }
  const scopeProblems = new Set(inScope.map((attempt) => attempt.problemId));
  const failedInScope = new Set(
    inScope.filter((attempt) => FAILURES.has(attempt.verdict)).map((attempt) => attempt.problemId),
  );
  const inScopeIds = new Set(inScope.map((attempt) => attempt.id));
  const history = (await recentAttempts(db, { limit: Number.MAX_SAFE_INTEGER })).filter((attempt) =>
    scopeProblems.has(attempt.problemId),
  );
  const rawTargets = findFixTargets(history);
  const fixTargets = new Set<number>();
  const upsolveFixes: PendingAttempt[] = [];
  for (const attempt of history) {
    if (!rawTargets.has(attempt.id)) continue;
    if (inScopeIds.has(attempt.id)) {
      fixTargets.add(attempt.id);
    } else if (
      attempt.contestId === null &&
      failedInScope.has(attempt.problemId) &&
      !fixed.has(attempt.id)
    ) {
      upsolveFixes.push({ attempt, reasons: ["fix"] });
    }
  }
  return [...pendingAttempts(inScope, caused, fixTargets, fixed), ...upsolveFixes].sort((a, b) =>
    byTimeThenId(a.attempt, b.attempt),
  );
}
