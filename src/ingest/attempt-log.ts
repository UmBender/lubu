import { sql, type Kysely } from "kysely";
import { localDate } from "../core/clock.ts";
import type { Database } from "../store/schema.ts";
import type { OpenContest } from "./capture-problem.ts";

// `lubu log`: my recent attempts.

export interface LoggedAttempt {
  id: number;
  at: string;
  precision: string | null;
  verdict: string;
  claimedVerdict: string | null;
  problemId: string;
  origin: string;
  contestId: string | null;
  mode: string | null;
  failedTest: number | null;
  timeMs: number | null;
  memoryKb: number | null;
  message: string | null;
  note: string | null;
  externalId: string | null;
  uncaptured: boolean;
}

export async function recentAttempts(
  db: Kysely<Database>,
  options: { limit: number; problem?: string },
): Promise<LoggedAttempt[]> {
  const when = sql<string>`coalesce(attempt.submitted_at, attempt.created_at)`;
  let query = db
    .selectFrom("attempt")
    .leftJoin("participation", "participation.id", "attempt.participation_id")
    .select([
      "attempt.id as id",
      when.as("at"),
      "attempt.submitted_at_precision as precision",
      "attempt.verdict as verdict",
      "attempt.claimed_verdict as claimedVerdict",
      "attempt.problem_id as problemId",
      "attempt.origin as origin",
      "participation.contest_id as contestId",
      "participation.mode as mode",
      "attempt.failed_test as failedTest",
      "attempt.time_ms as timeMs",
      "attempt.memory_kb as memoryKb",
      "attempt.message as message",
      "attempt.note as note",
      "attempt.external_id as externalId",
      "attempt.uncaptured as uncaptured",
    ])
    .orderBy(when, "desc")
    .orderBy("attempt.id", "desc")
    .limit(options.limit);
  if (options.problem !== undefined) {
    query = query.where("attempt.problem_id", "=", options.problem);
  }
  const rows = await query.execute();
  return rows.map((row) => ({ ...row, uncaptured: row.uncaptured === 1 }));
}

const two = (n: number): string => String(n).padStart(2, "0");

/** When the attempt was, as precise as it is known, in local time. */
function when(attempt: LoggedAttempt): string {
  const at = new Date(attempt.at);
  const date = localDate(at.getTime());
  if (attempt.precision === "day") return date;
  if (attempt.precision === "upper-bound") return `≤${date}`;
  return `${date} ${two(at.getHours())}:${two(at.getMinutes())}`;
}

function details(attempt: LoggedAttempt): string[] {
  const { claimedVerdict, failedTest, timeMs, memoryKb, contestId, externalId } = attempt;
  return [
    claimedVerdict === null || claimedVerdict === attempt.verdict
      ? null
      : `I said ${claimedVerdict}`,
    failedTest === null ? null : `test ${failedTest}`,
    timeMs === null ? null : `${timeMs} ms`,
    memoryKb === null ? null : `${memoryKb} KB`,
    contestId === null ? null : `contest ${contestId} (${attempt.mode ?? ""})`,
    externalId === null ? null : `submission ${externalId}`,
    attempt.message === null ? null : `"${attempt.message}"`,
    attempt.note === null ? null : `note: ${attempt.note}`,
    attempt.origin === "submit" ? null : `from ${attempt.origin}`,
    attempt.uncaptured ? "not captured" : null,
  ].filter((part) => part !== null);
}

/** One attempt as `lubu log` shows it. */
export function renderAttemptLine(attempt: LoggedAttempt): string {
  const head = [`#${attempt.id}`, when(attempt), attempt.verdict, attempt.problemId];
  return [...head, details(attempt).join(", ")].join("  ").trimEnd();
}

export function renderLog(attempts: readonly LoggedAttempt[], open: OpenContest | null): string {
  const lines =
    open === null ? [] : [`open contest: ${open.contestId} (${open.mode}): ${open.name}`];
  if (attempts.length === 0) lines.push("no attempts yet");
  for (const attempt of attempts) lines.push(renderAttemptLine(attempt));
  return `${lines.join("\n")}\n`;
}
