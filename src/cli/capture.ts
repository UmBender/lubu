import { mkdirSync, readFileSync, statSync } from "node:fs";
import { isAbsolute, relative, resolve, sep } from "node:path";
import type { Kysely } from "kysely";
import { parseDetails, parseVerdict, type RawDetails } from "../ingest/capture-input.ts";
import {
  inferProblem,
  problemFromText,
  type OpenContest,
  type ProblemContext,
} from "../ingest/capture-problem.ts";
import { recentAttempts, renderLog } from "../ingest/attempt-log.ts";
import { workingReadmeLink } from "../ingest/committer.ts";
import { loadImportRules } from "../ingest/config.ts";
import {
  contestProblems,
  openContest,
  parseContest,
  startContest,
  stopContest,
} from "../ingest/contest-session.ts";
import { readmeLink, type Identity } from "../ingest/identity.ts";
import { classifyPath } from "../ingest/layout.ts";
import { followAlias } from "../ingest/problem-rows.ts";
import { previousProblem, recordSubmission } from "../ingest/submit.ts";
import { recordCaptureSince } from "../store/config.ts";
import { dataPaths, resolveDataDir } from "../store/data-dir.ts";
import { migrateToLatest, openDatabase } from "../store/db.ts";
import type { Database } from "../store/schema.ts";
import { compPath } from "./commit.ts";
import type { Output, ProgramDeps } from "./program.ts";

// `lubu submit`, `lubu contest` and `lubu log` (ADR-T06-1). No network and no
// agent on this path.

export interface SubmitOptions extends RawDetails {
  problem?: string;
  path?: string;
}

/** After this long an open contest is probably one I forgot to stop. */
const FORGOTTEN_MS = 12 * 3_600_000;

/** Runs `use` on the database of the data folder, creating both when missing. */
async function withStore<T>(
  deps: ProgramDeps,
  use: (db: Kysely<Database>, dataDir: string) => Promise<T>,
): Promise<T> {
  const dataDir = resolveDataDir(deps.env, deps.cwd);
  mkdirSync(dataDir, { recursive: true });
  const db = openDatabase(dataPaths(dataDir).db);
  try {
    await migrateToLatest(db);
    return await use(db, dataDir);
  } finally {
    await db.destroy();
  }
}

/** `file` relative to the comp repository, or null outside it. */
function insideComp(repo: string, file: string): string | null {
  const path = relative(repo, file);
  if (path === "" || path.startsWith("..") || isAbsolute(path)) return null;
  return path.split(sep).join("/");
}

/** The link of the README.md next to the file or, in the comp, of its unit. */
function readmeOf(repo: string, file: string, compRelative: string | null): string | null {
  const layout = compRelative === null ? null : classifyPath(compRelative);
  if (layout !== null) return workingReadmeLink(repo, layout);
  const readme = resolve(file, "../README.md");
  const found = statSync(readme, { throwIfNoEntry: false });
  return found?.isFile() === true ? readmeLink(readFileSync(readme, "utf8")) : null;
}

/** The problem of the attempt: as told, as inferred, or as answered. */
async function problemOf(
  deps: ProgramDeps,
  file: string,
  given: string | undefined,
  context: ProblemContext,
): Promise<Identity> {
  if (given !== undefined) return problemFromText(given, context);
  const inferred = inferProblem(context);
  if (inferred !== null) return inferred.identity;
  const answer =
    deps.ask === undefined
      ? ""
      : (await deps.ask(`problem of ${file} (<site>:<code>, URL or contest letter): `)).trim();
  if (answer === "") throw new Error(`which problem is ${file}? give --problem`);
  return problemFromText(answer, context);
}

function forgotten(deps: ProgramDeps, open: OpenContest | null): string | null {
  if (open === null) return null;
  const age = deps.clock.now() - Date.parse(open.startedAt);
  if (age <= FORGOTTEN_MS) return null;
  const hours = Math.floor(age / 3_600_000);
  return `contest ${open.contestId} has been open for ${hours} h; run lubu contest stop if it is over`;
}

