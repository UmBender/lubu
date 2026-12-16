import { mkdirSync } from "node:fs";
import { Option, type Command } from "commander";
import {
  listPendingProblems,
  pendingTotals,
  type PendingFilter,
  type PendingProblem,
} from "../ingest/pending-problems.ts";
import { isoNow } from "../core/clock.ts";
import { manualResolve, type ManualResolveReport } from "../ingest/manual-resolve.ts";
import { SITE_IDS } from "../ingest/sites.ts";
import { dataPaths, resolveDataDir } from "../store/data-dir.ts";
import { migrateToLatest, openDatabase } from "../store/db.ts";
import { LOOKUP_METHODS, type LookupMethod } from "../store/schema.ts";
import type { Output, ProgramDeps } from "./program.ts";

export interface FixListOptions {
  site?: string;
  method?: LookupMethod;
}

const NOTHING_PENDING = "no provisional problems waiting for an identity\n";

/** One problem: its line, then its source refs indented. */
function renderProblem(problem: PendingProblem): string {
  const contest = [
    problem.contestName === null ? null : `contest "${problem.contestName}"`,
    problem.division === null ? null : `div ${problem.division}`,
  ].filter((part) => part !== null);
  const parts = [
    `${problem.problemId}  ${problem.site ?? "-"} ${problem.method}`,
    contest.length === 0 ? null : contest.join(" "),
    problem.idx === null ? null : `letter ${problem.idx}`,
    problem.name === null ? null : `name "${problem.name}"`,
  ].filter((part) => part !== null);
  return [parts.join("  "), ...problem.sourceRefs.map((ref) => `    ${ref}`)].join("\n");
}

/** The list, then the total and one line per site and method. */
export function renderPending(problems: readonly PendingProblem[]): string {
  if (problems.length === 0) return NOTHING_PENDING;
  const totals = pendingTotals(problems).map((t) => `  ${t.site ?? "-"} ${t.method}: ${t.count}`);
  return [...problems.map(renderProblem), `total: ${problems.length}`, ...totals, ""].join("\n");
}

/** `lubu fix list`: the provisional problems waiting for an identity. */
export async function fixListCommand(
  io: Output,
  deps: ProgramDeps,
  options: FixListOptions,
): Promise<void> {
  const dataDir = resolveDataDir(deps.env, deps.cwd);
  mkdirSync(dataDir, { recursive: true });
  const db = openDatabase(dataPaths(dataDir).db);
  try {
    await migrateToLatest(db);
    const filter: PendingFilter = {};
    if (options.site !== undefined) filter.site = options.site;
    if (options.method !== undefined) filter.method = options.method;
    io.out(renderPending(await listPendingProblems(db, filter)));
  } finally {
    await db.destroy();
  }
}

export interface FixResolveOptions {
  dryRun?: boolean;
}

/** The text of a resolution: in the conditional for a dry run, else in the past. */
export function renderResolve(report: ManualResolveReport, dryRun: boolean): string {
  const [resolve, create, move, merge] = dryRun
    ? ["would resolve", "would create", "would move", "would merge"]
    : ["resolved", "created", "moved", "merged"];
  const how =
    report.created === "catalog"
      ? "from the catalog"
      : "with the data of its id (lubu sync judges fills the rest)";
  return [
    `${resolve} ${report.local} -> ${report.target}`,
    ...(report.created === null ? [] : [`  ${create} ${report.target} ${how}`]),
    `  attempts: ${report.attemptsMoved} ${move}, ${report.attemptsMerged} ${merge} into copies the target already has`,
    `  labels: ${report.labelsMoved} ${move}, ${report.labelsDropped} already on the target`,
    `  plan items: ${report.planItems} ${move}`,
    `  aliases: ${report.aliases} ${move}`,
    ...(dryRun ? ["dry run: nothing was written"] : []),
    "",
  ].join("\n");
}

/** `lubu fix resolve <local-id> <target>`: turns a provisional problem into a real one. */
export async function fixResolveCommand(
  io: Output,
  deps: ProgramDeps,
  local: string,
  target: string,
  options: FixResolveOptions,
): Promise<void> {
  const dataDir = resolveDataDir(deps.env, deps.cwd);
  mkdirSync(dataDir, { recursive: true });
  const db = openDatabase(dataPaths(dataDir).db);
  try {
    await migrateToLatest(db);
    const dryRun = options.dryRun === true;
    const report = await manualResolve(db, local, target, { now: isoNow(deps.clock), dryRun });
    io.out(renderResolve(report, dryRun));
  } finally {
    await db.destroy();
  }
}

export interface FixLabelOptions {
  secondary?: string[];
  clear?: boolean;
}

/** `lubu fix label <problem-id> [nodes...]`: the manual labels of a problem. */
export function fixLabelCommand(
  _io: Output,
  _deps: ProgramDeps,
  _problem: string,
  _nodes: string[],
  _options: FixLabelOptions,
): Promise<void> {
  return Promise.reject(new Error("todo"));
}

/** The `fix` group; the next subcommands of the repair tools register here. */
export function registerFixCommands(program: Command, io: Output, deps: ProgramDeps): void {
  const fix = program
    .command("fix")
    .description("repair what the import could not tell: provisional problems");
  fix
    .command("list")
    .description("list the provisional problems still waiting for an identity")
    .addOption(new Option("--site <site>", "only the problems of this site").choices(SITE_IDS))
    .addOption(
      new Option("--method <method>", "only the problems found by this method").choices(
        LOOKUP_METHODS,
      ),
    )
    .action(async (options: FixListOptions, command: Command) => {
      try {
        await fixListCommand(io, deps, options);
      } catch (error) {
        command.error((error as Error).message);
      }
    });
  fix
    .command("resolve")
    .description("turn a provisional problem into a real one, by hand")
    .argument("<local-id>", "the provisional problem (local:<...>)")
    .argument("<target>", "the real problem: <site>:<code>, a number like 2154B, or its URL")
    .option("--dry-run", "show what would move and write nothing")
    .action(async (local: string, target: string, options: FixResolveOptions, command: Command) => {
      try {
        await fixResolveCommand(io, deps, local, target, options);
      } catch (error) {
        command.error((error as Error).message);
      }
    });
  fix
    .command("label")
    .description("set the manual labels of a problem (they win over agent and judge tags)")
    .argument("<problem-id>", "the problem: <site>:<code>, or an older id that has an alias")
    .argument("[nodes...]", "taxonomy nodes to label as primary")
    .option("--secondary <nodes...>", "taxonomy nodes to label as secondary")
    .option("--clear", "delete the manual labels of the problem")
    .action(
      async (problem: string, nodes: string[], options: FixLabelOptions, command: Command) => {
        try {
          await fixLabelCommand(io, deps, problem, nodes, options);
        } catch (error) {
          command.error((error as Error).message);
        }
      },
    );
}
