import type { Kysely } from "kysely";
import type { Database } from "../../store/schema.ts";

// Contest timing context for `lubu eval` (T29).

export interface ContestTiming {
  minutes: number;
  from: "start" | "previous-ac";
  /** Personal p75 threshold in CF-rating peer band (±100, ≥ 8 peers), when available. */
  thresholdMinutes: number | null;
  /** Whether `minutes` exceeds `thresholdMinutes`; null when no threshold is available. */
  slow: boolean | null;
}

export function formatContestTiming(_timing: ContestTiming): string {
  throw new Error("todo");
}

export function loadContestTiming(
  _db: Kysely<Database>,
  _attemptId: number,
): Promise<ContestTiming | null> {
  throw new Error("todo");
}
