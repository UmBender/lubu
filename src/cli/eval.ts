import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { join, posix, relative, resolve } from "node:path";
import type { Kysely } from "kysely";
import {
  DEFAULT_EVAL_AGY_MODEL,
  DEFAULT_EVAL_CLAUDE_MODEL,
  DEFAULT_EVAL_EFFORT,
  evaluateAttempt,
} from "../agents/eval/evaluate.ts";
import { hintAttempt, type HintPrevious } from "../agents/eval/hint.ts";
import type { HintLevel, HintResult } from "../agents/eval/hint-schema.ts";
import { formatContestTiming, type ContestTiming } from "../agents/eval/input.ts";
import { readSamples } from "../agents/eval/samples.ts";
import type { EvalAnswer } from "../agents/eval/schema.ts";
import { stressAttempt, type StressOptions } from "../agents/eval/stress.ts";
import type { StressResult } from "../agents/eval/stress-schema.ts";
import type { CheckedVerification, Verification } from "../agents/eval/verify.ts";
import type { AgentRunner, Effort } from "../agents/runner.ts";
import { classifyPath } from "../ingest/layout.ts";
import { politeClient } from "../judges/http.ts";
import { fetchStatement } from "../judges/statements.ts";
import { exportAllAnalyses } from "../notes/analyses.ts";
import { formatNotesWarning } from "../notes/vault.ts";
import { loadUserConfig, notesDir, type UserConfig } from "../store/config.ts";
import { dataPaths, resolveDataDir } from "../store/data-dir.ts";
import { migrateToLatest, openDatabase } from "../store/db.ts";
import type { Database } from "../store/schema.ts";
import { loadTaxonomy } from "../taxonomy/load.ts";
import { compPath } from "./commit.ts";
import type { Output, ProgramDeps } from "./program.ts";

// `lubu eval`: static attempt evaluation with socratic feedback (T07a, ADR-T07a-1).

export interface EvalCliOptions {
  writeup?: string;
  agent?: string;
  model?: string;
  effort?: string;
  path?: string;
  dryRun?: boolean;
  force?: boolean;
  hint?: string;
  /** False with `--no-verify`. */
  verify?: boolean;
  stress?: boolean;
}

const VALID_AGENTS = new Set(["agy", "claude"]);
const VALID_EFFORTS = new Set(["low", "medium", "high"]);

function renderEvaluation(
  problemId: string,
  attemptId: number,
  status: "evaluated" | "cached",
  result: EvalAnswer,
  contestTiming: ContestTiming | null,
): string {
  const lines: string[] = [
    `${problemId} (attempt #${attemptId}, ${status})`,
    ...(contestTiming === null ? [] : [formatContestTiming(contestTiming)]),
    `Summary: ${result.summary}`,
    `Complexity: time ${result.time_complexity}, space ${result.space_complexity}`,
  ];
  if (result.bottlenecks.length > 0) {
    lines.push("Bottlenecks:");
    for (const b of result.bottlenecks) lines.push(`  - ${b}`);
  }
  if (result.pitfalls.length > 0) {
    lines.push("Pitfalls:");
    for (const p of result.pitfalls) lines.push(`  - ${p.node_id}: ${p.evidence}`);
  }
  if (result.writeup_review !== null) {
    lines.push("Writeup review:");
    for (const g of result.writeup_review.logical_gaps) lines.push(`  - [gap] ${g}`);
    for (const u of result.writeup_review.unclear_points) lines.push(`  - [unclear] ${u}`);
  }
  lines.push("Socratic questions:");
  for (const q of result.socratic_questions) lines.push(`  - ${q}`);
  return `${lines.join("\n")}\n`;
}

const indented = (text: string) => text.split("\n").map((line) => `    ${line}`);

function renderVerification(report: CheckedVerification): string {
  const lines = [`Local check (${report.compiler}, address and undefined sanitizers):`];
  if (report.status === "compile-error") {
    lines.push("  does not compile:", ...indented(report.detail));
  } else {
    if (report.warnings !== null) {
      lines.push("  compiled with warnings:", ...indented(report.warnings));
    }
    if (report.samples.length === 0) {
      lines.push("  compiled; no samples in the unit folder, nothing was run");
    }
    for (const sample of report.samples) {
      lines.push(`  sample ${sample.name}: ${sample.status} (${sample.timeMs} ms)`);
      if (sample.detail !== null) lines.push(...indented(sample.detail));
    }
  }
  return `${lines.join("\n")}\n`;
}

