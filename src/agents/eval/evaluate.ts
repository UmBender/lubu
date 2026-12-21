import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { extname, join } from "node:path";
import type { Kysely } from "kysely";
import { isoNow, type Clock } from "../../core/clock.ts";
import type { Database } from "../../store/schema.ts";
import type { Taxonomy } from "../../taxonomy/types.ts";
import type { AgentRunner, Effort } from "../runner.ts";
import type { ContestTiming } from "./input.ts";
import type { Sample } from "./samples.ts";
import {
  EVAL_SCHEMA_ID,
  EVAL_SCHEMA_VERSION,
  EvalAnswerSchema,
  type EvalAnswer,
} from "./schema.ts";
import { validateEval } from "./validate.ts";
import {
  CXX_FLAGS,
  describeVerification,
  type LocalVerifier,
  type SkippedVerification,
  type Verification,
} from "./verify.ts";

// Static attempt evaluator (`lubu eval`, T07a, ADR-T07a-1).

export const DEFAULT_EVAL_AGY_MODEL = "gemini-4-neon-high";
export const DEFAULT_EVAL_CLAUDE_MODEL = "opus";
export const DEFAULT_EVAL_EFFORT: Effort = "high";

const PROMPT_ID = EVAL_SCHEMA_ID;
/** 2: the prompt carries the local verification (ADR-T07b-1). */
const PROMPT_VERSION = 2;
const CALL_TIMEOUT_MS = 10 * 60 * 1000;
export const CPP_EXTENSIONS: ReadonlySet<string> = new Set([".cpp", ".cc", ".cxx"]);

export interface EvaluateOptions {
  db: Kysely<Database>;
  dataDir: string;
  taxonomy: Taxonomy;
  runner: AgentRunner;
  clock: Clock;
  attemptId: number;
  model: string;
  effort: Effort;
  writeup: string | null;
  /** Compiles and runs the code first; null or absent skips it (`--no-verify`). */
  verifier?: LocalVerifier | null;
  /** The samples the verifier runs. */
  samples?: readonly Sample[];
  force?: boolean;
  dryRun?: boolean;
}

export type EvaluateOutcome = {
  attemptId: number;
  problemId: string;
  /** The local check of this call; null when there was none to make (cached). */
  verification: Verification | null;
  /** Contest timing context for this attempt; null for practice or inexact timestamps. */
  contestTiming: ContestTiming | null;
} & (
  | { status: "evaluated" | "cached"; result: EvalAnswer }
  | { status: "dry-run"; prompt: string }
  | { status: "failed" | "quota"; error: string }
);

function inputHash(parts: {
  attemptId: number;
  codeSha: string;
  verdict: string;
  writeup: string | null;
  effort: Effort;
  verification: unknown;
}): string {
  return createHash("sha256").update(JSON.stringify(parts)).digest("hex");
}

type VerificationPlan =
  | { run: true; verifier: LocalVerifier; compiler: string }
  | { run: false; report: SkippedVerification };

const skip = (reason: SkippedVerification["reason"], detail: string): VerificationPlan => ({
  run: false,
  report: { status: "skipped", reason, detail },
});

/** Decides whether the code can be verified here, without compiling it. */
async function planVerification(
  options: EvaluateOptions,
  extension: string,
): Promise<VerificationPlan> {
  const { verifier } = options;
  if (verifier === undefined || verifier === null) return skip("disabled", "turned off");
  if (options.dryRun === true) return skip("dry-run", "dry run");
  if (!CPP_EXTENSIONS.has(extension)) {
    return skip("not-cpp", `only C++ is verified, and this attempt is ${extension}`);
  }
  const probe = await verifier.probe();
  if (!probe.ok) return skip(probe.reason, probe.detail);
  return { run: true, verifier, compiler: probe.compiler };
}

/**
 * What decides the verification, for the cache key. Never its results: times
 * and addresses change on every run (ADR-T07b-1).
 */
function verificationKey(plan: VerificationPlan, samples: readonly Sample[]): unknown {
  return plan.run
    ? { compiler: plan.compiler, flags: CXX_FLAGS, samples }
    : { skipped: plan.report.reason };
}

