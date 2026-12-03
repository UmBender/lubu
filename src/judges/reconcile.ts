import type { Kysely, Selectable } from "kysely";
import { localDate } from "../core/clock.ts";
import type { AttemptTable, Database } from "../store/schema.ts";
import type { MappedVerdict } from "./verdicts.ts";

// Local attempts first, the judge completes them (ADR-T06-2, amending
// ADR-T04-2).

/** How far apart a submission and my record of it may be. */
export const RECONCILE_WINDOW_MS = 10 * 60_000;

export type ApiOrigin = "cf-api" | "atcoder-api" | "gempro";

/** One submission as a judge reports it. */
export interface JudgeSubmission {
  problemId: string;
  participationId: number | null;
  origin: ApiOrigin;
  mapped: MappedVerdict;
  submittedAt: string;
  language: string;
  failedTest: number | null;
  timeMs: number | null;
  memoryKb: number | null;
  externalId: string;
}

export interface MatchSubmission {
  externalId: string;
  problemId: string;
  verdict: string;
  submittedAt: string;
}

export interface MatchLocal {
  id: number;
  problemId: string;
  verdict: string;
  submittedAt: string | null;
  precision: string | null;
}

export interface Matching {
  /** Submission id → local attempt id. */
  links: Map<string, number>;
  /** Submissions left with more than one candidate. */
  ambiguous: string[];
}

/** Whether my verdict and the judge's can be the same submission. */
export function compatibleVerdicts(mine: string, judge: string): boolean {
  if (mine === "UNKNOWN" || judge === "UNKNOWN") return true;
  return (mine === "AC") === (judge === "AC");
}

interface Candidate {
  id: number;
  /** 0: timed, same verdict; 1: timed, compatible; 2: an AC of the same day. */
  tier: number;
  distance: number;
}

function candidate(submission: MatchSubmission, local: MatchLocal): Candidate | null {
  if (local.problemId !== submission.problemId || local.submittedAt === null) return null;
  const at = Date.parse(submission.submittedAt);
  const mine = Date.parse(local.submittedAt);
  const distance = Math.abs(at - mine);
  const { id, verdict } = local;
  if (local.precision === "exact") {
    if (distance > RECONCILE_WINDOW_MS || !compatibleVerdicts(verdict, submission.verdict)) {
      return null;
    }
    return { id, distance, tier: verdict === submission.verdict ? 0 : 1 };
  }
  const sameDay = local.precision === "day" && localDate(at) === localDate(mine);
  return sameDay && verdict === "AC" && submission.verdict === "AC"
    ? { id, distance, tier: 2 }
    : null;
}

/** The candidates of the best tier there is. */
function candidates(
  submission: MatchSubmission,
  locals: Iterable<MatchLocal>,
): readonly Candidate[] {
  const all = [...locals].flatMap((local) => candidate(submission, local) ?? []);
  const best = Math.min(...all.map((c) => c.tier));
  return all.filter((c) => c.tier === best);
}

interface Choice extends Candidate {
  submission: MatchSubmission;
}

/** Which of two sure links is decided first; the same whatever the input order. */
function decidedFirst(a: Choice, b: Choice): number {
  return (
    a.tier - b.tier ||
    a.distance - b.distance ||
    Date.parse(a.submission.submittedAt) - Date.parse(b.submission.submittedAt) ||
    (a.submission.externalId < b.submission.externalId ? -1 : 1)
  );
}

/** Links each submission with its only candidate among the local attempts. */
export function matchSubmissions(
  submissions: readonly MatchSubmission[],
  locals: readonly MatchLocal[],
): Matching {
  const links = new Map<string, number>();
  const free = new Map(locals.map((local) => [local.id, local]));
  let waiting = [...submissions];
  for (;;) {
    const sure = waiting.flatMap((submission) => {
      const [only, other] = candidates(submission, free.values());
      return only === undefined || other !== undefined ? [] : [{ ...only, submission }];
    });
    const [next] = sure.sort(decidedFirst);
    if (next === undefined) break;
    links.set(next.submission.externalId, next.id);
    free.delete(next.id);
    waiting = waiting.filter((s) => s !== next.submission);
  }
  const ambiguous = waiting
    .filter((s) => candidates(s, free.values()).length > 1)
    .map((s) => s.externalId)
    .sort();
  return { links, ambiguous };
}