/** Prints the local check, or warns why there was none (`--no-verify` is silent). */
function reportVerification(io: Output, report: Verification | null): void {
  if (report === null) return;
  if (report.status !== "skipped") io.out(renderVerification(report));
  else if (report.reason !== "disabled") {
    io.err(`warning: local check skipped: ${report.detail}\n`);
  }
}

async function resolveAttemptTarget(
  db: Kysely<Database>,
  target: string,
  repo: string,
  cwd: string,
): Promise<{ id: number; sourceRef: string | null }> {
  if (/^\d+$/.test(target)) {
    const id = Number(target);
    const row = await db
      .selectFrom("attempt")
      .select(["id", "source_ref"])
      .where("id", "=", id)
      .executeTakeFirst();
    if (row === undefined) throw new Error(`no attempt with id ${id}`);
    return { id: row.id, sourceRef: row.source_ref };
  }
  if (target.includes(":")) {
    const row = await db
      .selectFrom("attempt")
      .select(["id", "source_ref"])
      .where("problem_id", "=", target)
      .where("code_path", "is not", null)
      .orderBy("id", "desc")
      .executeTakeFirst();
    if (row === undefined) throw new Error(`no attempt with stored code for problem ${target}`);
    return { id: row.id, sourceRef: row.source_ref };
  }
  const normalized = posix.normalize(target);
  const rel = relative(repo, resolve(cwd, target)).split("\\").join("/");
  const candidates = [...new Set([normalized, rel])];
  const row = await db
    .selectFrom("attempt")
    .select(["id", "source_ref"])
    .where("source_ref", "in", candidates)
    .where("code_path", "is not", null)
    .orderBy("id", "desc")
    .executeTakeFirst();
  if (row === undefined) throw new Error(`no attempt with stored code for ${target}`);
  return { id: row.id, sourceRef: row.source_ref };
}

function loadWriteup(
  explicit: string | undefined,
  sourceRef: string | null,
  repo: string,
  cwd: string,
): string | null {
  if (explicit !== undefined) return readFileSync(resolve(cwd, explicit), "utf8");
  if (sourceRef === null) return null;
  const layout = classifyPath(sourceRef);
  if (layout === null) return null;
  const candidate = join(repo, layout.unit, "writeup.md");
  return existsSync(candidate) ? readFileSync(candidate, "utf8") : null;
}

function parseHintLevel(raw: string): HintLevel {
  if (raw !== "1" && raw !== "2" && raw !== "3") {
    throw new Error(`--hint ${raw}: must be 1, 2 or 3`);
  }
  return Number(raw) as HintLevel;
}

function renderHint(problemId: string, attemptId: number, status: string, r: HintResult): string {
  return [
    `${problemId} (attempt #${attemptId}, hint level ${r.level}, ${status})`,
    `Hint: ${r.hint}`,
    `Question: ${r.follow_up_question}`,
    "",
  ].join("\n");
}

/** What the expected output of a counterexample rests on. */
function expectedSource(result: StressResult): string {
  if ("input" in result.proposal) {
    return "The expected output is what the agent says, not checked by any program.";
  }
  const checked =
    result.samples_checked === 0
      ? "which was not checked against any sample"
      : `which agreed with ${result.samples_checked} sample(s)`;
  return `The input and the expected output come from the agent's generator and brute force, ${checked}.`;
}

function renderStress(
  problemId: string,
  attemptId: number,
  status: "evaluated" | "cached" | "unfinished",
  result: StressResult,
): string {
  const lines = [`${problemId} (attempt #${attemptId}, stress test, ${status})`];
  const direct = "input" in result.proposal;
  const found = result.counterexample;
  if (found === null) {
    lines.push(
      direct
        ? "No counterexample: your solution did not fail on the input given by the agent."
        : `No counterexample in ${result.tests} case(s).`,
    );
    if (result.stopped === "time") lines.push("It stopped at the total time limit.");
  } else {
    lines.push(
      direct
        ? `Counterexample: ${found.failure} on the input given by the agent`
        : `Counterexample: ${found.failure} on case ${result.tests} (size ${found.size}, seed ${found.seed})`,
      "Input:",
      ...indented(found.input.trimEnd()),
      result.unique_output ? "Expected output:" : "One valid output:",
      ...indented(found.expected.trimEnd()),
      "Your output:",
      ...indented(found.actual.trimEnd()),
      "Detail:",
      ...indented(found.detail),
      expectedSource(result),
    );
  }
  if (!result.unique_output) {
    lines.push("The problem accepts several answers: only RE and TLE count as failures here.");
  }
  if (result.socratic_questions.length > 0) lines.push("Socratic questions:");
  for (const q of result.socratic_questions) lines.push(`  - ${q}`);
  return `${lines.join("\n")}\n`;
}

