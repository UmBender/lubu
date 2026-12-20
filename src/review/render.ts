import { localDate } from "../core/clock.ts";
import { renderAttemptLine } from "../ingest/attempt-log.ts";
import type { PendingAttempt, PendingReason, ReviewScope } from "./pending.ts";

export const REASONS: Record<PendingReason, string> = {
  failure: "failure without cause",
  uncaptured: "not captured",
  diverged: "verdict differs",
  fix: "AC without fix",
};

const ANOTHER = "for another: lubu review <contest|problem> --list";

const NO_PARTICIPATION = [
  "no live or virtual contest of mine yet; give a target:",
  "  lubu review cf:2154 --list",
  "  lubu review cf:2154B --list",
];

function scopeName(scope: ReviewScope): string {
  if (scope.kind === "problem") return `problem ${scope.problemId}`;
  if (scope.kind === "contest") return `contest ${scope.contestId}`;
  const date = scope.startedAt === null ? "" : `, ${localDate(Date.parse(scope.startedAt))}`;
  return `latest contest ${scope.contestId} (${scope.mode}${date})`;
}

function lines(scope: ReviewScope | null, pending: readonly PendingAttempt[]): string[] {
  if (scope === null) return NO_PARTICIPATION;
  if (scope.kind === "contest" && scope.participationIds.length === 0) {
    return [`${scopeName(scope)}: I have no participation in it`, ANOTHER];
  }
  if (pending.length === 0) return [`nothing to review in ${scopeName(scope)}`, ANOTHER];
  const noun = pending.length === 1 ? "attempt" : "attempts";
  return [
    scopeName(scope),
    ...pending.map(({ attempt, reasons }) => {
      const why = reasons.map((reason) => REASONS[reason]).join(", ");
      return `${renderAttemptLine(attempt)}  [pending: ${why}]`;
    }),
    `${pending.length} ${noun} to review`,
  ];
}

/** The text of `lubu review --list`; a null scope means no participation yet. */
export function renderReview(
  scope: ReviewScope | null,
  pending: readonly PendingAttempt[],
): string {
  return `${lines(scope, pending).join("\n")}\n`;
}
