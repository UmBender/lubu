import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Option, type Command } from "commander";
import { OVERRIDES_PATH } from "../ingest/config.ts";
import type { NewOverride } from "../ingest/overrides-edit.ts";
import {
  listPendingProblems,
  pendingTotals,
  type PendingFilter,
  type PendingProblem,
} from "../ingest/pending-problems.ts";
import { isoNow } from "../core/clock.ts";
import {
  manualResolve,
  ManualResolveError,
  type ManualResolveOptions,
  type ManualResolveReport,
  type OverridesReport,
} from "../ingest/manual-resolve.ts";
import { followAlias } from "../ingest/problem-rows.ts";
import { SITE_IDS } from "../ingest/sites.ts";
import { dataPaths, resolveDataDir } from "../store/data-dir.ts";
import { migrateToLatest, openDatabase } from "../store/db.ts";
import {
  clearManualLabels,
  labelsBySource,
  ManualLabelError,
  replaceManualLabels,
  requireProblem,
  type LabelLine,
} from "../store/manual-labels.ts";
import { loadTaxonomy } from "../taxonomy/load.ts";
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
  writeOverride?: boolean;
  /** The reason of the override entries (needs `writeOverride`). */
  reason?: string;
  /** The overrides file (needs `writeOverride`). */
  overrides?: string;
}

/** The override entries: `+` for the ones written, `=` for the ones the file already had. */
function renderOverrides(overrides: OverridesReport, dryRun: boolean): string[] {
  const added = dryRun ? `would add ${overrides.added.length}` : `${overrides.added.length} added`;
  const line = (mark: string, entry: NewOverride) =>
    `    ${mark} ${entry.path} -> ${entry.problem}`;
  return [
    `  overrides (${overrides.path}): ${added}, ${overrides.present.length} already there`,
    ...overrides.added.map((entry) => line("+", entry)),
    ...overrides.present.map((entry) => line("=", entry)),
  ];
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
    ...(report.overrides === undefined ? [] : renderOverrides(report.overrides, dryRun)),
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
  if (options.writeOverride !== true) {
    for (const [flag, value] of [
      ["--reason", options.reason],
      ["--overrides", options.overrides],
    ] as const) {
      if (value !== undefined) throw new ManualResolveError(`${flag} needs --write-override`);
    }
  }
  const dataDir = resolveDataDir(deps.env, deps.cwd);
  mkdirSync(dataDir, { recursive: true });
  const db = openDatabase(dataPaths(dataDir).db);
  try {
    await migrateToLatest(db);
    const dryRun = options.dryRun === true;
    const resolveOptions: ManualResolveOptions = { now: isoNow(deps.clock), dryRun };
    if (options.writeOverride === true) {
      resolveOptions.overrides = {
        path:
          options.overrides === undefined
            ? fileURLToPath(OVERRIDES_PATH)
            : resolve(deps.cwd, options.overrides),
      };
      if (options.reason !== undefined) resolveOptions.overrides.reason = options.reason;
    }
    const report = await manualResolve(db, local, target, resolveOptions);
    io.out(renderResolve(report, dryRun));
  } finally {
    await db.destroy();
  }
}

/** The order of the sources in the listing: the one that wins first. */
const LABEL_SOURCES_SHOWN = ["manual", "agent", "judge-tag"] as const;

export interface FixLabelOptions {
  secondary?: string[];
  clear?: boolean;
}

/** `  <role> <node> <confidence>` per label, or `  (none)`. */
function renderLabelLines(lines: readonly LabelLine[]): string[] {
  if (lines.length === 0) return ["  (none)"];
  return lines.map((line) => `  ${line.role} ${line.node} ${line.confidence}`);
}

/** `lubu fix label <problem-id> [nodes...]`: the manual labels of a problem. */
export async function fixLabelCommand(
  io: Output,
  deps: ProgramDeps,
  problem: string,
  nodes: string[],
  options: FixLabelOptions,
): Promise<void> {
  const secondary = options.secondary ?? [];
  const clear = options.clear === true;
  if (clear && (nodes.length > 0 || secondary.length > 0)) {
    throw new ManualLabelError("--clear takes no nodes: it deletes the manual labels");
  }
  const dataDir = resolveDataDir(deps.env, deps.cwd);
  mkdirSync(dataDir, { recursive: true });
  const db = openDatabase(dataPaths(dataDir).db);
  try {
    await migrateToLatest(db);
    const id = await followAlias(db, problem);
    await requireProblem(db, id);
    const before = await labelsBySource(db, id);
    if (!clear && nodes.length === 0 && secondary.length === 0) {
      io.out(
        [
          `labels of ${id}`,
          ...LABEL_SOURCES_SHOWN.flatMap((source) => [
            `${source}:`,
            ...renderLabelLines(before[source]),
          ]),
          "",
        ].join("\n"),
      );
      return;
    }
    const change = clear
      ? { added: 0, removed: await clearManualLabels(db, id) }
      : await replaceManualLabels(
          db,
          id,
          { primary: nodes, secondary },
          { taxonomy: loadTaxonomy(), now: isoNow(deps.clock) },
        );
    const after = await labelsBySource(db, id);
    io.out(
      [
        `labels of ${id}`,
        "manual before:",
        ...renderLabelLines(before.manual),
        "manual after:",
        ...renderLabelLines(after.manual),
        `${change.added} added, ${change.removed} removed`,
        "",
      ].join("\n"),
    );
  } finally {
    await db.destroy();
  }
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
    .option("--write-override", "also record the identity of its comp files in the overrides file")
    .option("--reason <text>", "the reason of the override entries (needs --write-override)")
    .option(
      "--overrides <file>",
      "overrides file for --write-override (default: data/comp-overrides.yaml)",
    )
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