/** Writes the problem analysis to the vault when `notes:` is set; never fails `lubu eval`. */
async function tryExportAnalysis(
  io: Output,
  deps: ProgramDeps,
  db: Kysely<Database>,
  dataDir: string,
  config: UserConfig,
  problemId: string,
): Promise<void> {
  const vault = notesDir(config, deps.env, dataDir);
  if (vault === null) return;
  try {
    const result = await exportAllAnalyses({
      db,
      vault,
      taxonomy: loadTaxonomy(),
      problemId,
    });
    for (const warning of result.warnings) io.err(`${formatNotesWarning(warning)}\n`);
  } catch (error) {
    io.err(
      `warning: could not write analysis to vault: ${(error as Error).message}; run lubu vault export --analyses\n`,
    );
  }
}

/** `--stress`: looks for a counterexample instead of evaluating (ADR-T07c-1). */
async function stressCommand(
  io: Output,
  deps: ProgramDeps,
  config: UserConfig,
  label: string,
  options: Omit<StressOptions, "bench" | "rng" | "clock" | "statement">,
): Promise<void> {
  if (deps.stress === undefined) throw new Error("--stress is not available here");
  // Without the disk cache: statements are never stored (ADR-0003).
  const http = politeClient({ get: deps.judgeGet, clock: deps.clock, sleep: deps.sleep });
  const outcome = await stressAttempt({
    ...options,
    ...deps.stress,
    clock: deps.clock,
    statement: (problem) => fetchStatement(http, problem).catch(() => null),
  });
  const { problemId, attemptId } = outcome;
  if (outcome.status === "dry-run") {
    io.out(`dry run: ${problemId} (attempt #${attemptId}, ${label}, stress test)\n`);
    return;
  }
  if ("error" in outcome) {
    if (outcome.unfinished !== null) {
      io.out(renderStress(problemId, attemptId, "unfinished", outcome.unfinished));
    }
    throw new Error(outcome.error);
  }
  const status = outcome.status === "cached" ? "cached" : "evaluated";
  io.out(renderStress(problemId, attemptId, status, outcome.result));
  await tryExportAnalysis(io, deps, options.db, options.dataDir, config, problemId);
}

interface HintSession {
  db: Kysely<Database>;
  dataDir: string;
  config: UserConfig;
  runner: AgentRunner;
  model: string;
  effort: Effort;
  label: string;
  attemptId: number;
  writeup: string | null;
  level: HintLevel;
  force: boolean;
  dryRun: boolean;
}

/** One hint level; with a terminal, reads my answer and offers the next level. */
async function hintSession(io: Output, deps: ProgramDeps, session: HintSession): Promise<void> {
  let level = session.level;
  let previous: HintPrevious | null = null;
  for (;;) {
    const outcome = await hintAttempt({
      db: session.db,
      dataDir: session.dataDir,
      taxonomy: loadTaxonomy(),
      runner: session.runner,
      clock: deps.clock,
      attemptId: session.attemptId,
      model: session.model,
      effort: session.effort,
      writeup: session.writeup,
      level,
      previous,
      force: session.force,
      dryRun: session.dryRun,
    });
    if (outcome.status === "dry-run") {
      io.out(
        `dry run: ${outcome.problemId} (attempt #${outcome.attemptId}, ${session.label}, hint level ${level})\n`,
      );
      return;
    }
    if ("error" in outcome) throw new Error(outcome.error);
    io.out(renderHint(outcome.problemId, outcome.attemptId, outcome.status, outcome.result));
    await tryExportAnalysis(
      io,
      deps,
      session.db,
      session.dataDir,
      session.config,
      outcome.problemId,
    );
    if (deps.ask === undefined || level === 3) return;
    const answer = (await deps.ask("Your answer (empty to skip): ")).trim();
    const next = (level + 1) as HintLevel;
    const more = (await deps.ask(`Next hint, level ${next}? [y/N] `)).trim().toLowerCase();
    if (more !== "y" && more !== "yes") return;
    previous = {
      question: outcome.result.follow_up_question,
      answer: answer === "" ? null : answer,
    };
    level = next;
  }
}