function renderPrompt(input: {
  problemId: string;
  problemName: string | null;
  verdict: string;
  language: string | null;
  code: string;
  writeup: string | null;
  verification: Verification;
  taxonomy: Taxonomy;
}): string {
  const pitfalls = [...input.taxonomy.nodes.values()]
    .filter((n) => n.dimension === "pitfall")
    .map((n) => `- ${n.id}: ${n.name} — ${n.description}`)
    .join("\n");
  const writeupBlock =
    input.writeup === null
      ? "No writeup.md provided; set writeup_review to null."
      : `Writeup to review for logical gaps and unclear points (populate writeup_review):\n---\n${input.writeup}\n---`;
  return [
    "You are a competitive programming coach evaluating a student's attempt.",
    "Use a Socratic approach: NEVER provide corrected code, fixed code snippets, or a full rewrite.",
    "Point out complexity, pitfalls (using ONLY node_ids from the pitfall list below), logical gaps in any writeup, and ask targeted Socratic questions so the student can discover and build the fix themselves.",
    "",
    `Problem: ${input.problemId}${input.problemName ? ` (${input.problemName})` : ""}`,
    `Verdict: ${input.verdict}`,
    `Language: ${input.language ?? "unknown"}`,
    "",
    "Code:",
    "```",
    input.code,
    "```",
    "",
    describeVerification(input.verification),
    "",
    writeupBlock,
    "",
    "Allowed pitfall node_ids:",
    pitfalls,
  ].join("\n");
}

export type AttemptSource =
  | {
      ok: true;
      problemId: string;
      problemName: string | null;
      verdict: string;
      language: string | null;
      codeSha: string;
      code: string;
      /** Of the stored file, with the dot (".cpp"). */
      extension: string;
    }
  | { ok: false; problemId: string; error: string };

/** Reads an attempt and its stored source code, or says why it cannot be read. */
export async function loadAttemptSource(
  db: Kysely<Database>,
  dataDir: string,
  attemptId: number,
): Promise<AttemptSource> {
  const attempt = await db
    .selectFrom("attempt as a")
    .innerJoin("problem as p", "p.id", "a.problem_id")
    .select([
      "a.id",
      "a.problem_id",
      "a.verdict",
      "a.language",
      "a.code_sha256",
      "a.code_path",
      "p.name as problem_name",
    ])
    .where("a.id", "=", attemptId)
    .executeTakeFirst();
  if (attempt === undefined) {
    return { ok: false, problemId: "", error: `attempt ${attemptId} not found` };
  }
  if (attempt.code_path === null || attempt.code_sha256 === null) {
    return {
      ok: false,
      problemId: attempt.problem_id,
      error: `attempt ${attemptId} has no stored source code`,
    };
  }
  const codeFile = join(dataDir, attempt.code_path);
  if (!existsSync(codeFile)) {
    return {
      ok: false,
      problemId: attempt.problem_id,
      error: `stored code file missing: ${attempt.code_path}`,
    };
  }
  return {
    ok: true,
    problemId: attempt.problem_id,
    problemName: attempt.problem_name,
    verdict: attempt.verdict,
    language: attempt.language,
    codeSha: attempt.code_sha256,
    code: readFileSync(codeFile, "utf8"),
    extension: extname(codeFile).toLowerCase(),
  };
}

