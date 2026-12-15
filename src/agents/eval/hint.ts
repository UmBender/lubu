import { createHash } from "node:crypto";
import type { Kysely } from "kysely";
import { isoNow, type Clock } from "../../core/clock.ts";
import type { Database } from "../../store/schema.ts";
import type { Taxonomy } from "../../taxonomy/types.ts";
import type { AgentRunner, Effort } from "../runner.ts";
import { loadAttemptSource } from "./evaluate.ts";
import {
  checkHintAnswer,
  HINT_SCHEMA_ID,
  HINT_SCHEMA_VERSION,
  HintAnswerSchema,
  HintResultSchema,
  type HintLevel,
  type HintResult,
} from "./hint-schema.ts";

// Progressive Socratic hints (`lubu eval --hint`, T07d, ADR-T07d-1).

const CALL_TIMEOUT_MS = 10 * 60 * 1000;

/** The question that led to this level and my answer to it (null when skipped). */
export interface HintPrevious {
  question: string;
  answer: string | null;
}

export interface HintOptions {
  db: Kysely<Database>;
  dataDir: string;
  taxonomy: Taxonomy;
  runner: AgentRunner;
  clock: Clock;
  attemptId: number;
  model: string;
  effort: Effort;
  writeup: string | null;
  level: HintLevel;
  previous: HintPrevious | null;
  force?: boolean;
  dryRun?: boolean;
}

export type HintOutcome =
  | { status: "hinted" | "cached"; attemptId: number; problemId: string; result: HintResult }
  | { status: "dry-run"; attemptId: number; problemId: string; prompt: string }
  | { status: "failed" | "quota"; attemptId: number; problemId: string; error: string };

const LEVEL_GOALS: Record<HintLevel, string> = {
  1: "Ask a question of DIRECTION: which invariant or property of the problem the student should look at. Do not say where the bug is.",
  2: "Point at the REGION of the code, the edge case or the pitfall (from the list below) that matters, without saying how to fix it.",
  3: "Give a conceptual SKETCH of the adjustment in plain words (the idea, not the implementation).",
};

function hintHash(parts: {
  attemptId: number;
  codeSha: string;
  verdict: string;
  writeup: string | null;
  effort: Effort;
  level: HintLevel;
  previous: HintPrevious | null;
}): string {
  return createHash("sha256").update(JSON.stringify(parts)).digest("hex");
}

function renderHintPrompt(input: {
  problemId: string;
  problemName: string | null;
  verdict: string;
  language: string | null;
  code: string;
  writeup: string | null;
  taxonomy: Taxonomy;
  level: HintLevel;
  previous: HintPrevious | null;
}): string {
  const pitfalls = [...input.taxonomy.nodes.values()]
    .filter((n) => n.dimension === "pitfall")
    .map((n) => `- ${n.id}: ${n.name} — ${n.description}`)
    .join("\n");
  const previous =
    input.previous === null
      ? []
      : [
          "",
          `Previous question you asked: ${input.previous.question}`,
          `Student's answer: ${input.previous.answer ?? "(skipped)"}`,
          "Take the answer into account: confirm what is right, build on it, do not repeat it.",
        ];
  return [
    "You are a competitive programming coach giving ONE progressive hint to a student.",
    `Level ${input.level} of the hint: ${LEVEL_GOALS[input.level]}`,
    "Do not write any code, not even a single line, a fix or pseudocode. Do not use code blocks.",
    "Never reveal the full solution. Answer in plain prose and end with one follow-up question.",
    `Answer with level = ${input.level}, the hint and the follow_up_question.`,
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
    input.writeup === null
      ? "No writeup.md provided."
      : `Writeup of the student:\n---\n${input.writeup}\n---`,
    ...previous,
    "",
    "Pitfalls that may be mentioned:",
    pitfalls,
  ].join("\n");
}

