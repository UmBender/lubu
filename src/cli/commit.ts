import { mkdirSync } from "node:fs";
import { join, posix, relative, resolve } from "node:path";
import type { Kysely } from "kysely";
import { localDate } from "../core/clock.ts";
import {
  buildCommitMessage,
  canonicalSite,
  CommitPlanSchema,
  type CommitPlan,
} from "../ingest/commit-message.ts";
import {
  commitUnit,
  contestId,
  deleteDefaultNotes,
  lastContestName,
  nextContestName,
  noVideoWarning,
  pendingChanges,
  problemFor,
  StagedError,
  type CommitIdentity,
  type PendingMain,
  type PendingUnit,
} from "../ingest/committer.ts";
import { recordCommit } from "../ingest/commit-record.ts";
import { loadImportRules, ProblemId, type ImportRules } from "../ingest/config.ts";
import { lookupGemproId } from "../ingest/known-id.ts";
import { dataPaths, resolveDataDir, type Env } from "../store/data-dir.ts";
import { migrateToLatest, openDatabase } from "../store/db.ts";
import type { Database } from "../store/schema.ts";
import type { Output, ProgramDeps } from "./program.ts";

// `lubu commit`: standard commits for the new solutions of ~/comp
// (docs/tasks/T11 Commiter do comp.md).

export interface CommitOptions {
  path?: string;
  site?: string;
  name?: string;
  list?: string;
  contest?: string;
  virtual?: boolean;
  except?: string[];
  problem?: string[];
  link?: string;
  date?: string;
  dryRun?: boolean;
  yes?: boolean;
}

/** The comp repository: `--path`, resolved from `cwd`, else `~/comp`. */
export function compPath(env: Env, cwd: string, path: string | undefined): string {
  const home = env["HOME"] ?? "";
  if (path === undefined) return join(home, "comp");
  return path.startsWith("~/") ? join(home, path.slice(2)) : resolve(cwd, path);
}

/** The flags that describe one unit and make no sense for several. */
const ONE_UNIT_FLAGS = ["name", "list", "contest", "virtual", "except", "problem", "link"] as const;
const YES = /^(?:y|yes|s|sim)$/i;

const within = (path: string, folder: string): boolean =>
  folder === "" || path === folder || path.startsWith(`${folder}/`);

/** A folder argument as a path of the repository: as written, else from `cwd`. */
function repoFolder(repo: string, cwd: string, folder: string, units: PendingUnit[]): string {
  const written = posix.normalize(folder).replace(/\/$/, "");
  if (units.some((u) => within(u.unit, written))) return written;
  return relative(repo, resolve(cwd, folder));
}

interface Context {
  repo: string;
  deps: ProgramDeps;
  options: CommitOptions;
  solvedAt: string;
  rules: ImportRules;
  /** Where the attempts of the commits go. */
  store: () => Promise<Store>;
}

async function ask(context: Context, question: string): Promise<string> {
  if (context.deps.ask === undefined) {
    throw new Error("there is no terminal to ask: use --yes and give the missing data as flags");
  }
  return (await context.deps.ask(question)).trim();
}

interface Field {
  /** What the flag gave. */
  given: string | undefined;
  question: string;
  /** What an empty answer accepts; computed only when asking. */
  suggest: () => string | null;
  /** What the path alone says, used by `--yes`. */
  implied: string | null;
}

async function field(context: Context, wanted: Field): Promise<string | null> {
  if (wanted.given !== undefined) return wanted.given;
  if (context.options.yes === true) return wanted.implied;
  const suggestion = wanted.suggest();
  const hint = suggestion === null ? "" : ` [${suggestion}]`;
  const answer = await ask(context, `${wanted.question}${hint}: `);
  return answer === "" ? suggestion : answer;
}

type Planned =
  | { unit: string; plan: CommitPlan; files: string[]; warnings: string[]; defaults: string[] }
  | { unit: string; skipped: string };

