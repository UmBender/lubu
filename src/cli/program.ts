import { mkdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { Command, InvalidArgumentError, Option } from "commander";
import { z } from "zod";
import type { Clock } from "../core/clock.ts";
import type { Rng } from "../core/rng.ts";
import { importComp } from "../ingest/comp-import.ts";
import {
  IMPORT_RULES_PATH,
  loadImportRules,
  loadOverrides,
  OVERRIDES_PATH,
} from "../ingest/config.ts";
import { renderReport, renderSummary } from "../ingest/report.ts";
import {
  cachedClient,
  judgeMaxAgeMs,
  politeClient,
  type HttpGet,
  type Sleep,
} from "../judges/http.ts";
import { renderSyncReport, renderSyncSummary } from "../judges/report.ts";
import { classifyProblems, DEFAULT_CLASSIFY_MODELS } from "../agents/classify/classify.ts";
import type { Tier } from "../agents/classify/input.ts";
import { renderClassifyReport, renderClassifySummary } from "../agents/classify/report.ts";
import { DEFAULT_ESTIMATE_MODEL, estimateDifficulties } from "../agents/difficulty/estimate.ts";
import { runPilot } from "../agents/difficulty/pilot.ts";
import {
  renderEstimateReport,
  renderEstimateSummary,
  renderPilotReport,
} from "../agents/difficulty/report.ts";
import { fetchStatement } from "../judges/statements.ts";
import type { ProgramBench } from "../agents/eval/programs.ts";
import type { LocalVerifier } from "../agents/eval/verify.ts";
import type { AgentRunner } from "../agents/runner.ts";
import { gemproCredentials } from "../judges/gempro.ts";
import { SOURCES, syncJudges, type Handles, type SourceId } from "../judges/sync.ts";
import {
  contestStartCommand,
  contestStopCommand,
  logCommand,
  submitCommand,
  type ContestStartOptions,
  type LogOptions,
  type SubmitOptions,
} from "./capture.ts";
import { commitCommand, compPath, type CommitOptions } from "./commit.ts";
import { evalCommand, type EvalCliOptions } from "./eval.ts";
import { registerFixCommands } from "./fix.ts";
import {
  DEFAULT_LISTEN_PORT,
  listenCommand,
  type CompanionListener,
  type ListenOptions,
} from "./listen.ts";
import { attachCommandHelp, registerHelpCommand } from "./help.ts";
import { notesCommand, notesForReport, type NotesOptions } from "./notes.ts";
import { registerReviewCommand } from "./review.ts";
import { registerVaultCommands } from "./vault.ts";
import { exportNoteBlocks } from "../notes/block.ts";
import { exportNewProposal, syncExistingProposals } from "../notes/proposals.ts";
import { formatNotesWarning } from "../notes/vault.ts";
import {
  loadUserConfig,
  notesDir,
  resolveNotesBlockConfig,
  type UserConfig,
} from "../store/config.ts";
import type { Taxonomy } from "../taxonomy/types.ts";
import { dataPaths, resolveDataDir, type Env } from "../store/data-dir.ts";
import { migrateToLatest, openDatabase } from "../store/db.ts";
import { loadTaxonomy } from "../taxonomy/load.ts";
import { DIMENSIONS, renderTree, type Dimension } from "../taxonomy/taxonomy.ts";
import { computeSkills } from "../skills/model.ts";
import { computePitfalls, recurringPitfalls, renderPitfalls } from "../skills/pitfalls.ts";
import { renderSkills } from "../skills/render.ts";
import { generatePlan } from "../plan/plan.ts";
import { renderGeneratedPlan, renderPendingPlan, renderSkippedItem } from "../plan/render.ts";
import {
  loadPendingPlan,
  reconcilePlanCompletions,
  saveNewPlan,
  skipPlanItem,
} from "../plan/store.ts";
import { resolvePlanSettings } from "../plan/types.ts";

const PackageJson = z.object({ version: z.string().min(1) });

/** The version in package.json (two levels up from src/cli/ and dist/cli/). */
export function packageVersion(): string {
  const raw: unknown = JSON.parse(
    readFileSync(new URL("../../package.json", import.meta.url), "utf8"),
  );
  return PackageJson.parse(raw).version;
}

/** Where the program writes; tests capture it instead of the real stdout. */
export interface Output {
  out(text: string): void;
  err(text: string): void;
}

/** Time, environment, working folder and network, wired by main.ts and pinned by tests. */
export interface ProgramDeps {
  clock: Clock;
  env: Env;
  cwd: string;
  /** The raw GET of the judge clients (fetch in main.ts, fixtures in tests). */
  judgeGet: HttpGet;
  sleep: Sleep;
  /** The agent runner (agy in main.ts, a fake in tests). */
  runner: AgentRunner;
  /** Optional Claude Code runner (`claude -p`), wired in main.ts. */
  claudeRunner?: AgentRunner;
  /** Compiles and runs attempts in the sandbox (g++ and bwrap in main.ts). */
  verifier?: LocalVerifier;
  /** Runs the programs of `lubu eval --stress` and picks their seeds. */
  stress?: { bench: ProgramBench; rng: Rng };
  /** Asks the person at the terminal; absent when there is no terminal. */
  ask?: (question: string) => Promise<string>;
  /** Local HTTP listener for Competitive Companion (main.ts wires node:http). */
  listenCompanion?: CompanionListener;
}

export interface ImportCompOptions {
  path?: string;
  ref: string;
  report?: boolean;
  rules?: string;
  overrides?: string;
}

/** `lubu import comp`: imports ~/comp into the data folder and prints the report. */
export async function importCompCommand(
  io: Output,
  deps: ProgramDeps,
  options: ImportCompOptions,
): Promise<void> {
  const { env, cwd, clock } = deps;
  // The rules first, so a bad file fails before git runs.
  const rules = loadImportRules(
    options.rules === undefined ? IMPORT_RULES_PATH : resolve(cwd, options.rules),
  );
  const overrides = loadOverrides(
    options.overrides === undefined ? OVERRIDES_PATH : resolve(cwd, options.overrides),
  );
  const repo = compPath(env, cwd, options.path);
  const dataDir = resolveDataDir(env, cwd);
  mkdirSync(dataDir, { recursive: true });
  const db = openDatabase(dataPaths(dataDir).db);
  try {
    await migrateToLatest(db);
    const report = await importComp({
      repo,
      ref: options.ref,
      env,
      rules,
      overrides,
      db,
      dataDir,
      clock,
    });
    io.out(`${options.report === true ? renderReport(report) : renderSummary(report)}\n`);
  } finally {
    await db.destroy();
  }
}

export interface SyncJudgesOptions {
  only?: SourceId[];
  cfHandle?: string;
  atcoderHandle?: string;
  refresh?: boolean;
  report?: boolean;
}

/** `lubu sync judges`: judge metadata, provisional problems, my submissions and tags. */
export async function syncJudgesCommand(
  io: Output,
  deps: ProgramDeps,
  options: SyncJudgesOptions,
): Promise<void> {
  const { env, cwd, clock } = deps;
  const dataDir = resolveDataDir(env, cwd);
  const config = loadUserConfig(dataDir);
  const handles: Handles = {};
  const codeforces = options.cfHandle ?? config.handles.codeforces;
  const atcoder = options.atcoderHandle ?? config.handles.atcoder;
  if (codeforces !== undefined) handles.codeforces = codeforces;
  if (atcoder !== undefined) handles.atcoder = atcoder;
  const taxonomy = loadTaxonomy();
  mkdirSync(dataDir, { recursive: true });
  const http = cachedClient(politeClient({ get: deps.judgeGet, clock, sleep: deps.sleep }), {
    dir: dataPaths(dataDir).cache,
    clock,
    maxAgeMs: judgeMaxAgeMs,
    refresh: options.refresh === true,
  });
  const db = openDatabase(dataPaths(dataDir).db);
  try {
    await migrateToLatest(db);
    const report = await syncJudges({
      db,
      http,
      clock,
      taxonomy,
      handles,
      gempro: gemproCredentials(env),
      captureSince: config.capture_since ?? null,
      benchmarkConfig: config.benchmarks,
      sources: options.only ?? SOURCES,
    });
    io.out(options.report === true ? renderSyncReport(report) : renderSyncSummary(report));
  } finally {
    await db.destroy();
  }
}

/** "cses,atcoder" → the source ids, rejecting unknown ones. */
export function parseSources(value: string): SourceId[] {
  const wanted = value
    .split(",")
    .map((s) => s.trim())
    .filter((s) => s !== "");
  const known: readonly string[] = SOURCES;
  const unknown = wanted.filter((s) => !known.includes(s));
  if (unknown.length > 0 || wanted.length === 0) {
    throw new InvalidArgumentError(
      `unknown source ${unknown.join(", ") || "(none)"}; use ${SOURCES.join(", ")}`,
    );
  }
  return SOURCES.filter((s) => wanted.includes(s));
}

export interface ClassifyCommandOptions {
  only?: string[];
  limit?: number;
  dryRun?: boolean;
  force?: boolean;
  model?: string;
  tier?: Tier;
  report?: boolean;
}

/** `lubu classify`: taxonomy labels for every problem, by agent (ADR-T08-1). */
export async function classifyCommand(
  io: Output,
  deps: ProgramDeps,
  options: ClassifyCommandOptions,
): Promise<void> {
  if (options.model !== undefined && options.tier === undefined) {
    throw new Error("--model needs --tier (simple or strong)");
  }
  const { env, cwd, clock } = deps;
  const dataDir = resolveDataDir(env, cwd);
  const config = loadUserConfig(dataDir);
  const models = {
    simple: config.agents?.classify?.simple ?? DEFAULT_CLASSIFY_MODELS.simple,
    strong: config.agents?.classify?.strong ?? DEFAULT_CLASSIFY_MODELS.strong,
  };
  if (options.tier !== undefined && options.model !== undefined)
    models[options.tier] = options.model;
  const taxonomy = loadTaxonomy();
  mkdirSync(dataDir, { recursive: true });
  // Statements are read without the disk cache: they are never stored (ADR-0003).
  const http = politeClient({ get: deps.judgeGet, clock, sleep: deps.sleep });
  const db = openDatabase(dataPaths(dataDir).db);
  try {
    await migrateToLatest(db);
    const report = await classifyProblems({
      db,
      dataDir,
      taxonomy,
      runner: deps.runner,
      clock,
      models,
      statement: (c) =>
        fetchStatement(http, { site: c.site, code: c.problemCode, url: c.url }).catch(() => null),
      ...(options.only === undefined ? {} : { only: options.only }),
      ...(options.limit === undefined ? {} : { limit: options.limit }),
      ...(options.tier === undefined ? {} : { tier: options.tier }),
      force: options.force === true,
      dryRun: options.dryRun === true,
    });
    io.out(options.report === true ? renderClassifyReport(report) : renderClassifySummary(report));
  } finally {
    await db.destroy();
  }
}

export interface SkillsCommandOptions {
  dimension: "subject" | "idea" | "pitfall";
  minEvidence: number;
  dryRun?: boolean;
  report?: boolean;
}

/** `lubu skills`: the skill estimate of every taxonomy node (ADR-T09-1). */
export async function skillsCommand(
  io: Output,
  deps: ProgramDeps,
  options: SkillsCommandOptions,
): Promise<void> {
  const dataDir = resolveDataDir(deps.env, deps.cwd);
  const taxonomy = loadTaxonomy();
  mkdirSync(dataDir, { recursive: true });
  const db = openDatabase(dataPaths(dataDir).db);
  try {
    await migrateToLatest(db);
    if (options.dimension === "pitfall") {
      // Recurring pitfalls are a frequency, not a rating: no estimate, no snapshot (ADR-T07e-1).
      const pitfalls = await computePitfalls({ db, taxonomy, clock: deps.clock });
      io.out(renderPitfalls(pitfalls, { minEvidence: options.minEvidence }));
      return;
    }
    const dryRun = options.dryRun === true;
    const config = loadUserConfig(dataDir);
    const notes = notesForReport(io, deps, config, dataDir, taxonomy);
    const report = await computeSkills({ db, taxonomy, clock: deps.clock, dryRun });
    io.out(
      renderSkills(report, taxonomy, {
        dimension: options.dimension,
        minEvidence: options.minEvidence,
        report: options.report === true,
        notes,
      }),
    );
    io.out(
      dryRun ? "dry run: nothing was written\n" : `snapshot: ${report.saved} estimates saved\n`,
    );
    const blockConfig = resolveNotesBlockConfig(config);
    if (!dryRun && notes !== undefined && blockConfig.auto) {
      const vault = notesDir(config, deps.env, dataDir) as string;
      try {
        const result = await exportNoteBlocks({
          db,
          vault,
          taxonomy,
          problemLimit: blockConfig.problems,
        });
        for (const r of result.refused) {
          io.err(`warning: notes: refused ${r.path}: ${r.reason}\n`);
        }
      } catch (error) {
        io.err(
          `warning: could not update vault notes: ${(error as Error).message}; run lubu vault export --notes\n`,
        );
      }
    }
  } finally {
    await db.destroy();
  }
}

export interface PlanCommandOptions {
  new?: boolean;
  skip?: number;
  dryRun?: boolean;
  report?: boolean;
}

/** Syncs proposal notes in the vault; a write failure warns without failing the command. */
async function syncPlanProposals(
  io: Output,
  deps: ProgramDeps,
  config: UserConfig,
  dataDir: string,
  db: ReturnType<typeof openDatabase>,
  taxonomy: Taxonomy,
  newItemIds?: readonly number[],
): Promise<void> {
  const dir = notesDir(config, deps.env, dataDir);
  if (dir === null) return;
  try {
    const result =
      newItemIds === undefined
        ? await syncExistingProposals({ db, vault: dir, taxonomy })
        : await exportNewProposal({ db, vault: dir, taxonomy, itemIds: newItemIds });
    for (const warning of result.warnings) io.err(`${formatNotesWarning(warning)}\n`);
  } catch (error) {
    io.err(
      `warning: could not write proposal notes (${(error as Error).message}); run lubu vault export --proposals\n`,
    );
  }
}

/** `lubu plan`: deterministic study plan from the skill model (ADR-T10-1). */
export async function planCommand(
  io: Output,
  deps: ProgramDeps,
  options: PlanCommandOptions,
): Promise<void> {
  if (options.skip !== undefined && (options.new === true || options.dryRun === true)) {
    throw new Error("--skip cannot be used with --new or --dry-run");
  }
  const dataDir = resolveDataDir(deps.env, deps.cwd);
  const config = loadUserConfig(dataDir);
  const settings = resolvePlanSettings(config.plan);
  const taxonomy = loadTaxonomy();
  mkdirSync(dataDir, { recursive: true });
  const db = openDatabase(dataPaths(dataDir).db);
  try {
    await migrateToLatest(db);
    // A warning footer only: it never changes which items are picked (ADR-T07e-1).
    const recurring = async () =>
      recurringPitfalls((await computePitfalls({ db, taxonomy, clock: deps.clock })).stats);
    if (options.skip !== undefined) {
      await reconcilePlanCompletions(db);
      const skipped = await skipPlanItem(db, options.skip);
      await syncPlanProposals(io, deps, config, dataDir, db, taxonomy);
      io.out(renderSkippedItem(skipped));
      return;
    }
    // Only weak-topic items show a note; the items never depend on it (ADR-T25-1).
    const notes = notesForReport(io, deps, config, dataDir, taxonomy);
    if (options.dryRun === true) {
      const generation = await generatePlan({ db, taxonomy, clock: deps.clock, settings });
      io.out(
        renderGeneratedPlan({
          generation,
          dryRun: true,
          report: options.report === true,
          pitfalls: await recurring(),
          notes,
        }),
      );
      return;
    }
    if (options.new === true) {
      const completed = await reconcilePlanCompletions(db);
      const generation = await generatePlan({ db, taxonomy, clock: deps.clock, settings });
      const saved = await saveNewPlan(db, generation.items, deps.clock);
      await syncPlanProposals(
        io,
        deps,
        config,
        dataDir,
        db,
        taxonomy,
        saved.items.map((item) => item.id),
      );
      io.out(
        renderGeneratedPlan({
          generation,
          savedItems: saved.items,
          completed,
          expired: saved.expired,
          dryRun: false,
          report: options.report === true,
          pitfalls: await recurring(),
          notes,
        }),
      );
      return;
    }
    const completed = await reconcilePlanCompletions(db);
    await syncPlanProposals(io, deps, config, dataDir, db, taxonomy);
    const pending = await loadPendingPlan(db);
    const counts =
      options.report === true
        ? (await generatePlan({ db, taxonomy, clock: deps.clock, settings })).counts
        : undefined;
    io.out(
      renderPendingPlan({
        completed,
        pending,
        pitfalls: await recurring(),
        notes,
        ...(counts === undefined ? {} : { counts }),
      }),
    );
  } finally {
    await db.destroy();
  }
}

/** A positive whole number for --limit. */
export function parseLimit(value: string): number {
  if (!/^\d+$/.test(value) || Number(value) < 1) {
    throw new InvalidArgumentError("must be a whole number of at least 1");
  }
  return Number(value);
}

export interface EstimateCommandOptions {
  only?: string[];
  limit?: number;
  dryRun?: boolean;
  force?: boolean;
  pilot?: number;
  report?: boolean;
}

/** `lubu estimate`: CF-scale difficulty estimates for unrated problems (ADR-T13-1). */
export async function estimateCommand(
  io: Output,
  deps: ProgramDeps,
  options: EstimateCommandOptions,
): Promise<void> {
  const { env, cwd, clock } = deps;
  const dataDir = resolveDataDir(env, cwd);
  const config = loadUserConfig(dataDir);
  const cfgEst = config.agents?.estimate;
  const model = typeof cfgEst === "string" ? cfgEst : (cfgEst?.model ?? DEFAULT_ESTIMATE_MODEL);
  const taxonomy = loadTaxonomy();
  mkdirSync(dataDir, { recursive: true });
  const db = openDatabase(dataPaths(dataDir).db);
  try {
    await migrateToLatest(db);
    if (options.pilot !== undefined) {
      const report = await runPilot({
        db,
        dataDir,
        taxonomy,
        runner: deps.runner,
        clock,
        model,
        count: options.pilot,
        ...(options.only === undefined ? {} : { only: options.only }),
      });
      io.out(renderPilotReport(report, options.report === true));
      return;
    }
    // Statements are read without the disk cache: they are never stored (ADR-0003).
    const http = politeClient({ get: deps.judgeGet, clock, sleep: deps.sleep });
    const report = await estimateDifficulties({
      db,
      dataDir,
      taxonomy,
      runner: deps.runner,
      clock,
      model,
      statement: (c) =>
        fetchStatement(http, { site: c.site, code: c.problemCode, url: c.url }).catch(() => null),
      ...(options.only === undefined ? {} : { only: options.only }),
      ...(options.limit === undefined ? {} : { limit: options.limit }),
      force: options.force === true,
      dryRun: options.dryRun === true,
    });
    io.out(options.report === true ? renderEstimateReport(report) : renderEstimateSummary(report));
  } finally {
    await db.destroy();
  }
}

/** Gathers the values of a repeatable option. */
function collect(value: string, previous: string[] | undefined): string[] {
  return [...(previous ?? []), value];
}

/** The `lubu` command tree. Commands are added here as tasks land. */
export function buildProgram(io: Output, deps: ProgramDeps): Command {
  const program = new Command("lubu")
    .description("Local competitive programming tutor")
    .version(packageVersion(), "-v, --version", "print the lubu version")
    .configureOutput({ writeOut: (text) => io.out(text), writeErr: (text) => io.err(text) })
    .exitOverride();

  program
    .command("taxonomy")
    .description("print the topic taxonomy as a tree")
    .addOption(
      new Option("-d, --dimension <dimension>", "which dimension to print")
        .choices(DIMENSIONS)
        .default("subject"),
    )
    // Output and exitOverride are inherited from the parent command.
    .action((options: { dimension: Dimension }) => {
      io.out(renderTree(loadTaxonomy(), options.dimension));
    });

  const importCmd = program.command("import").description("import past solutions and attempts");
  importCmd
    .command("comp")
    .description("import the solutions of the ~/comp git repository (reads only the git history)")
    .option("-p, --path <dir>", "the comp repository (default: ~/comp)")
    .option("--ref <ref>", "the git ref to read", "HEAD")
    .option("-r, --report", "list excluded files and ambiguous folders")
    .option("--rules <file>", "import rules (default: data/comp-import.yaml)")
    .option("--overrides <file>", "overrides (default: data/comp-overrides.yaml)")
    .action(async (options: ImportCompOptions, command: Command) => {
      try {
        await importCompCommand(io, deps, options);
      } catch (error) {
        // Everything the import throws is an Error (ours, node's, git's).
        command.error((error as Error).message);
      }
    });

  program
    .command("commit")
    .description("commit the new solutions of ~/comp with a standard message, one unit at a time")
    .argument("[folders...]", "units or folders of the repository (default: everything pending)")
    .option("-p, --path <dir>", "the comp repository (default: ~/comp)")
    .option("--site <site>", "the judge or site")
    .option("--name <name>", "the contest, question or list item (one unit)")
    .option("--list <name>", "the list of a list item (one unit)")
    .option("--contest <id>", "the judge contest id (one unit)")
    .option("--virtual", "mark the contest as virtual (one unit)")
    .option("--except <file>", "leave a file out (repeatable, one unit)", collect)
    .option("--problem <file=id>", "the problem id of a file (repeatable, one unit)", collect)
    .option("--link <url>", "link of the problem or contest (one unit)")
    .option("--date <YYYY-MM-DD>", "when it was solved (default: today)")
    .option("--dry-run", "show the messages and files and write nothing")
    .option("-y, --yes", "ask nothing; fail when something is missing")
    .action(async (folders: string[], options: CommitOptions, command: Command) => {
      try {
        await commitCommand(io, deps, folders, options);
      } catch (error) {
        command.error((error as Error).message);
      }
    });

  program
    .command("eval")
    .description("evaluate a stored attempt and its writeup with Socratic feedback")
    .argument("<target>", "attempt id, problem id (<site>:<code>), or solution file path")
    .option("--writeup <file>", "explicit writeup.md path (default: unit writeup.md in ~/comp)")
    .option("--agent <agy|claude>", "agent runner to use (default: config.yaml or agy)")
    .option("--model <id>", "model id (default: gemini-4-neon-high for agy, opus for claude)")
    .option("--effort <low|medium|high>", "reasoning effort (default: high)")
    .option("-p, --path <dir>", "the comp repository (default: ~/comp)")
    .option("--dry-run", "build the prompt without calling the agent or writing to the database")
    .option("--force", "ignore cached evaluation")
    .option("--hint <1|2|3>", "ask for a Socratic hint of this level instead of the evaluation")
    .option("--no-verify", "do not compile and run the code locally before calling the agent")
    .option("--stress", "look for a small counterexample of a WA, RE or TLE attempt")
    .action(async (target: string, options: EvalCliOptions, command: Command) => {
      try {
        await evalCommand(io, deps, target, options);
      } catch (error) {
        command.error((error as Error).message);
      }
    });

  program
    .command("listen")
    .description("listen on 127.0.0.1 for Competitive Companion and save samples into ~/comp")
    .option("--port <n>", `local port (default: ${DEFAULT_LISTEN_PORT})`)
    .option("-p, --path <dir>", "the comp repository (default: ~/comp)")
    .option("--once", "stop after the first problem or batch arrives")
    .option("--question", "save every problem as a standalone question in questions/<slug>/")
    .action(async (options: ListenOptions, command: Command) => {
      try {
        await listenCommand(io, deps, options);
      } catch (error) {
        command.error((error as Error).message);
      }
    });

  program
    .command("submit")
    .description("record one submission with its code (AC WA TLE MLE RE CE PE UNKNOWN)")
    .argument("<file>", "the solution that was sent")
    .argument("<verdict>", "what the judge said")
    .option("--problem <problem>", "<site>:<code>, a URL or a letter of the open contest")
    .option("-p, --path <dir>", "the comp repository (default: ~/comp)")
    .option("-t, --test <n>", "the failed test")
    .option("--time <time>", "run time (46, 46ms, 1.5s)")
    .option("--memory <memory>", "memory (256, 256kb, 64mb)")
    .option("--msg <text>", "what the judge or compiler said")
    .option("--note <text>", "one line of my own")
    .option("--submission <id>", "the judge's submission id or its URL")
    .action(async (file: string, verdict: string, options: SubmitOptions, command: Command) => {
      try {
        await submitCommand(io, deps, file, verdict, options);
      } catch (error) {
        command.error((error as Error).message);
      }
    });

  const contestCmd = program.command("contest").description("the contest being done");
  contestCmd
    .command("start")
    .description("open a participation: the submits until stop belong to it")
    .argument("<contest>", "<site>:<code>, a Codeforces number, a URL or a name")
    .option("--virtual", "a virtual participation")
    .option("--site <site>", "the site of a contest given by name")
    .action(async (contest: string, options: ContestStartOptions, command: Command) => {
      try {
        await contestStartCommand(io, deps, contest, options);
      } catch (error) {
        command.error((error as Error).message);
      }
    });
  contestCmd
    .command("stop")
    .description("close the open contest")
    .action(async (_options: unknown, command: Command) => {
      try {
        await contestStopCommand(io, deps);
      } catch (error) {
        command.error((error as Error).message);
      }
    });

  program
    .command("log")
    .description("my recent attempts, newest first")
    .option("-n, --limit <n>", "how many", parseLimit, 20)
    .option("--problem <id>", "of one problem")
    .action(async (options: LogOptions, command: Command) => {
      try {
        await logCommand(io, deps, options);
      } catch (error) {
        command.error((error as Error).message);
      }
    });

  const syncCmd = program.command("sync").description("bring data in from the judges");
  syncCmd
    .command("gempro")
    .description("the gempro source alone (same as sync judges --only gempro)")
    .option("--refresh", "ignore the cache")
    .option("-r, --report", "list the provisional problems left unresolved")
    .action(async (options: SyncJudgesOptions, command: Command) => {
      try {
        await syncJudgesCommand(io, deps, { ...options, only: ["gempro"] });
      } catch (error) {
        command.error((error as Error).message);
      }
    });
  syncCmd
    .command("judges")
    .description("judge metadata, provisional problems, my old submissions and judge tags")
    .option("--only <sources>", `comma-separated sources (${SOURCES.join(", ")})`, parseSources)
    .option("--cf-handle <handle>", "Codeforces handle (default: config.yaml)")
    .option("--atcoder-handle <handle>", "AtCoder handle (default: config.yaml)")
    .option("--refresh", "ignore the cache")
    .option("-r, --report", "list the provisional problems left unresolved")
    .action(async (options: SyncJudgesOptions, command: Command) => {
      try {
        await syncJudgesCommand(io, deps, options);
      } catch (error) {
        command.error((error as Error).message);
      }
    });

  program
    .command("classify")
    .description("label every problem with the taxonomy, by agent (agy)")
    .option("--only <sites>", "comma-separated sites", (v: string) => v.split(",").filter(Boolean))
    .option("--limit <n>", "classify at most n problems", parseLimit)
    .option("--dry-run", "ask the agent but write nothing")
    .option("--force", "ignore the cache")
    .addOption(
      new Option("--tier <tier>", "send every problem to this tier").choices(["simple", "strong"]),
    )
    .option("--model <id>", "the model of the --tier (default: config.yaml)")
    .option("-r, --report", "list every problem with its labels or why it has none")
    .action(async (options: ClassifyCommandOptions, command: Command) => {
      try {
        await classifyCommand(io, deps, options);
      } catch (error) {
        command.error((error as Error).message);
      }
    });

  program
    .command("skills")
    .description("estimate my skill in every taxonomy node, on the Codeforces rating scale")
    .addOption(
      new Option("-d, --dimension <dimension>", "which dimension to print")
        .choices(["subject", "idea", "pitfall"])
        .default("subject"),
    )
    .option(
      "--min-evidence <n>",
      "hide nodes with fewer problems (pitfalls: fewer evaluated attempts)",
      parseLimit,
      1,
    )
    .option("--dry-run", "compute and print but save no snapshot")
    .option("-r, --report", "add the CSES difficulty fit and its sections")
    .action(async (options: SkillsCommandOptions, command: Command) => {
      try {
        await skillsCommand(io, deps, options);
      } catch (error) {
        command.error((error as Error).message);
      }
    });

  program
    .command("plan")
    .description("show or generate a deterministic study plan from the skill model")
    .option("--new", "expire pending items and generate a new plan")
    .option("--skip <id>", "mark a pending plan item as skipped", parseLimit)
    .option("--dry-run", "generate and print without writing to the database")
    .option("-r, --report", "show candidate counts per item type")
    .action(async (options: PlanCommandOptions, command: Command) => {
      try {
        await planCommand(io, deps, options);
      } catch (error) {
        command.error((error as Error).message);
      }
    });

  program
    .command("estimate")
    .description("estimate CF-scale difficulty for unrated problems, by agent (agy)")
    .option("--only <sites>", "comma-separated sites", (v: string) => v.split(",").filter(Boolean))
    .option("--limit <n>", "estimate at most n problems", parseLimit)
    .option("--dry-run", "ask the agent but write nothing")
    .option("--force", "ignore the cache")
    .option("--pilot <n>", "run a blind pilot on n solved CF/AtCoder problems", parseLimit)
    .option("-r, --report", "list every problem or the pilot's worst misses")
    .action(async (options: EstimateCommandOptions, command: Command) => {
      try {
        await estimateCommand(io, deps, options);
      } catch (error) {
        command.error((error as Error).message);
      }
    });

  program
    .command("notes")
    .description("list the vault notes of each taxonomy node (only reads the vault)")
    .option("--missing", "list nodes with evidence in the skill model and no note")
    .addOption(
      new Option("-d, --dimension <dimension>", "which dimension to list")
        .choices(DIMENSIONS)
        .default("subject"),
    )
    .option("--min-evidence <n>", "with --missing, hide nodes with fewer problems", parseLimit, 1)
    .action(async (options: NotesOptions, command: Command) => {
      try {
        await notesCommand(io, deps, options);
      } catch (error) {
        command.error((error as Error).message);
      }
    });

  registerVaultCommands(program, io, deps);
  registerFixCommands(program, io, deps);
  registerReviewCommand(program, io, deps);

  registerHelpCommand(program, io);
  attachCommandHelp(program);

  return program;
}
