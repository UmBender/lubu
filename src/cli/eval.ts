import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { join, posix, relative, resolve } from "node:path";
import type { Kysely } from "kysely";
import {
  DEFAULT_EVAL_AGY_MODEL,
  DEFAULT_EVAL_CLAUDE_MODEL,
  DEFAULT_EVAL_EFFORT,
  evaluateAttempt,
} from "../agents/eval/evaluate.ts";
import type { EvalAnswer } from "../agents/eval/schema.ts";
import type { Effort } from "../agents/runner.ts";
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
  const candidates = rel === normalized ? [normalized] : [normalized, rel];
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

export async function evalCommand(
  io: Output,
  deps: ProgramDeps,
  target: string,
  options: EvalCliOptions,
): Promise<void> {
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
      ...(options.force === true ? { force: true } : {}),
      ...(options.dryRun === true ? { dryRun: true } : {}),
    });
    if (outcome.status === "dry-run") {
      io.out(
        `dry run: ${outcome.problemId} (attempt #${outcome.attemptId}, ${agentName}/${model}/${effort})\n`,
      );
      return;
    }
    if (outcome.status === "failed" || outcome.status === "quota") {
      throw new Error(outcome.error);
    }
    io.out(renderEvaluation(outcome.problemId, outcome.attemptId, outcome.status, outcome.result));
  } finally {
    await db.destroy();
  }
}
