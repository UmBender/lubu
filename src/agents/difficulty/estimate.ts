import { createHash } from "node:crypto";
import type { Kysely } from "kysely";
import { isoNow, type Clock } from "../../core/clock.ts";
import type { Database } from "../../store/schema.ts";
import type { Taxonomy } from "../../taxonomy/types.ts";
import type { AgentResult, AgentRunner } from "../runner.ts";
import { estimateInputHash, loadEstimateContext, type EstimateCandidate } from "./input.ts";
import { PROMPT_ID, PROMPT_VERSION, renderEstimatePrompt } from "./prompt.ts";
import { selectReferences, type Reference } from "./references.ts";
import { EstimateAnswer } from "./schema.ts";
import { validateEstimate } from "./validate.ts";

// `lubu estimate` (T13, ADR-T13-1): batches of 4 problems per agent call,
// each item validated, cached and recorded append-only in difficulty_estimate.

export const DEFAULT_ESTIMATE_MODEL = "gemini-4-neon-high";
export const DEFAULT_ESTIMATE_BATCH = 4;

const CALL_TIMEOUT_MS = 15 * 60 * 1000;
const TRIES = 2;

export interface EstimateOptions {
  db: Kysely<Database>;
  dataDir: string;
  taxonomy: Taxonomy;
  runner: AgentRunner;
  clock: Clock;
  model: string;
  statement: (candidate: EstimateCandidate) => Promise<string | null>;
  only?: readonly string[];
  limit?: number;
  force?: boolean;
  dryRun?: boolean;
  batch?: number;
}

export type EstimateOutcome =
  | {
      problemId: string;
      site: string;
      status: "estimated";
      rating: number;
      confidence: number;
      comparable: string[];
      reason: string;
    }
  | { problemId: string; site: string; status: "skipped" | "failed"; reason: string }
  | { problemId: string; site: string; status: "cached" | "pending" };

export interface EstimateCallSummary {
  model: string;
  problems: number;
  status: "ok" | "invalid-output" | "failed";
  inputTokens: number | null;
}

export interface EstimateReport {
  outcomes: EstimateOutcome[];
  calls: EstimateCallSummary[];
  stoppedByQuota: boolean;
  dryRun: boolean;
}

interface ValidEstimate {
  rating: number;
  confidence: number;
  comparable: string[];
  reason: string;
}

interface QueueItem {
  candidate: EstimateCandidate;
  hash: string;
  references: Reference[];
  refIds: Set<string>;
  tries: number;
  statement: string | null;
}

async function cachedHashes(db: Kysely<Database>): Promise<Set<string>> {
  const rows = await db
    .selectFrom("agent_run_item as i")
    .innerJoin("agent_run as r", "r.id", "i.agent_run_id")
    .select(["i.problem_id", "i.input_sha256"])
    .where("r.prompt_id", "=", PROMPT_ID)
    .where("r.prompt_version", "=", PROMPT_VERSION)
    .where("i.status", "=", "ok")
    .execute();
  return new Set(rows.map((r) => `${r.problem_id} ${r.input_sha256}`));
}

