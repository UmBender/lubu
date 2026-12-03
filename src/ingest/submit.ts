import type { Kysely } from "kysely";
import { isoNow, type Clock } from "../core/clock.ts";
import { storeCode, type StoredCode } from "../store/code-store.ts";
import type { Database, Verdict } from "../store/schema.ts";
import type { CaptureDetails } from "./capture-input.ts";
import type { Identity } from "./identity.ts";
import { ensureProblemRows } from "./problem-rows.ts";

// `lubu submit`: one attempt with the code that was sent (ADR-T06-1).

export interface Submission {
  identity: Identity;
  verdict: Verdict;
  code: Uint8Array;
  ext: string;
  language: string;
  /** The file, relative to the comp repository, or absolute outside it. */
  sourceRef: string;
  participationId: number | null;
  details: CaptureDetails;
}

export interface Recorded {
  attemptId: number;
  problemId: string;
  /** The verdict the attempt has now. */
  verdict: string;
  /** Whether it completed an attempt `sync judges` had brought. */
  completed: boolean;
  warnings: string[];
}

export interface RecordOptions {
  db: Kysely<Database>;
  dataDir: string;
  clock: Clock;
}

const LOCAL_ORIGINS: readonly string[] = ["submit", "commit"];

/** The attempt that already has this submission id on the judge of `problemId`. */
function bySubmissionId(db: Kysely<Database>, problemId: string, externalId: string) {
  const site = problemId.slice(0, problemId.indexOf(":"));
  return db
    .selectFrom("attempt")
    .innerJoin("problem", "problem.id", "attempt.problem_id")
    .selectAll("attempt")
    .where("attempt.external_id", "=", externalId)
    .where("problem.site", "=", site)
    .executeTakeFirst();
}

/** Turns the attempt the sync brought into my record of that submission. */
async function completeSynced(
  db: Kysely<Database>,
  synced: { id: number; problem_id: string; verdict: string },
  submission: Submission,
  stored: StoredCode,
  now: string,
): Promise<Recorded> {
  const { details, verdict: claimed } = submission;
  const verdict = synced.verdict === "UNKNOWN" ? claimed : synced.verdict;
  const mine = Object.fromEntries(
    Object.entries({
      failed_test: details.failedTest,
      time_ms: details.timeMs,
      memory_kb: details.memoryKb,
      message: details.message,
      note: details.note,
      participation_id: submission.participationId,
    }).filter(([, value]) => value !== null),
  );
  await db
    .updateTable("attempt")
    .set({
      ...mine,
      origin: "submit",
      verdict,
      claimed_verdict: claimed,
      verified_at: now,
      uncaptured: 0,
      language: submission.language,
      code_sha256: stored.sha256,
      code_path: stored.path,
      source_ref: submission.sourceRef,
    })
    .where("id", "=", synced.id)
    .execute();
  const warnings =
    verdict === claimed
      ? []
      : [`the judge says ${verdict} for that submission, not ${claimed}: kept ${verdict}`];
  return {
    attemptId: synced.id,
    problemId: synced.problem_id,
    verdict,
    completed: true,
    warnings,
  };
}

export async function recordSubmission(
  options: RecordOptions,
  submission: Submission,
): Promise<Recorded> {
  const { db, dataDir, clock } = options;
  const { identity, details, verdict } = submission;
  const now = isoNow(clock);
  return db.transaction().execute(async (trx) => {
    const problemId = await ensureProblemRows(trx, identity, "lubu", now);
    const existing =
      details.externalId === null
        ? undefined
        : await bySubmissionId(trx, problemId, details.externalId);
    if (existing !== undefined && LOCAL_ORIGINS.includes(existing.origin)) {
      throw new Error(`submission ${details.externalId ?? ""} is already attempt #${existing.id}`);
    }
    const stored = storeCode(dataDir, submission.code, submission.ext);
    if (existing !== undefined) return completeSynced(trx, existing, submission, stored, now);
    const row = await trx
      .insertInto("attempt")
      .values({
        problem_id: problemId,
        participation_id: submission.participationId,
        origin: "submit",
        verdict,
        verdict_presumed: 0,
        submitted_at: now,
        submitted_at_precision: "exact",
        language: submission.language,
        code_sha256: stored.sha256,
        code_path: stored.path,
        failed_test: details.failedTest,
        time_ms: details.timeMs,
        memory_kb: details.memoryKb,
        message: details.message,
        note: details.note,
        external_id: details.externalId,
        source_ref: submission.sourceRef,
        identity_confidence: identity.confidence,
        created_at: now,
      })
      .returning("id")
      .executeTakeFirstOrThrow();
    return { attemptId: row.id, problemId, verdict, completed: false, warnings: [] };
  });
}

/** The problem of the latest attempt of a source file, or null. */
export async function previousProblem(
  db: Kysely<Database>,
  sourceRef: string,
): Promise<string | null> {
  const row = await db
    .selectFrom("attempt")
    .select("problem_id")
    .where("source_ref", "=", sourceRef)
    .orderBy("id", "desc")
    .executeTakeFirst();
  return row?.problem_id ?? null;
}
