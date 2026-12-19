import type { PendingAttempt, ReviewScope } from "./pending.ts";

/** The text of `lubu review --list`; a null scope means no participation yet. */
export function renderReview(
  _scope: ReviewScope | null,
  _pending: readonly PendingAttempt[],
): string {
  throw new Error("todo");
}