/** Asks for one hint level of one stored attempt, caching in `agent_run` + `evaluation`. */
export async function hintAttempt(options: HintOptions): Promise<HintOutcome> {
  const { db, dataDir, taxonomy, runner, clock, attemptId, model, effort, writeup } = options;
  const { level, previous } = options;
  const source = await loadAttemptSource(db, dataDir, attemptId);
  if (!source.ok) {
    return { status: "failed", attemptId, problemId: source.problemId, error: source.error };
  }
  const problemId = source.problemId;
  const hash = hintHash({
    attemptId,
    codeSha: source.codeSha,
    verdict: source.verdict,
    writeup,
    effort,
    level,
    previous,
  });

  if (options.force !== true && options.dryRun !== true) {
    const cached = await db
      .selectFrom("evaluation as e")
      .innerJoin("agent_run as r", "r.id", "e.agent_run_id")
      .select(["e.result_json"])
      .where("e.attempt_id", "=", attemptId)
      .where("e.schema_id", "=", HINT_SCHEMA_ID)
      .where("e.schema_version", "=", HINT_SCHEMA_VERSION)
      .where("r.agent", "=", runner.agent)
      .where("r.model", "=", model)
      .where("r.prompt_id", "=", HINT_SCHEMA_ID)
      .where("r.prompt_version", "=", HINT_SCHEMA_VERSION)
      .where("r.input_sha256", "=", hash)
      .where("r.status", "=", "ok")
      .orderBy("e.id", "desc")
      .executeTakeFirst();
    if (cached !== undefined) {
      const result = HintResultSchema.parse(JSON.parse(cached.result_json));
      return { status: "cached", attemptId, problemId, result };
    }
  }

  const prompt = renderHintPrompt({ ...source, writeup, taxonomy, level, previous });
  if (options.dryRun === true) return { status: "dry-run", attemptId, problemId, prompt };

  const record = (status: "ok" | "failed" | "invalid-output", fields: RunFields) =>
    db
      .insertInto("agent_run")
      .values({
        agent: runner.agent,
        model,
        prompt_id: HINT_SCHEMA_ID,
        prompt_version: HINT_SCHEMA_VERSION,
        input_sha256: hash,
        status,
        output_json: fields.output,
        raw_output: fields.raw,
        error: fields.error,
        started_at: startedAt,
        finished_at: finishedAt,
      })
      .returning("id")
      .executeTakeFirstOrThrow();

  const startedAt = isoNow(clock);
  const res = await runner.run({
    model,
    effort,
    prompt,
    schema: HintAnswerSchema,
    timeoutMs: CALL_TIMEOUT_MS,
  });
  const finishedAt = isoNow(clock);

  if (res.status !== "ok") {
    await record(res.status === "invalid-output" ? "invalid-output" : "failed", {
      output: null,
      raw: res.raw,
      error: res.error,
    });
    return {
      status: res.status === "quota" ? "quota" : "failed",
      attemptId,
      problemId,
      error: res.error,
    };
  }

  const checked = checkHintAnswer(res.output, level);
  if (!checked.ok) {
    await record("invalid-output", { output: null, raw: res.raw, error: checked.error });
    return { status: "failed", attemptId, problemId, error: checked.error };
  }

  const result: HintResult = {
    ...checked.value,
    previous_question: previous?.question ?? null,
    previous_answer: previous?.answer ?? null,
  };
  const resultJson = JSON.stringify(result);
  const run = await record("ok", { output: resultJson, raw: res.raw, error: null });
  await db
    .insertInto("evaluation")
    .values({
      attempt_id: attemptId,
      agent_run_id: run.id,
      schema_id: HINT_SCHEMA_ID,
      schema_version: HINT_SCHEMA_VERSION,
      result_json: resultJson,
      created_at: finishedAt,
    })
    .execute();
  return { status: "hinted", attemptId, problemId, result };
}

interface RunFields {
  output: string | null;
  raw: string;
  error: string | null;
}