export interface ReconcileOptions {
  origin: ApiOrigin;
  /** `capture_since` of config.yaml, or null before the first `lubu submit`. */
  captureSince: string | null;
  now: string;
}

export interface ReconcileResult {
  /** New attempts from the judge. */
  added: number;
  /** Local attempts completed for the first time. */
  linked: number;
  /** How many of `added` are marked as not captured. */
  uncaptured: number;
  warnings: string[];
}

type Attempt = Selectable<AttemptTable>;

const SITE_OF: Record<ApiOrigin, string> = {
  "cf-api": "cf",
  "atcoder-api": "atcoder",
  gempro: "gempro",
};

/** My own attempts that a submission of this judge may be. */
function localAttempts(db: Kysely<Database>, origin: ApiOrigin): Promise<Attempt[]> {
  return db
    .selectFrom("attempt")
    .innerJoin("problem", "problem.id", "attempt.problem_id")
    .selectAll("attempt")
    .where("attempt.origin", "in", ["submit", "commit"])
    .where("problem.site", "in", [SITE_OF[origin], "local"])
    .orderBy("attempt.id")
    .execute();
}

/** The attempts this judge already gave, by submission id. */
async function judgeAttempts(
  db: Kysely<Database>,
  origin: ApiOrigin,
): Promise<Map<string, Attempt>> {
  const rows = await db
    .selectFrom("attempt")
    .selectAll()
    .where("origin", "=", origin)
    .where("external_id", "is not", null)
    .execute();
  return new Map(rows.map((row) => [row.external_id as string, row]));
}

/** Gives the judge's data to my attempt, never erasing what I wrote. */
async function complete(
  db: Kysely<Database>,
  local: Attempt,
  submission: JudgeSubmission,
  now: string,
  result: ReconcileResult,
): Promise<void> {
  const judged = submission.mapped.verdict;
  const claimed = local.claimed_verdict ?? local.verdict;
  const fields = {
    external_id: submission.externalId,
    claimed_verdict: claimed,
    verdict: judged === "UNKNOWN" ? local.verdict : judged,
    verdict_presumed: 0,
    verified_at: local.verified_at ?? now,
    uncaptured: 0,
    failed_test: local.failed_test ?? submission.failedTest,
    time_ms: local.time_ms ?? submission.timeMs,
    memory_kb: local.memory_kb ?? submission.memoryKb,
    message: local.message ?? submission.mapped.message,
    language: local.language ?? submission.language,
    participation_id: local.participation_id ?? submission.participationId,
  };
  if (Object.entries(fields).every(([key, value]) => local[key as keyof Attempt] === value)) return;
  await db.updateTable("attempt").set(fields).where("id", "=", local.id).execute();
  if (local.verified_at !== null) return;
  result.linked++;
  if (fields.verdict !== claimed) {
    result.warnings.push(
      `attempt #${local.id}: you said ${claimed}, the judge says ${fields.verdict}`,
    );
  }
  if (local.problem_id !== submission.problemId) {
    result.warnings.push(
      `attempt #${local.id} is of ${local.problem_id} here, but submission ` +
        `${submission.externalId} is of ${submission.problemId} on the judge`,
    );
  }
}

/** Deletes the judge's copy of a submission my attempt now holds. */
async function merge(db: Kysely<Database>, copy: Attempt, into: number): Promise<void> {
  await db
    .updateTable("plan_item")
    .set({ completed_by_attempt_id: into })
    .where("completed_by_attempt_id", "=", copy.id)
    .execute();
  await db
    .updateTable("evaluation")
    .set({ attempt_id: into })
    .where("attempt_id", "=", copy.id)
    .execute();
  await db.deleteFrom("attempt").where("id", "=", copy.id).execute();
}

async function insert(
  db: Kysely<Database>,
  submission: JudgeSubmission,
  options: ReconcileOptions,
  result: ReconcileResult,
): Promise<void> {
  const { captureSince } = options;
  const uncaptured =
    captureSince !== null && Date.parse(submission.submittedAt) >= Date.parse(captureSince);
  await db
    .insertInto("attempt")
    .values({
      problem_id: submission.problemId,
      participation_id: submission.participationId,
      origin: submission.origin,
      verdict: submission.mapped.verdict,
      message: submission.mapped.message,
      submitted_at: submission.submittedAt,
      submitted_at_precision: "exact",
      language: submission.language,
      failed_test: submission.failedTest,
      time_ms: submission.timeMs,
      memory_kb: submission.memoryKb,
      external_id: submission.externalId,
      identity_confidence: "exact",
      uncaptured: uncaptured ? 1 : 0,
      created_at: options.now,
    })
    .execute();
  result.added++;
  if (uncaptured) result.uncaptured++;
}