/** `lubu submit <file> <verdict>`: one attempt with the code that was sent. */
export async function submitCommand(
  io: Output,
  deps: ProgramDeps,
  file: string,
  verdict: string,
  options: SubmitOptions,
): Promise<void> {
  const parsedVerdict = parseVerdict(verdict);
  const details = parseDetails(options);
  const absolute = resolve(deps.cwd, file);
  if (statSync(absolute, { throwIfNoEntry: false })?.isFile() !== true) {
    throw new Error(`no such file: ${file}`);
  }
  const repo = compPath(deps.env, deps.cwd, options.path);
  const compRelative = insideComp(repo, absolute);
  const sourceRef = compRelative ?? absolute;
  const code = readFileSync(absolute);
  const ext = /\.([A-Za-z0-9]+)$/.exec(absolute)?.[1]?.toLowerCase() ?? "txt";
  const language = loadImportRules().languages.find((l) => l.ext === ext)?.name ?? ext;

  await withStore(deps, async (db, dataDir) => {
    const contest = await openContest(db);
    const context: ProblemContext = {
      compPath: compRelative,
      file: absolute,
      readmeUrl: readmeOf(repo, absolute, compRelative),
      contest,
      known: contest === null ? new Map() : await contestProblems(db, contest.contestId),
      previous: compRelative === null ? null : await previousProblem(db, compRelative),
    };
    const identity = await problemOf(deps, file, options.problem, context);
    const recorded = await recordSubmission(
      { db, dataDir, clock: deps.clock },
      {
        identity,
        verdict: parsedVerdict,
        code,
        ext,
        language,
        sourceRef,
        participationId: contest?.participationId ?? null,
        details,
      },
    );
    recordCaptureSince(dataDir, new Date(deps.clock.now()).toISOString());
    const done = recorded.completed ? "completed" : "recorded";
    io.out(`${done} #${recorded.attemptId}: ${recorded.verdict} ${recorded.problemId}\n`);
    const old = forgotten(deps, contest);
    for (const warning of [...recorded.warnings, ...(old === null ? [] : [old])]) {
      io.out(`warning: ${warning}\n`);
    }
  });
}

export interface ContestStartOptions {
  virtual?: boolean;
  site?: string;
}

/** `lubu contest start <contest>`: the submits until stop belong to it. */
export async function contestStartCommand(
  io: Output,
  deps: ProgramDeps,
  contest: string,
  options: ContestStartOptions,
): Promise<void> {
  const spec = parseContest(contest, options.site);
  const mode = options.virtual === true ? "virtual" : "live";
  await withStore(deps, async (db) => {
    const started = await startContest(db, spec, mode, deps.clock);
    const label = mode === "virtual" ? " (virtual)" : "";
    const what = started.reopened ? "reopened" : "started";
    io.out(`contest ${started.contest.contestId}${label} ${what}\n`);
  });
}

/** `lubu contest stop`: closes the open contest and sums it up. */
export async function contestStopCommand(io: Output, deps: ProgramDeps): Promise<void> {
  await withStore(deps, async (db) => {
    const { contest, attempts } = await stopContest(db, deps.clock);
    const verdicts = new Map<string, string[]>();
    for (const { problemId, verdict } of attempts) {
      verdicts.set(problemId, [...(verdicts.get(problemId) ?? []), verdict]);
    }
    io.out(`contest ${contest.contestId} stopped: ${attempts.length} attempts\n`);
    for (const [problemId, list] of [...verdicts].sort(([a], [b]) => a.localeCompare(b))) {
      io.out(`  ${problemId}: ${list.join(" ")}\n`);
    }
  });
}

export interface LogOptions {
  limit: number;
  problem?: string;
}

/** `lubu log`: my recent attempts and the open contest. */
export async function logCommand(
  io: Output,
  deps: ProgramDeps,
  options: LogOptions,
): Promise<void> {
  await withStore(deps, async (db) => {
    const problem =
      options.problem === undefined ? undefined : await followAlias(db, options.problem);
    const attempts = await recentAttempts(db, {
      limit: options.limit,
      ...(problem === undefined ? {} : { problem }),
    });
    io.out(renderLog(attempts, await openContest(db)));
  });
}
