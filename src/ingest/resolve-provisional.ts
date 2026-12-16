import type { Kysely, Transaction } from "kysely";
import type { Database } from "../store/schema.ts";

// The one way to turn a provisional problem into a real one and to drop an
// attempt another one stands for (ADR-T19a-1).

/** Who resolved a provisional problem: `problem_alias.source`. */
export type AliasSource = "sync-judges" | "lubu-fix";

export interface ResolveOptions {
  aliasSource: AliasSource;
  /** Whether the moved attempts are now surely of this problem. */
  raiseToExact: boolean;
  /** ISO 8601. */
  now: string;
}

/** Makes the rows of one table that point at attempt `from` point at `into`. */
type MoveReferences = (db: Kysely<Database>, from: number, into: number) => Promise<void>;

/**
 * Every foreign key to `attempt`, as `table.column`, and how its rows move. A
 * test compares the keys with the real schema.
 */
export const ATTEMPT_REFERENCES = {
  "evaluation.attempt_id": async (db, from, into) => {
    // An attempt has one evaluation per agent run: the same answer is dropped.
    await db
      .deleteFrom("evaluation")
      .where("attempt_id", "=", from)
      .where("agent_run_id", "in", (eb) =>
        eb
          .selectFrom("evaluation as kept")
          .select("kept.agent_run_id")
          .where("kept.attempt_id", "=", into),
      )
      .execute();
    await db
      .updateTable("evaluation")
      .set({ attempt_id: into })
      .where("attempt_id", "=", from)
      .execute();
  },
  "plan_item.completed_by_attempt_id": async (db, from, into) => {
    await db
      .updateTable("plan_item")
      .set({ completed_by_attempt_id: into })
      .where("completed_by_attempt_id", "=", from)
      .execute();
  },
  "attempt_cause.attempt_id": async (db, from, into) => {
    // Append-only: both histories stay and the newest counts (ADR-T12a-1).
    await db
      .updateTable("attempt_cause")
      .set({ attempt_id: into })
      .where("attempt_id", "=", from)
      .execute();
  },
} satisfies Record<string, MoveReferences>;

/** Deletes attempt `from` after giving `into` everything that points at it. */
export async function replaceAttempt(
  db: Kysely<Database>,
  from: number,
  into: number,
): Promise<void> {
  for (const move of Object.values(ATTEMPT_REFERENCES)) await move(db, from, into);
  await db.deleteFrom("attempt").where("id", "=", from).execute();
}

/**
 * Turns a provisional problem into `target` (ADR-T02-2): moves its attempts
 * (dropping one whose code the target already has), labels, plan items and
 * recalls, records the alias and deletes the provisional problem and its lookup. The
 * target must exist and be another problem.
 */
export async function resolveProvisional(
  trx: Transaction<Database>,
  localId: string,
  target: string,
  options: ResolveOptions,
): Promise<void> {
  const attempts = await trx
    .selectFrom("attempt")
    .select(["id", "origin", "code_sha256"])
    .where("problem_id", "=", localId)
    .execute();
  for (const attempt of attempts) {
    // Only what was derived from the comp is a copy; what I submitted stays.
    const derived = attempt.origin === "comp" || attempt.origin === "commit";
    const original =
      attempt.code_sha256 === null || !derived
        ? undefined
        : await trx
            .selectFrom("attempt")
            .select("id")
            .where("problem_id", "=", target)
            .where("code_sha256", "=", attempt.code_sha256)
            .where((eb) =>
              eb.or([
                eb("origin", "in", ["comp", "commit"]),
                eb.and([eb("origin", "=", "submit"), eb("verdict", "=", "AC")]),
              ]),
            )
            .orderBy("id")
            .executeTakeFirst();
    if (original !== undefined) {
      await replaceAttempt(trx, attempt.id, original.id);
    } else {
      await trx
        .updateTable("attempt")
        .set(
          options.raiseToExact
            ? { problem_id: target, identity_confidence: "exact" }
            : { problem_id: target },
        )
        .where("id", "=", attempt.id)
        .execute();
    }
  }
  // A label the target already has (same node and source) is dropped.
  await trx
    .deleteFrom("problem_label as l")
    .where("l.problem_id", "=", localId)
    .where((eb) =>
      eb.exists(
        eb
          .selectFrom("problem_label as t")
          .select("t.id")
          .where("t.problem_id", "=", target)
          .whereRef("t.node_id", "=", "l.node_id")
          .whereRef("t.source", "=", "l.source"),
      ),
    )
    .execute();
  await trx
    .updateTable("problem_label")
    .set({ problem_id: target })
    .where("problem_id", "=", localId)
    .execute();
  await trx
    .updateTable("plan_item")
    .set({ problem_id: target })
    .where("problem_id", "=", localId)
    .execute();
  await trx
    .updateTable("problem_recall")
    .set({ problem_id: target })
    .where("problem_id", "=", localId)
    .execute();
  await trx
    .updateTable("problem_alias")
    .set({ problem_id: target })
    .where("problem_id", "=", localId)
    .execute();
  await trx
    .insertInto("problem_alias")
    .values({
      alias: localId,
      problem_id: target,
      source: options.aliasSource,
      created_at: options.now,
    })
    .onConflict((oc) => oc.column("alias").doUpdateSet({ problem_id: target }))
    .execute();
  await trx.deleteFrom("problem_lookup").where("problem_id", "=", localId).execute();
  await trx.deleteFrom("problem").where("id", "=", localId).execute();
}