/** Without a needed field: `--yes` fails, a person skips the unit. */
function missing(context: Context, unit: string, what: string): Planned {
  if (context.options.yes === true) throw new Error(`${unit}: missing --${what}`);
  return { unit, skipped: `no ${what}` };
}

/** Whether `token` names the file: its path, its name in the unit or its letter. */
function names(token: string, unit: PendingUnit, path: string): boolean {
  const inner = path.slice(unit.unit.length + 1);
  const stem = inner.slice(0, inner.length - posix.extname(inner).length);
  const letter = unit.mains.find((m) => m.layout.path === path)?.layout.letter;
  return [path, inner, stem].includes(token) || letter === token.toUpperCase();
}

function matching(flag: string, token: string, unit: PendingUnit, files: string[]): string[] {
  const found = files.filter((path) => names(token, unit, path));
  if (found.length === 0) throw new Error(`${flag} ${token}: no such file in ${unit.unit}`);
  return found;
}

/** The files and mains left after `--except`, and the ids of `--problem`. */
function selectFiles(
  unit: PendingUnit,
  options: CommitOptions,
): {
  files: string[];
  mains: PendingMain[];
  ids: Map<string, string>;
  warnings: string[];
  defaults: string[];
} {
  // A default note is already left out, so --except on it is accepted (ADR-T22-1).
  const excludable = [...unit.files, ...unit.defaults];
  const excluded = new Set(
    (options.except ?? []).flatMap((token) => matching("--except", token, unit, excludable)),
  );
  const files = unit.files.filter((path) => !excluded.has(path));
  const keepsWriteup = files.some((path) => posix.basename(path) === "writeup.md");
  const warnings = unit.warnings.filter((warning) =>
    warning === noVideoWarning(unit.unit)
      ? keepsWriteup
      : ![...excluded].some((path) => warning.endsWith(`: ${path}`)),
  );
  const mains = unit.mains.filter((m) => !excluded.has(m.layout.path));
  const paths = mains.map((m) => m.layout.path);
  const ids = new Map<string, string>();
  for (const pair of options.problem ?? []) {
    const equals = pair.indexOf("=");
    if (equals < 1) throw new Error(`--problem ${pair}: write it as <file>=<id>`);
    const id = pair.slice(equals + 1);
    if (!ProblemId.safeParse(id).success) {
      throw new Error(`--problem ${pair}: "${id}" is not a problem id (<site>:<code>)`);
    }
    for (const path of matching("--problem", pair.slice(0, equals), unit, paths)) ids.set(path, id);
  }
  const defaults = unit.defaults.filter((path) => !excluded.has(path));
  return { files, mains, ids, warnings, defaults };
}

/** The contest every derived id agrees on, or null. */
function commonContest(contests: readonly (string | null)[]): string | null {
  const distinct = new Set(contests);
  return distinct.size === 1 ? (contests[0] ?? null) : null;
}

/** The judge id the database knows for a provisional gempro list item (ADR-T15-1). */
async function knownId(
  context: Context,
  unit: PendingUnit,
  identity: CommitIdentity,
): Promise<CommitIdentity> {
  const { lookup } = identity;
  if (unit.kind !== "list" || lookup?.method !== "gempro") return identity;
  const { env, cwd } = context.deps;
  const id = await lookupGemproId(dataPaths(resolveDataDir(env, cwd)).db, {
    id: identity.id,
    list: lookup.contestName,
    item: lookup.idx,
  });
  return id === null ? identity : { ...identity, id };
}

