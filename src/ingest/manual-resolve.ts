import { readFileSync } from "node:fs";
import type { Kysely, Transaction } from "kysely";
import type { Database } from "../store/schema.ts";
import { problemFromText, type ProblemContext } from "./capture-problem.ts";
import { parseOverrides } from "./config.ts";
import type { Identity } from "./identity.ts";
import {
  appendOverrides,
  compPathsOf,
  planOverrideEntries,
  writeOverridesFile,
  type NewOverride,
} from "./overrides-edit.ts";
import { ensureProblemRows, followAlias } from "./problem-rows.ts";
import { resolveProvisional } from "./resolve-provisional.ts";

// Resolving a provisional problem by hand, with the resolution of the sync
// (ADR-T19c-1).

/** A refusal: the message says why, and nothing was changed. */
export class ManualResolveError extends Error {}

/** Where and how to record the identity in an overrides file (ADR-T19e-1). */
export interface OverridesTarget {
  /** The overrides file to append to. */
  path: string;
  /** Why; the default cites the provisional id. */
  reason?: string;
  /** How the file is written; tests swap it. Default `writeOverridesFile`. */
  write?: (path: string, text: string) => void;
}

export interface ManualResolveOptions {
  /** ISO 8601. */
  now: string;
  /** Measure the result, then undo it. */
  dryRun: boolean;
  /** Also record the identity of the comp files in this overrides file. */
  overrides?: OverridesTarget;
}

/** The overrides entries of a resolution that asked for them. */
export interface OverridesReport {
  path: string;
  /** Entries written (or, in a dry run, that would be). */
  added: NewOverride[];
  /** Equal entries the file already had. */
  present: NewOverride[];
}

/** What a resolution did (or, in a dry run, would do). */
export interface ManualResolveReport {
  local: string;
  target: string;
  /** How the target row was made, or null when it already existed. */
  created: "catalog" | "minimal" | null;
  attemptsMoved: number;
  /** Attempts dropped because the target already had their code. */
  attemptsMerged: number;
  labelsMoved: number;
  /** Labels the target already had. */
  labelsDropped: number;
  planItems: number;
  /** Older aliases that now point to the target. */
  aliases: number;
  /** Present only when an overrides file was asked for. */
  overrides?: OverridesReport;
}

/** Ends the transaction of a dry run, carrying what it measured. */
class DryRun extends Error {
  constructor(readonly report: ManualResolveReport) {
    super("dry run");
  }
}

/** A target is read from its text alone: no open contest, no file. */
const NO_CONTEXT: ProblemContext = {
  compPath: null,
  file: "",
  readmeUrl: null,
  contest: null,
  known: new Map(),
  previous: null,
};

function parseTarget(text: string): Identity {
  try {
    return problemFromText(text, NO_CONTEXT);
  } catch {
    throw new ManualResolveError(
      `invalid target "${text}": give <site>:<code>, a number like 2154B or a problem URL`,
    );
  }
}

/** The provisional problem `local` must be, or the reason it is not. */
async function checkProvisional(trx: Transaction<Database>, local: string): Promise<void> {
  if (!local.startsWith("local:")) {
    throw new ManualResolveError(
      `"${local}" must start with local:, only provisional problems can be resolved`,
    );
  }
  const problem = await trx
    .selectFrom("problem")
    .select("id")
    .where("id", "=", local)
    .executeTakeFirst();
  if (problem === undefined) {
    const became = await followAlias(trx, local);
    throw new ManualResolveError(
      became === local
        ? `no such problem ${local}`
        : `${local} was already resolved: it became ${became}`,
    );
  }
  const lookup = await trx
    .selectFrom("problem_lookup")
    .select("problem_id")
    .where("problem_id", "=", local)
    .executeTakeFirst();
  if (lookup === undefined) {
    throw new ManualResolveError(
      `${local} has no pending lookup, so it is not provisional (lubu fix list shows the ones waiting for an identity)`,
    );
  }
}

/** Makes the row of a target the database does not have yet; says how. */
async function createTarget(
  trx: Transaction<Database>,
  identity: Identity,
  now: string,
): Promise<"catalog" | "minimal"> {
  const catalog = await trx
    .selectFrom("catalog_problem")
    .select(["contest_id", "idx", "name"])
    .where("site", "=", identity.site)
    .where("code", "=", identity.code)
    .executeTakeFirst();
  if (catalog === undefined) {
    await ensureProblemRows(trx, identity, "lubu", now);
    return "minimal";
  }
  // The catalog names a contest the database may not have; none is made up.
  const contest =
    catalog.contest_id === null
      ? undefined
      : await trx
          .selectFrom("contest")
          .select("id")
          .where("id", "=", catalog.contest_id)
          .executeTakeFirst();
  await trx
    .insertInto("problem")
    .values({
      id: identity.problemId,
      site: identity.site,
      code: identity.code,
      contest_id: contest?.id ?? null,
      idx: catalog.idx,
      name: catalog.name,
      url: null,
      metadata_source: "catalog",
      created_at: now,
      updated_at: now,
    })
    .execute();
  return "catalog";
}

const idsOf = async (
  trx: Transaction<Database>,
  table: "attempt" | "problem_label",
  local: string,
): Promise<number[]> =>
  (await trx.selectFrom(table).select("id").where("problem_id", "=", local).execute()).map(
    (row) => row.id,
  );

