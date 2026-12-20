import type { Kysely } from "kysely";
import type { Clock } from "../core/clock.ts";
import { renderAttemptLine } from "../ingest/attempt-log.ts";
import type { Database } from "../store/schema.ts";
import type { Taxonomy } from "../taxonomy/types.ts";
import { listCauseOptions, resolveCauseInput } from "./cause-input.ts";
import { currentCauses, recordCause } from "./causes.ts";
import type { PendingAttempt } from "./pending.ts";
import { REASONS } from "./render.ts";

// Interactive debrief session (ADR-T12c-1).

export interface ReviewSessionDeps {
  db: Kysely<Database>;
  taxonomy: Taxonomy;
  clock: Clock;
  ask: (question: string) => Promise<string>;
  out: (text: string) => void;
}

export interface ReviewSessionSummary {
  saved: number;
  skipped: number;
  remaining: number;
  stopped: boolean;
}

type StepOutcome = "saved" | "skipped" | "stopped";

/** Appends a note to `attempt.note` without clearing an existing one or `uncaptured`. */
export async function appendAttemptNote(
  db: Kysely<Database>,
  attemptId: number,
  note: string,
): Promise<void> {
  const row = await db
    .selectFrom("attempt")
    .select("note")
    .where("id", "=", attemptId)
    .executeTakeFirstOrThrow();
  const next = row.note === null ? note : `${row.note}; ${note}`;
  await db.updateTable("attempt").set({ note: next }).where("id", "=", attemptId).execute();
}

async function askFailure(deps: ReviewSessionDeps, attemptId: number): Promise<StepOutcome> {
  for (;;) {
    const raw = (await deps.ask("  cause (? list, Enter skip, q quit): ")).trim();
    if (raw === "") return "skipped";
    if (raw === "q") return "stopped";
    if (raw === "?") {
      deps.out(`  causes: ${listCauseOptions(deps.taxonomy).join(", ")}\n`);
      continue;
    }
    const parsed = resolveCauseInput(raw, deps.taxonomy);
    if (!parsed.ok) {
      deps.out(`  ${parsed.message}\n`);
      continue;
    }
    const noteRaw = (await deps.ask("  note (Enter for none): ")).trim();
    await recordCause(deps, {
      attemptId,
      role: "failure",
      cause: parsed.id,
      note: noteRaw === "" ? null : noteRaw,
    });
    deps.out(`  saved ${parsed.id}\n`);
    return "saved";
  }
}

async function latestFailureCause(
  db: Kysely<Database>,
  problemId: string,
): Promise<string | null> {
  const attempts = await db
    .selectFrom("attempt")
    .select("id")
    .where("problem_id", "=", problemId)
    .execute();
  const ids = new Set(attempts.map((row) => row.id));
  const causes = await currentCauses(db, "failure");
  let latest: { id: number; at: number; causeId: string } | null = null;
  for (const record of causes.values()) {
    if (!ids.has(record.attemptId)) continue;
    const at = Date.parse(record.createdAt);
    if (latest === null || at > latest.at || (at === latest.at && record.id > latest.id)) {
      latest = { id: record.id, at, causeId: record.cause.nodeId ?? record.cause.code };
    }
  }
  return latest === null ? null : latest.causeId;
}

async function askFix(
  deps: ReviewSessionDeps,
  attemptId: number,
  problemId: string,
): Promise<StepOutcome> {
  const fallback = await latestFailureCause(deps.db, problemId);
  const prompt =
    fallback === null
      ? "  fix (? list, Enter skip, q quit): "
      : `  fix (default ${fallback}, = accept, ? list, Enter skip, q quit): `;
  for (;;) {
    const raw = (await deps.ask(prompt)).trim();
    if (raw === "") return "skipped";
    if (raw === "q") return "stopped";
    if (raw === "?") {
      deps.out(`  causes: ${listCauseOptions(deps.taxonomy).join(", ")}\n`);
      continue;
    }
    let causeId: string;
    if (raw === "=") {
      if (fallback === null) {
        deps.out("  no default cause yet; enter a cause\n");
        continue;
      }
      causeId = fallback;
    } else {
      const parsed = resolveCauseInput(raw, deps.taxonomy);
      if (!parsed.ok) {
        deps.out(`  ${parsed.message}\n`);
        continue;
      }
      causeId = parsed.id;
    }
    const noteRaw = (await deps.ask("  note (Enter for none): ")).trim();
    await recordCause(deps, {
      attemptId,
      role: "fix",
      cause: causeId,
      note: noteRaw === "" ? null : noteRaw,
    });
    deps.out(`  saved fix ${causeId}\n`);
    return "saved";
  }
}

async function askNote(deps: ReviewSessionDeps, attemptId: number): Promise<StepOutcome> {
  const raw = (await deps.ask("  note (Enter skip, q quit): ")).trim();
  if (raw === "") return "skipped";
  if (raw === "q") return "stopped";
  await appendAttemptNote(deps.db, attemptId, raw);
  deps.out("  saved note\n");
  return "saved";
}

/** Walks pending attempts one by one, persisting each answer immediately. */
export async function runReviewSession(
  deps: ReviewSessionDeps,
  pending: readonly PendingAttempt[],
): Promise<ReviewSessionSummary> {
  let saved = 0;
  let skipped = 0;
  let stopped = false;

  for (const item of pending) {
    const why = item.reasons.map((reason) => REASONS[reason]).join(", ");
    deps.out(`${renderAttemptLine(item.attempt)}  [pending: ${why}]\n`);
    const outcome = item.reasons.includes("failure")
      ? await askFailure(deps, item.attempt.id)
      : item.reasons.includes("fix")
        ? await askFix(deps, item.attempt.id, item.attempt.problemId)
        : await askNote(deps, item.attempt.id);
    if (outcome === "saved") saved++;
    else if (outcome === "skipped") skipped++;
    else {
      stopped = true;
      break;
    }
  }

  return { saved, skipped, remaining: pending.length - saved, stopped };
}

/** One-line summary printed at the end of an interactive review session. */
export function renderSessionSummary(summary: ReviewSessionSummary): string {
  const label = summary.stopped ? "review stopped" : "review summary";
  return `${label}: ${summary.saved} saved, ${summary.skipped} skipped, ${summary.remaining} remaining\n`;
}