/** Evaluates one stored attempt, caching in `agent_run` + `evaluation`. */
export async function evaluateAttempt(options: EvaluateOptions): Promise<EvaluateOutcome> {
  const { db, dataDir, taxonomy, runner, clock, attemptId, model, effort, writeup } = options;
  const source = await loadAttemptSource(db, dataDir, attemptId);
  if (!source.ok) {
    return {
      status: "failed",
      attemptId,
      problemId: source.problemId,
      verification: null,
      contestTiming: null,
      error: source.error,
    };
  }
  const attempt = {
    problem_id: source.problemId,
    problem_name: source.problemName,
    verdict: source.verdict,
    language: source.language,
  };
  const code = source.code;
  const samples = options.samples ?? [];
  const plan = await planVerification(options, source.extension);
  const hash = inputHash({
    attemptId,
    codeSha: source.codeSha,
    verdict: attempt.verdict,
    writeup,
    effort,
    verification: verificationKey(plan, samples),
  });

  if (options.force !== true && options.dryRun !== true) {
    const cached = await db
      .selectFrom("evaluation as e")
      .innerJoin("agent_run as r", "r.id", "e.agent_run_id")
      .select(["e.result_json"])
      .where("e.attempt_id", "=", attemptId)
      .where("e.schema_id", "=", EVAL_SCHEMA_ID)
      .where("e.schema_version", "=", EVAL_SCHEMA_VERSION)
      .where("r.agent", "=", runner.agent)
      .where("r.model", "=", model)
      .where("r.prompt_id", "=", PROMPT_ID)
      .where("r.prompt_version", "=", PROMPT_VERSION)
      .where("r.input_sha256", "=", hash)
      .where("r.status", "=", "ok")
      .orderBy("e.id", "desc")
      .executeTakeFirst();
    if (cached !== undefined) {
      const parsed = EvalAnswerSchema.parse(JSON.parse(cached.result_json));
      return {
        status: "cached",
        attemptId,
        problemId: attempt.problem_id,
        verification: plan.run ? null : plan.report,
        contestTiming: null,
        result: parsed,
      };
    }
  }

  const verification = plan.run
    ? await plan.verifier.verify({ code, samples, compiler: plan.compiler })
    : plan.report;
  const prompt = renderPrompt({
    problemId: attempt.problem_id,
    problemName: attempt.problem_name,
    verdict: attempt.verdict,
    language: attempt.language,
    code,
    writeup,
    verification,
    taxonomy,
  });
  if (options.dryRun === true) {
    return {
      status: "dry-run",
      attemptId,
      problemId: attempt.problem_id,
      verification,
      contestTiming: null,
      prompt,
    };
  }

  const startedAt = isoNow(clock);
  const res = await runner.run({
    model,
    effort,
    prompt,
    schema: EvalAnswerSchema,
    timeoutMs: CALL_TIMEOUT_MS,
  });
  const finishedAt = isoNow(clock);

  if (res.status !== "ok") {
    const dbStatus = res.status === "invalid-output" ? "invalid-output" : "failed";
    await db
      .insertInto("agent_run")
      .values({
        agent: runner.agent,
        model,
        prompt_id: PROMPT_ID,
        prompt_version: PROMPT_VERSION,
        input_sha256: hash,
        status: dbStatus,
        output_json: null,
        raw_output: res.raw,
        error: res.error,
        started_at: startedAt,
        finished_at: finishedAt,
      })
      .execute();
    return {
      status: res.status === "quota" ? "quota" : "failed",
      attemptId,
      problemId: attempt.problem_id,
      verification,
      contestTiming: null,
      error: res.error,
    };
  }

  const checked = validateEval(res.output, taxonomy);
  if (!checked.ok) {
    await db
      .insertInto("agent_run")
      .values({
        agent: runner.agent,
        model,
        prompt_id: PROMPT_ID,
        prompt_version: PROMPT_VERSION,
        input_sha256: hash,
        status: "invalid-output",
        output_json: null,
        raw_output: res.raw,
        error: checked.error,
        started_at: startedAt,
        finished_at: finishedAt,
      })
      .execute();
    return {
      status: "failed",
      attemptId,
      problemId: attempt.problem_id,
      verification,
      contestTiming: null,
      error: checked.error,
    };
  }

  const resultJson = JSON.stringify(checked.value);
  const runRow = await db
    .insertInto("agent_run")
    .values({
      agent: runner.agent,
      model,
      prompt_id: PROMPT_ID,
      prompt_version: PROMPT_VERSION,
      input_sha256: hash,
      status: "ok",
      output_json: resultJson,
      raw_output: res.raw,
      error: null,
      started_at: startedAt,
      finished_at: finishedAt,
    })
    .returning("id")
    .executeTakeFirstOrThrow();

  await db
    .insertInto("evaluation")
    .values({
      attempt_id: attemptId,
      agent_run_id: runRow.id,
      schema_id: EVAL_SCHEMA_ID,
      schema_version: EVAL_SCHEMA_VERSION,
      result_json: resultJson,
      created_at: finishedAt,
    })
    .execute();

  return {
    status: "evaluated",
    attemptId,
    problemId: attempt.problem_id,
    verification,
    contestTiming: null,
    result: checked.value,
  };
}