/** How long before the judge's start `lubu contest start` may have been run. */
const EARLY_START_MS = 3_600_000;
/** How long a contest of unknown duration is taken to last. */
const DEFAULT_DURATION_S = 6 * 3600;

export interface JudgeParticipation {
  contestId: string;
  mode: string;
  /** ISO 8601, as the judge says. */
  startedAt: string;
  durationS: number | null;
}

/**
 * The participation `lubu contest start` recorded of what the judge reports,
 * or null: the same contest and mode, started around the judge's.
 */
export async function capturedParticipation(
  db: Kysely<Database>,
  judged: JudgeParticipation,
): Promise<number | null> {
  const start = Date.parse(judged.startedAt);
  const end = start + (judged.durationS ?? DEFAULT_DURATION_S) * 1000;
  const rows = await db
    .selectFrom("participation")
    .select(["id", "captured_start_at"])
    .where("contest_id", "=", judged.contestId)
    .where("mode", "=", judged.mode)
    .where("captured_start_at", "is not", null)
    .orderBy("id")
    .execute();
  const found = rows.find((row) => {
    const mine = Date.parse(row.captured_start_at as string);
    return start - EARLY_START_MS <= mine && mine <= end;
  });
  return found?.id ?? null;
}

/** Completes the local attempts and adds the submissions that have none. */
export async function reconcileSubmissions(
  db: Kysely<Database>,
  submissions: readonly JudgeSubmission[],
  options: ReconcileOptions,
): Promise<ReconcileResult> {
  const result: ReconcileResult = { added: 0, linked: 0, uncaptured: 0, warnings: [] };
  const unique = new Map<string, JudgeSubmission>();
  for (const s of submissions) if (!unique.has(s.externalId)) unique.set(s.externalId, s);
  const locals = await localAttempts(db, options.origin);
  const copies = await judgeAttempts(db, options.origin);
  const byExternalId = new Map(
    locals.flatMap((l) => (l.external_id === null ? [] : [[l.external_id, l] as const])),
  );

  /** My attempt takes the submission, and the judge's copy of it goes away. */
  async function link(local: Attempt, submission: JudgeSubmission): Promise<void> {
    const copy = copies.get(submission.externalId);
    if (copy !== undefined) await merge(db, copy, local.id);
    await complete(db, local, submission, options.now, result);
  }

  // 1. The submission id I gave.
  const pending: JudgeSubmission[] = [];
  for (const submission of unique.values()) {
    const named = byExternalId.get(submission.externalId);
    if (named !== undefined) await link(named, submission);
    // A copy from before the capture started is history and stays as it is.
    else if ((copies.get(submission.externalId)?.uncaptured ?? 1) === 1) pending.push(submission);
  }

  // 2. The only attempt that fits.
  const unnamed = new Map(locals.filter((l) => l.external_id === null).map((l) => [l.id, l]));
  const matching = matchSubmissions(
    pending.map((s) => ({ ...s, verdict: s.mapped.verdict })),
    [...unnamed.values()].map((l) => ({
      id: l.id,
      problemId: l.problem_id,
      verdict: l.verdict,
      submittedAt: l.submitted_at,
      precision: l.submitted_at_precision,
    })),
  );
  const ambiguous = new Set(matching.ambiguous);

  // 3. The others are the judge's own attempts.
  for (const submission of pending) {
    const local = unnamed.get(matching.links.get(submission.externalId) ?? 0);
    if (local !== undefined) {
      await link(local, submission);
      continue;
    }
    if (ambiguous.has(submission.externalId)) {
      result.warnings.push(
        `submission ${submission.externalId} of ${submission.problemId} fits more than one of ` +
          "your attempts, so none was linked (lubu submit --submission avoids this)",
      );
    }
    if (!copies.has(submission.externalId)) await insert(db, submission, options, result);
  }
  return result;
}
