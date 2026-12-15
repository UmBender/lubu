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
import { readSamples } from "../agents/eval/samples.ts";
import type { EvalAnswer } from "../agents/eval/schema.ts";
import type { CheckedVerification, Verification } from "../agents/eval/verify.ts";
import type { AgentRunner, Effort } from "../agents/runner.ts";
import { classifyPath } from "../ingest/layout.ts";
import { loadUserConfig } from "../store/config.ts";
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
): string {
  const lines: string[] = [
    `${problemId} (attempt #${attemptId}, ${status})`,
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

interface HintSession {
  db: Kysely<Database>;
  dataDir: string;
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
    const writeup = loadWriteup(options.writeup, resolved.sourceRef, repo, deps.cwd);
    if (hintLevel !== null) {
      await hintSession(io, deps, {
        db,
        dataDir,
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
      return;
    }
    reportVerification(io, outcome.verification);
    if ("error" in outcome) {
      throw new Error(outcome.error);
    }
    io.out(renderEvaluation(outcome.problemId, outcome.attemptId, outcome.status, outcome.result));
  } finally {
    await db.destroy();
  }
}