export async function estimateDifficulties(options: EstimateOptions): Promise<EstimateReport> {
  const { db, taxonomy, runner, clock, model } = options;
  const batchSize = options.batch ?? DEFAULT_ESTIMATE_BATCH;
  const dryRun = options.dryRun === true;
  const outcomes = new Map<string, EstimateOutcome>();
  const calls: EstimateCallSummary[] = [];
  const set = (o: EstimateOutcome) => outcomes.set(o.problemId, o);

  const ctx = await loadEstimateContext(db, options.dataDir, taxonomy, {
    ...(options.only === undefined ? {} : { only: options.only }),
  });

  const cached = options.force === true ? new Set<string>() : await cachedHashes(db);
  const queue: QueueItem[] = [];
  let uncached = 0;
  for (const candidate of ctx.candidates) {
    const hash = estimateInputHash(candidate);
    if (cached.has(`${candidate.problemId} ${hash}`)) {
      set({ problemId: candidate.problemId, site: candidate.site, status: "cached" });
      continue;
    }
    if (options.limit !== undefined && uncached >= options.limit) continue;
    uncached++;
    let statement: string | null = null;
    if (candidate.code === null) {
      statement = await options.statement(candidate);
      if (statement === null) {
        set({
          problemId: candidate.problemId,
          site: candidate.site,
          status: "skipped",
          reason: "no AC code and no statement",
        });
        continue;
      }
    }
    const references = selectReferences(
      candidate.problemId,
      ctx.nodesByProblem.get(candidate.problemId) ?? new Set(),
      ctx.pool,
      ctx.centerRating,
      taxonomy,
    );
    queue.push({
      candidate,
      hash,
      references,
      refIds: new Set(references.map((r) => r.problemId)),
      tries: 0,
      statement,
    });
  }

  async function record(
    startedAt: string,
    batch: QueueItem[],
    result: AgentResult<EstimateAnswer>,
    items: {
      item: QueueItem;
      status: string;
      error: string | null;
      estimate: ValidEstimate | null;
    }[],
  ): Promise<void> {
    if (dryRun) return;
    const finishedAt = isoNow(clock);
    const batchHash = createHash("sha256")
      .update(batch.map((i) => `${i.candidate.problemId} ${i.hash}`).join("\n"))
      .digest("hex");
    await db.transaction().execute(async (trx) => {
      const run = await trx
        .insertInto("agent_run")
        .values({
          agent: runner.agent,
          model,
          prompt_id: PROMPT_ID,
          prompt_version: PROMPT_VERSION,
          input_sha256: batchHash,
          status:
            result.status === "ok"
              ? "ok"
              : result.status === "invalid-output"
                ? "invalid-output"
                : "failed",
          output_json: result.status === "ok" ? JSON.stringify(result.output) : null,
          raw_output: result.raw === "" ? null : result.raw,
          error: result.status === "ok" ? null : result.error,
          started_at: startedAt,
          finished_at: finishedAt,
        })
        .returning("id")
        .executeTakeFirstOrThrow();

      for (const { item, status, error, estimate } of items) {
        await trx
          .insertInto("agent_run_item")
          .values({
            agent_run_id: run.id,
            problem_id: item.candidate.problemId,
            input_sha256: item.hash,
            status,
            error,
          })
          .execute();
        if (estimate === null) continue;
        await trx
          .insertInto("difficulty_estimate")
          .values({
            problem_id: item.candidate.problemId,
            rating: estimate.rating,
            confidence: estimate.confidence,
            agent_run_id: run.id,
            created_at: finishedAt,
          })
          .execute();
      }
    });
  }

  let stoppedByQuota = false;
  while (queue.length > 0 && !stoppedByQuota) {
    const batch = queue.splice(0, batchSize);
    const inputs = batch.map((item) => ({
      problemId: item.candidate.problemId,
      site: item.candidate.site,
      title: item.candidate.title,
      contest: item.candidate.contestName,
      idx: item.candidate.idx,
      tags: item.candidate.tags,
      language: item.candidate.code?.language ?? null,
      code: item.candidate.code?.text ?? null,
      statement: item.statement,
      references: item.references,
    }));

    const startedAt = isoNow(clock);
    const result = await runner.run({
      model,
      effort: "high",
      prompt: renderEstimatePrompt(inputs),
      schema: EstimateAnswer,
      timeoutMs: CALL_TIMEOUT_MS,
    });
    if (result.status === "quota") {
      stoppedByQuota = true;
      queue.unshift(...batch);
      break;
    }
    calls.push({
      model,
      problems: batch.length,
      status: result.status,
      inputTokens: result.status === "ok" ? (result.usage?.inputTokens ?? null) : null,
    });
    if (result.status === "failed") {
      await record(
        startedAt,
        batch,
        result,
        batch.map((item) => ({ item, status: "failed", error: result.error, estimate: null })),
      );
      for (const item of batch) {
        set({
          problemId: item.candidate.problemId,
          site: item.candidate.site,
          status: "failed",
          reason: result.error,
        });
      }
      continue;
    }

    const written: {
      item: QueueItem;
      status: string;
      error: string | null;
      estimate: ValidEstimate | null;
    }[] = [];
    for (const item of batch) {
      const id = item.candidate.problemId;
      let estimate: ValidEstimate | null = null;
      let error: string | null;
      let status: string;
      if (result.status === "invalid-output") {
        status = "invalid-output";
        error = result.error;
      } else {
        const found = result.output.results.find((r) => r.problem === id);
        if (found === undefined) {
          status = "missing";
          error = "the answer has no result for this problem";
        } else {
          const { problem: _p, ...rest } = found;
          void _p;
          const reasons = validateEstimate(rest, item.refIds);
          status = reasons.length === 0 ? "ok" : "invalid-output";
          error = reasons.length === 0 ? null : reasons.join("; ");
          if (reasons.length === 0) estimate = rest;
        }
      }
      written.push({ item, status, error, estimate });
      if (estimate !== null) {
        set({
          problemId: id,
          site: item.candidate.site,
          status: "estimated",
          rating: estimate.rating,
          confidence: estimate.confidence,
          comparable: estimate.comparable,
          reason: estimate.reason,
        });
        continue;
      }
      item.tries++;
      if (item.tries < TRIES) queue.push(item);
      else {
        set({
          problemId: id,
          site: item.candidate.site,
          status: "failed",
          reason: `invalid answer ${TRIES} times: ${error ?? ""}`,
        });
      }
    }
    await record(startedAt, batch, result, written);
  }

  if (stoppedByQuota) {
    for (const item of queue) {
      set({ problemId: item.candidate.problemId, site: item.candidate.site, status: "pending" });
    }
  }

  return {
    outcomes: [...outcomes.values()].sort((a, b) =>
      a.problemId < b.problemId ? -1 : a.problemId > b.problemId ? 1 : 0,
    ),
    calls,
    stoppedByQuota,
    dryRun,
  };
}
