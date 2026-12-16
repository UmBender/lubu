import type { Kysely } from "kysely";
import { isoNow, type Clock } from "../core/clock.ts";
import { CAUSE_CODES, CauseCode, type CauseRole, type Database } from "../store/schema.ts";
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
export function parseCause(text: string, taxonomy: Taxonomy): Cause {
  const code = CauseCode.safeParse(text);
  if (code.success) return { nodeId: null, code: code.data };
  const node = taxonomy.nodes.get(text);
  if (node?.dimension !== "pitfall") {
    throw new Error(
      `unknown cause "${text}": use a pit-* node or ${CAUSE_CODES.join(", ")} (see lubu taxonomy --dimension pitfall)`,
    );
  }
  // A valid taxonomy has replaced_by exactly on deprecated nodes.
  if (node.replacedBy !== null) {
    throw new Error(`${node.id} is deprecated (use ${node.replacedBy})`);
  }
  return { nodeId: node.id, code: null };
}

/** Appends a cause (a correction is another row) and returns its id. */
export async function recordCause(deps: CauseDeps, entry: NewCause): Promise<number> {
  const cause = parseCause(entry.cause, deps.taxonomy);
  const row = await deps.db
    .insertInto("attempt_cause")
    .values({
      attempt_id: entry.attemptId,
      role: entry.role,
      node_id: cause.nodeId,
      code: cause.code,
      note: entry.note,
      created_at: isoNow(deps.clock),
    })
    .returning("id")
    .executeTakeFirstOrThrow();
  return row.id;
}

/** The cause that counts for each attempt: the newest, ties by the highest id. */
export async function currentCauses(
  db: Kysely<Database>,
  role: CauseRole,
): Promise<Map<number, RecordedCause>> {
  const rows = await db
    .selectFrom("attempt_cause")
    .selectAll()
    .where("role", "=", role)
    .orderBy("created_at")
    .orderBy("id")
    .execute();
  // Oldest first, so the last row written to the map is the newest.
  const current = new Map<number, RecordedCause>();
  for (const row of rows) {
    current.set(row.attempt_id, {
      id: row.id,
      attemptId: row.attempt_id,
      role,
      cause:
        row.node_id === null
          ? { nodeId: null, code: CauseCode.parse(row.code) }
          : { nodeId: row.node_id, code: null },
      note: row.note,
      createdAt: row.created_at,
    });
  }
  return current;
}