const survivors = async (
  trx: Transaction<Database>,
  table: "attempt" | "problem_label",
  ids: readonly number[],
): Promise<number> =>
  ids.length === 0
    ? 0
    : (await trx.selectFrom(table).select("id").where("id", "in", ids).execute()).length;

async function countRows(
  trx: Transaction<Database>,
  table: "plan_item" | "problem_alias",
  local: string,
): Promise<number> {
  const rows = await trx
    .selectFrom(table)
    .select("problem_id")
    .where("problem_id", "=", local)
    .execute();
  return rows.length;
}

/** The entries of an overrides file to write, and the text that has them. */
interface OverridesPlan {
  report: OverridesReport;
  /** The new text of the file; null when it has nothing to add. */
  text: string | null;
}

/** The message of whatever was thrown. */
const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

/**
 * Works out the override entries of the comp files of `local` for `target`,
 * before anything changes. Refuses when no file is tied to it, when the file
 * cannot be read or is invalid, or when an entry says something else.
 */
async function planOverrides(
  trx: Transaction<Database>,
  local: string,
  target: string,
  overrides: OverridesTarget,
): Promise<OverridesPlan> {
  const attempts = await trx
    .selectFrom("attempt")
    .select(["origin", "source_ref"])
    .where("problem_id", "=", local)
    .execute();
  const paths = compPathsOf(attempts);
  if (paths.length === 0) {
    throw new ManualResolveError(
      `no file of the comp is tied to ${local}, so there is no override to write (resolve without --write-override)`,
    );
  }
  let current: string;
  try {
    current = readFileSync(overrides.path, "utf8");
  } catch (error) {
    throw new ManualResolveError(
      `cannot read the overrides file ${overrides.path}: ${messageOf(error)}`,
      { cause: error },
    );
  }
  const reason = overrides.reason ?? `lubu fix resolve ${local}`;
  const wanted = paths.map((path): NewOverride => ({ path, problem: target, reason }));
  try {
    const plan = planOverrideEntries(parseOverrides(current), wanted);
    const text = plan.add.length === 0 ? null : appendOverrides(current, plan.add);
    return { report: { path: overrides.path, added: plan.add, present: plan.present }, text };
  } catch (error) {
    throw new ManualResolveError(messageOf(error), { cause: error });
  }
}

async function resolveInTransaction(
  trx: Transaction<Database>,
  local: string,
  targetText: string,
  options: ManualResolveOptions,
): Promise<ManualResolveReport> {
  const identity = parseTarget(targetText);
  await checkProvisional(trx, local);
  const target = await followAlias(trx, identity.problemId);
  if (target.startsWith("local:")) {
    throw new ManualResolveError(
      `target ${target} is a provisional problem: give the real one (lubu fix list shows what waits)`,
    );
  }
  const known = await trx
    .selectFrom("problem")
    .select("id")
    .where("id", "=", target)
    .executeTakeFirst();
  if (known === undefined && target !== identity.problemId) {
    throw new ManualResolveError(`target ${targetText} points to ${target}, which does not exist`);
  }
  // Every refusal comes before the first change.
  const overridesPlan =
    options.overrides === undefined
      ? null
      : await planOverrides(trx, local, target, options.overrides);
  const created = known === undefined ? await createTarget(trx, identity, options.now) : null;

  const attempts = await idsOf(trx, "attempt", local);
  const labels = await idsOf(trx, "problem_label", local);
  const planItems = await countRows(trx, "plan_item", local);
  const aliases = await countRows(trx, "problem_alias", local);
  await resolveProvisional(trx, local, target, {
    aliasSource: "lubu-fix",
    raiseToExact: true,
    now: options.now,
  });
  const attemptsMoved = await survivors(trx, "attempt", attempts);
  const labelsMoved = await survivors(trx, "problem_label", labels);
  const report: ManualResolveReport = {
    local,
    target,
    created,
    attemptsMoved,
    attemptsMerged: attempts.length - attemptsMoved,
    labelsMoved,
    labelsDropped: labels.length - labelsMoved,
    planItems,
    aliases,
  };
  if (overridesPlan !== null) {
    report.overrides = overridesPlan.report;
    // The last step before the commit: if the file cannot be written, the
    // transaction rolls back and database and file stay as they were.
    if (!options.dryRun && overridesPlan.text !== null) {
      const write = options.overrides?.write ?? writeOverridesFile;
      try {
        write(overridesPlan.report.path, overridesPlan.text);
      } catch (error) {
        throw new ManualResolveError(
          `cannot write the overrides file ${overridesPlan.report.path}: ${messageOf(error)}`,
          { cause: error },
        );
      }
    }
  }
  if (options.dryRun) throw new DryRun(report);
  return report;
}

/**
 * Turns the provisional problem `localText` into the problem `targetText`
 * (an id, a problem number or a link), creating the target when it is missing.
 * Throws a `ManualResolveError` and changes nothing when it cannot. A dry run
 * does the same work and undoes it, so its report is the real one.
 */
export async function manualResolve(
  db: Kysely<Database>,
  localText: string,
  targetText: string,
  options: ManualResolveOptions,
): Promise<ManualResolveReport> {
  const local = localText.trim();
  try {
    return await db
      .transaction()
      .execute((trx) => resolveInTransaction(trx, local, targetText.trim(), options));
  } catch (error) {
    if (error instanceof DryRun) return error.report;
    throw error;
  }
}