/** Fills the plan of one unit from the path, the flags and the answers. */
async function planUnit(context: Context, unit: PendingUnit): Promise<Planned> {
  const { options, repo, deps, solvedAt } = context;
  const { files, mains, ids, warnings, defaults } = selectFiles(unit, options);
  if (mains.length === 0) return { unit: unit.unit, skipped: "every solution is excluded" };
  const folder = posix.basename(unit.unit).replace(/_/g, " ");

  const siteContest = mains[0]?.layout.siteContest;
  const inferredSite =
    siteContest?.site ??
    (unit.kind === "list" || unit.unit.startsWith("gempro/") ? "gempro" : null);
  const siteText = await field(context, {
    given: options.site,
    question: `site of ${unit.unit}`,
    suggest: () => inferredSite,
    implied: inferredSite,
  });
  if (siteText === null) return missing(context, unit.unit, "site");
  const site = canonicalSite(siteText);

  let list: string | null = null;
  if (unit.kind === "list") {
    const derived = `tem que saber - ${posix.basename(posix.dirname(unit.unit))}`;
    list = await field(context, {
      given: options.list,
      question: `list of ${unit.unit}`,
      suggest: () => derived,
      implied: derived,
    });
  }

  const contestLike = unit.kind === "contest";
  const impliedName = siteContest !== undefined ? siteContest.contest : contestLike ? null : folder;
  const name = await field(context, {
    given: options.name ?? (unit.kind === "list" ? folder : undefined),
    question: `name of the ${unit.kind} in ${unit.unit}`,
    suggest: () => {
      if (siteContest !== undefined) return siteContest.contest;
      if (!contestLike) return folder;
      const last = lastContestName(repo, deps.env, site);
      return last === null ? null : nextContestName(last.toLowerCase());
    },
    implied: impliedName,
  });
  if (name === null) return missing(context, unit.unit, "name");

  const parts = {
    kind: unit.kind,
    virtual: unit.virtual || options.virtual === true,
    site,
    name: name.toLowerCase(),
    list: list?.toLowerCase() ?? null,
  };
  const contest = options.contest === undefined ? null : contestId(site, options.contest);
  const found: { id: string; contest: string | null; path: string; given: boolean }[] = [];
  for (const { layout, readmeUrl } of mains) {
    const { path } = layout;
    const given = ids.get(path);
    const identity =
      given === undefined
        ? await knownId(context, unit, problemFor({ ...parts, contest, path, readmeUrl }))
        : { id: given, contest: null };
    found.push({ id: identity.id, contest: identity.contest, path, given: given !== undefined });
  }
  const local = found.some((p) => p.id.startsWith("local:"));
  const readmeUrl = mains.find((m) => m.readmeUrl !== null)?.readmeUrl ?? null;

  const result = CommitPlanSchema.safeParse({
    ...parts,
    contest: contest ?? commonContest(found.filter((p) => !p.given).map((p) => p.contest)),
    problems: found.map(({ id, path }) => ({ id, path })),
    link: options.link ?? (local ? readmeUrl : null),
    solvedAt,
  });
  if (!result.success) {
    const issues = result.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`);
    throw new Error(`${unit.unit}: ${issues.join("; ")}`);
  }
  return { unit: unit.unit, plan: result.data, files, warnings, defaults };
}

const indent = (lines: readonly string[]): string =>
  lines.map((l) => `  ${l}`.trimEnd()).join("\n");

/** Shows a planned commit, confirms it and makes it. */
async function finish(io: Output, context: Context, planned: Planned): Promise<void> {
  const { options, repo, deps } = context;
  if ("skipped" in planned) {
    io.out(`skipped ${planned.unit}: ${planned.skipped}\n`);
    return;
  }
  const { unit, plan, files, warnings, defaults } = planned;
  const message = buildCommitMessage(plan);
  const warned = warnings.length === 0 ? "" : `${indent(warnings.map((w) => `warning: ${w}`))}\n`;
  io.out(`\n${unit}\n${indent(files)}\n${warned}\n${indent(message.trimEnd().split("\n"))}\n\n`);
  if (options.dryRun === true) return;
  if (options.yes !== true && !YES.test(await ask(context, `commit ${unit}? [y/N] `))) {
    io.out(`skipped ${unit}: not confirmed\n`);
    return;
  }
  // Opened first: a data folder that cannot take the attempts stops the commit.
  const store = await context.store();
  const sha = commitUnit(repo, deps.env, files, message);
  io.out(`committed ${unit}\n`);
  for (const { path, kind } of deleteDefaultNotes(repo, deps.env, defaults)) {
    io.out(`deleted default ${kind}: ${path}\n`);
  }
  try {
    const { added, present } = await recordCommit(
      { ...store, repo, env: deps.env, rules: context.rules, clock: deps.clock },
      plan,
      sha,
    );
    const known = present > 0 ? `, ${present} already there` : "";
    io.out(`recorded ${added} attempt(s)${known}\n`);
  } catch (error) {
    throw new Error(
      `${unit} is committed but its attempts were not recorded (${(error as Error).message}); ` +
        "lubu import comp brings them in",
      { cause: error },
    );
  }
}

interface Store {
  db: Kysely<Database>;
  dataDir: string;
}

/** The data folder and its database, opened by the first commit that needs them. */
function lazyStore(deps: ProgramDeps): { open(): Promise<Store>; close(): Promise<void> } {
  let store: Store | null = null;
  return {
    async open() {
      if (store !== null) return store;
      const dataDir = resolveDataDir(deps.env, deps.cwd);
      mkdirSync(dataDir, { recursive: true });
      const db = openDatabase(dataPaths(dataDir).db);
      store = { db, dataDir };
      await migrateToLatest(db);
      return store;
    },
    async close() {
      await store?.db.destroy();
    },
  };
}

/** Asks for what is missing, confirms and commits one unit at a time. */
export async function commitCommand(
  io: Output,
  deps: ProgramDeps,
  folders: readonly string[],
  options: CommitOptions,
): Promise<void> {
  const solvedAt = options.date ?? localDate(deps.clock.now());
  if (!CommitPlanSchema.shape.solvedAt.safeParse(solvedAt).success) {
    throw new Error(`--date ${solvedAt}: must be YYYY-MM-DD`);
  }
  const repo = compPath(deps.env, deps.cwd, options.path);
  const rules = loadImportRules();
  const changes = pendingChanges(repo, deps.env, rules);
  if (changes.staged.length > 0) throw new StagedError(changes.staged);

  const wanted = folders.map((f) => ({ f, path: repoFolder(repo, deps.cwd, f, changes.units) }));
  const selected = (path: string): boolean =>
    wanted.length === 0 || wanted.some((w) => within(path, w.path));
  const leftOut = changes.leftOut.filter((file) => selected(file.path));
  if (leftOut.length > 0) {
    io.out(`left out (not committed):\n${indent(leftOut.map((f) => `${f.path}: ${f.reason}`))}\n`);
  }
  const empty = wanted.find((w) => !changes.units.some((u) => within(u.unit, w.path)));
  if (empty !== undefined) throw new Error(`nothing to commit in ${empty.f}`);
  const units = changes.units.filter((u) => selected(u.unit));
  if (units.length === 0) {
    io.out("nothing to commit\n");
    return;
  }
  const flag = ONE_UNIT_FLAGS.find((name) => options[name] !== undefined);
  if (flag !== undefined && units.length > 1) {
    throw new Error(
      `--${flag} applies to one unit and ${units.length} are pending: name the folder of one`,
    );
  }

  const store = lazyStore(deps);
  const context: Context = { repo, deps, options, solvedAt, rules, store: () => store.open() };
  try {
    if (options.yes === true) {
      // Everything is planned first, so a missing field fails before any commit.
      const planned: Planned[] = [];
      for (const unit of units) planned.push(await planUnit(context, unit));
      for (const item of planned) await finish(io, context, item);
    } else {
      for (const unit of units) await finish(io, context, await planUnit(context, unit));
    }
  } finally {
    await store.close();
  }
  if (options.dryRun === true) io.out("dry run: nothing was written\n");
}
