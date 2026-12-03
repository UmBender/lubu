import type { Kysely } from "kysely";
import { isoNow, localDate, type Clock } from "../core/clock.ts";
import { storeCode } from "../store/code-store.ts";
import type { Env } from "../store/data-dir.ts";
import type { Database } from "../store/schema.ts";
import type { CommitPlan, CommitProblem } from "./commit-message.ts";
import { committedBytes, workingReadmeLink } from "./committer.ts";
import type { ImportRules } from "./config.ts";
import { classifyPath } from "./layout.ts";
import { solvedAtStamp, trailerIdentity } from "./lubu-trailers.ts";
import { ensureProblemRows } from "./problem-rows.ts";

// The accepted attempts of a commit `lubu commit` made (T11 AC-6, ADR-T06-1).

export interface CommitRecordOptions {
  repo: string;
  env: Env;
  rules: ImportRules;
  db: Kysely<Database>;
  dataDir: string;
  clock: Clock;
}

export interface CommitRecorded {
  /** New attempts. */
  added: number;
  /** Solutions whose accepted attempt was already there. */
  present: number;
}

/** Writes the accepted attempt of one solution; false when it was already there. */
async function recordProblem(
  options: CommitRecordOptions,
  plan: CommitPlan,
  problem: CommitProblem,
  sha: string,
): Promise<boolean> {
  const { repo, env, rules, db, dataDir, clock } = options;
  const layout = classifyPath(problem.path);
  if (layout === null) throw new Error(`${problem.path}: outside every folder layout of the comp`);
  const stored = storeCode(dataDir, committedBytes(repo, env, sha, problem.path), layout.ext);
  const identity = trailerIdentity(plan, problem, layout, workingReadmeLink(repo, layout));
  const now = isoNow(clock);
  const problemId = await ensureProblemRows(db, identity, "lubu", now);
  const same = await db
    .selectFrom("attempt")
    .select(["id", "commit_sha"])
    .where("problem_id", "=", problemId)
    .where("code_sha256", "=", stored.sha256)
    .where((eb) =>
      eb.or([
        eb("origin", "in", ["comp", "commit"]),
        eb.and([eb("origin", "=", "submit"), eb("verdict", "=", "AC")]),
      ]),
    )
    .orderBy("id")
    .executeTakeFirst();
  if (same !== undefined) {
    if (same.commit_sha === null) {
      await db.updateTable("attempt").set({ commit_sha: sha }).where("id", "=", same.id).execute();
    }
    return false;
  }
  const language = rules.languages.find((l) => l.ext === layout.ext)?.name ?? layout.ext;
  await db
    .insertInto("attempt")
    .values({
      problem_id: problemId,
      origin: "commit",
      verdict: "AC",
      verdict_presumed: 1,
      submitted_at: solvedAtStamp(plan.solvedAt, localDate(clock.now()), clock.now()),
      submitted_at_precision: "day",
      language,
      code_sha256: stored.sha256,
      code_path: stored.path,
      source_ref: problem.path,
      identity_confidence: identity.confidence,
      commit_sha: sha,
      created_at: now,
    })
    .execute();
  return true;
}

export async function recordCommit(
  options: CommitRecordOptions,
  plan: CommitPlan,
  sha: string,
): Promise<CommitRecorded> {
  return options.db.transaction().execute(async (db) => {
    const recorded: CommitRecorded = { added: 0, present: 0 };
    for (const problem of plan.problems) {
      const added = await recordProblem({ ...options, db }, plan, problem, sha);
      recorded[added ? "added" : "present"]++;
    }
    return recorded;
  });
}
