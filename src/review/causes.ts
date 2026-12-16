import type { Kysely } from "kysely";
import type { Clock } from "../core/clock.ts";
import type { CauseCode, CauseRole, Database } from "../store/schema.ts";
import type { Taxonomy } from "../taxonomy/types.ts";

// Why an attempt failed and what fixed it, in my words (ADR-T12a-1).

/** A pitfall of the taxonomy or a fixed code, never both. */
export type Cause = { nodeId: string; code: null } | { nodeId: null; code: CauseCode };

export interface NewCause {
  attemptId: number;
  role: CauseRole;
  /** What I typed; see `parseCause`. */
  cause: string;
  note: string | null;
}

export interface RecordedCause {
  id: number;
  attemptId: number;
  role: CauseRole;
  cause: Cause;
  note: string | null;
  createdAt: string;
}

export interface CauseDeps {
  db: Kysely<Database>;
  taxonomy: Taxonomy;
  clock: Clock;
}

/** Reads a fixed code or the id of a pitfall in use; throws on anything else. */
export function parseCause(_text: string, _taxonomy: Taxonomy): Cause {
  throw new Error("todo");
}

/** Appends a cause (a correction is another row) and returns its id. */
export function recordCause(_deps: CauseDeps, _entry: NewCause): Promise<number> {
  throw new Error("todo");
}

/** The cause that counts for each attempt: the newest, ties by the highest id. */
export function currentCauses(
  _db: Kysely<Database>,
  _role: CauseRole,
): Promise<Map<number, RecordedCause>> {
  throw new Error("todo");
}