export async function evalCommand(
  io: Output,
  deps: ProgramDeps,
  target: string,
  options: EvalCliOptions,
): Promise<void> {
  if (options.stress === true && options.hint !== undefined) {
    throw new Error("--stress cannot be used with --hint");
  }
  if (options.stress === true && options.verify === false) {
    throw new Error("--stress cannot be used with --no-verify");
  }
  const hintLevel = options.hint === undefined ? null : parseHintLevel(options.hint);
  const dataDir = resolveDataDir(deps.env, deps.cwd);
  const config = loadUserConfig(dataDir);
  const evalCfg = config.agents?.eval;

  const agentName = options.agent ?? evalCfg?.agent ?? "agy";
  if (!VALID_AGENTS.has(agentName)) {
    throw new Error(`--agent ${agentName}: must be agy or claude`);
  }
  const effortName = options.effort ?? evalCfg?.effort ?? DEFAULT_EVAL_EFFORT;
  if (!VALID_EFFORTS.has(effortName)) {
    throw new Error(`--effort ${effortName}: must be low, medium or high`);
  }
  const effort = effortName as Effort;
  const runner = agentName === "claude" ? deps.claudeRunner : deps.runner;
  if (runner === undefined) {
    throw new Error("claude runner is not configured");
  }
  const model =
    options.model ??
    evalCfg?.model ??
    (agentName === "claude" ? DEFAULT_EVAL_CLAUDE_MODEL : DEFAULT_EVAL_AGY_MODEL);

  const repo = compPath(deps.env, deps.cwd, options.path);
  mkdirSync(dataDir, { recursive: true });
  const db = openDatabase(dataPaths(dataDir).db);
  try {
    await migrateToLatest(db);
    const resolved = await resolveAttemptTarget(db, target, repo, deps.cwd);
    if (options.stress === true) {
      await stressCommand(io, deps, config, `${agentName}/${model}/${effort}`, {
        db,
        dataDir,
        runner,
        attemptId: resolved.id,
        model,
        effort,
        samples: readSamples(repo, resolved.sourceRef),
        force: options.force === true,
        dryRun: options.dryRun === true,
      });
      return;
    }
    const writeup = loadWriteup(options.writeup, resolved.sourceRef, repo, deps.cwd);
    if (hintLevel !== null) {
      await hintSession(io, deps, {
        db,
        dataDir,
        config,
        runner,
        model,
        effort,
        label: `${agentName}/${model}/${effort}`,
        attemptId: resolved.id,
        writeup,
        level: hintLevel,
        force: options.force === true,
        dryRun: options.dryRun === true,
      });
      return;
    }
    const outcome = await evaluateAttempt({
      db,
      dataDir,
      taxonomy: loadTaxonomy(),
      runner,
      clock: deps.clock,
      attemptId: resolved.id,
      model,
      effort,
      writeup,
      verifier: options.verify === false ? null : (deps.verifier ?? null),
      samples: readSamples(repo, resolved.sourceRef),
      ...(options.force === true ? { force: true } : {}),
      ...(options.dryRun === true ? { dryRun: true } : {}),
    });
    if (outcome.status === "dry-run") {
      io.out(
        `dry run: ${outcome.problemId} (attempt #${outcome.attemptId}, ${agentName}/${model}/${effort})\n`,
      );
      if (outcome.contestTiming !== null) {
        io.out(`${formatContestTiming(outcome.contestTiming)}\n`);
      }
      return;
    }
    reportVerification(io, outcome.verification);
    if ("error" in outcome) {
      throw new Error(outcome.error);
    }
    io.out(
      renderEvaluation(
        outcome.problemId,
        outcome.attemptId,
        outcome.status,
        outcome.result,
        outcome.contestTiming,
      ),
    );
    await tryExportAnalysis(io, deps, db, dataDir, config, outcome.problemId);
  } finally {
    await db.destroy();
  }
}
