import type { Kysely } from "kysely";
import type { Clock } from "../../core/clock.ts";
import type { Database } from "../../store/schema.ts";
import type { Taxonomy } from "../../taxonomy/types.ts";
import type { AgentRunner } from "../runner.ts";
import { DEFAULT_ESTIMATE_BATCH, type EstimateCallSummary } from "./estimate.ts";
import { loadPilotContext, type PilotCandidate } from "./input.ts";
import { renderEstimatePrompt } from "./prompt.ts";
import { selectReferences } from "./references.ts";
import { EstimateAnswer } from "./schema.ts";
import { validateEstimate } from "./validate.ts";

export interface PilotSample {
  problemId: string;
  site: string;
  actual: number;
  predicted: number;
  confidence: number;
  reason: string;
}

export interface PilotMetrics {
  n: number;
  mae: number;
  bias: number;
  correlation: number | null;
  worst: PilotSample[];
}

export interface PilotOptions {
  db: Kysely<Database>;
  dataDir: string;
  taxonomy: Taxonomy;
  runner: AgentRunner;
  clock: Clock;
  model: string;
  count: number;
  only?: readonly string[];
  batch?: number;
}

export interface PilotReport {
  requested: number;
  metrics: PilotMetrics;
  calls: EstimateCallSummary[];
  failed: number;
  stoppedByQuota: boolean;
}

const CALL_TIMEOUT_MS = 15 * 60 * 1000;
const TRIES = 2;

/** Computes MAE, signed bias, Pearson correlation and worst misses. */
export function computePilotMetrics(samples: readonly PilotSample[]): PilotMetrics {
  const n = samples.length;
  if (n === 0) return { n: 0, mae: 0, bias: 0, correlation: null, worst: [] };

  let absSum = 0;
  let signedSum = 0;
  let sumActual = 0;
  let sumPred = 0;
  for (const s of samples) {
    const err = s.predicted - s.actual;
    absSum += Math.abs(err);
    signedSum += err;
    sumActual += s.actual;
    sumPred += s.predicted;
  }
  const meanActual = sumActual / n;
  const meanPred = sumPred / n;
  let sxy = 0;
  let sxx = 0;
  let syy = 0;
  for (const s of samples) {
    const dx = s.actual - meanActual;
    const dy = s.predicted - meanPred;
    sxy += dx * dy;
    sxx += dx * dx;
    syy += dy * dy;
  }
  const denom = Math.sqrt(sxx * syy);
  const correlation = n >= 2 && denom > 0 ? sxy / denom : null;
  const worst = [...samples].sort((a, b) => {
    const da = Math.abs(a.predicted - a.actual);
    const db = Math.abs(b.predicted - b.actual);
    if (da !== db) return db - da;
    return a.problemId < b.problemId ? -1 : a.problemId > b.problemId ? 1 : 0;
  });

  return {
    n,
    mae: absSum / n,
    bias: signedSum / n,
    correlation,
    worst,
  };
}

function selectPilotSample(
  candidates: readonly PilotCandidate[],
  count: number,
): PilotCandidate[] {
  const sorted = [...candidates].sort((a, b) =>
    a.actualRating !== b.actualRating
      ? a.actualRating - b.actualRating
      : a.problemId < b.problemId
        ? -1
        : a.problemId > b.problemId
          ? 1
          : 0,
  );
  if (count >= sorted.length) return sorted;
  return Array.from({ length: count }, (_, i) => {
    const idx = Math.floor(((i + 0.5) * sorted.length) / count);
    return sorted[idx] as PilotCandidate;
  });
}

/**
 * Blind pilot on `count` solved CF/AtCoder problems with known ratings:
 * hides the rating, excludes the problem from its own references and writes
 * nothing to `difficulty_estimate`.
 */
export async function runPilot(options: PilotOptions): Promise<PilotReport> {
  const { db, dataDir, taxonomy, runner, model, count } = options;
  const batchSize = options.batch ?? DEFAULT_ESTIMATE_BATCH;
  const ctx = await loadPilotContext(db, dataDir, taxonomy, {
    ...(options.only === undefined ? {} : { only: options.only }),
  });
  const selected = selectPilotSample(ctx.candidates, count);
  const queue = selected.map((candidate) => {
    const references = selectReferences(
      candidate.problemId,
      ctx.nodesByProblem.get(candidate.problemId) ?? new Set(),
      ctx.pool,
      ctx.centerRating,
      taxonomy,
    );
    return {
      candidate,
      references,
      refIds: new Set(references.map((r) => r.problemId)),
      tries: 0,
    };
  });

  const samples: PilotSample[] = [];
  const calls: EstimateCallSummary[] = [];
  let failed = 0;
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
      language: item.candidate.code.language,
      code: item.candidate.code.text,
      statement: null,
      references: item.references,
    }));

    const result = await runner.run({
      model,
      effort: "high",
      prompt: renderEstimatePrompt(inputs),
      schema: EstimateAnswer,
      timeoutMs: CALL_TIMEOUT_MS,
    });
    if (result.status === "quota") {
      stoppedByQuota = true;
      break;
    }
    calls.push({
      model,
      problems: batch.length,
      status: result.status,
      inputTokens: result.status === "ok" ? (result.usage?.inputTokens ?? null) : null,
    });
    if (result.status === "failed") {
      failed += batch.length;
      continue;
    }

    for (const item of batch) {
      const id = item.candidate.problemId;
      let valid = false;
      if (result.status === "ok") {
        const found = result.output.results.find((r) => r.problem === id);
        if (found !== undefined) {
          const { problem: _p, ...rest } = found;
          void _p;
          if (validateEstimate(rest, item.refIds).length === 0) {
            valid = true;
            samples.push({
              problemId: id,
              site: item.candidate.site,
              actual: item.candidate.actualRating,
              predicted: rest.rating,
              confidence: rest.confidence,
              reason: rest.reason,
            });
          }
        }
      }
      if (!valid) {
        item.tries++;
        if (item.tries < TRIES) queue.push(item);
        else failed++;
      }
    }
  }

  return {
    requested: selected.length,
    metrics: computePilotMetrics(samples),
    calls,
    failed,
    stoppedByQuota,
  };
}
