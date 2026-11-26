import { createHash } from "node:crypto";
import type { Kysely } from "kysely";
import { isoNow, type Clock } from "../../core/clock.ts";
import type { Database } from "../../store/schema.ts";
import type { Taxonomy } from "../../taxonomy/types.ts";
import type { AgentResult, AgentRunner, Effort } from "../runner.ts";
import { inputHash, loadCandidates, tierOf, toInput, type Candidate, type Tier } from "./input.ts";
import { PROMPT_ID, PROMPT_VERSION, renderPrompt } from "./prompt.ts";
import { ClassifyAnswer, type Labelling } from "./schema.ts";
import { validateLabelling } from "./validate.ts";

// `lubu classify` (T08, ADR-T08-1): batches of problems per agent call,
// each item validated, cached and escalated on its own.

/** Chosen by the model pilot (T08 Log, ADR-T08-1); config.yaml can change them. */
export const DEFAULT_CLASSIFY_MODELS = {
  simple: "gemini-4-neon-low",
  strong: "gemini-4-neon-high",
} as const;

export const DEFAULT_BATCH = { simple: 10, strong: 4 } as const;

/** Below this best subject primary confidence, the simple tier escalates. */
export const LOW_CONFIDENCE = 0.6;

export interface ClassifyOptions {
  db: Kysely<Database>;
  dataDir: string;
  taxonomy: Taxonomy;
  runner: AgentRunner;
  clock: Clock;
  models: { simple: string; strong: string };
  /** The statement of a problem, read now and never stored; null when there is none. */
  statement: (candidate: Candidate) => Promise<string | null>;
  only?: readonly string[];
  limit?: number;
  force?: boolean;
  dryRun?: boolean;
  /** Send every problem to this tier, without escalation (the pilot). */
  tier?: Tier;
  batch?: { simple: number; strong: number };
}

export type Outcome =
  | {
      problemId: string;
      site: string;
      status: "classified";
      tier: Tier;
      model: string;
      escalated: boolean;
      lowConfidence: boolean;
      labelling: Labelling;
    }
  | { problemId: string; site: string; status: "skipped" | "failed"; reason: string }
  | { problemId: string; site: string; status: "cached" | "pending" };

export interface CallSummary {
  tier: Tier;
  model: string;
  problems: number;
  status: "ok" | "invalid-output" | "failed";
  inputTokens: number | null;
}

export interface ClassifyReport {
  outcomes: Outcome[];
  calls: CallSummary[];
  stoppedByQuota: boolean;
  dryRun: boolean;
}

const EFFORT: Record<Tier, Effort> = { simple: "low", strong: "high" };
/** A batch may take a while: the agent reads up to 10 solutions. */
const CALL_TIMEOUT_MS = 15 * 60 * 1000;
/** Tries per tier before an item escalates (simple) or fails (strong). */
const TRIES = 2;

interface Item {
  candidate: Candidate;
  hash: string;
  tries: number;
  escalated: boolean;
  /** Read once, kept in memory only; undefined until needed. */
  statement?: string | null;
}

/** The best confidence among the subject primaries. */
const bestSubject = (l: Labelling) => Math.max(0, ...l.subject.primary.map((p) => p.confidence));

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

export async function classifyProblems(options: ClassifyOptions): Promise<ClassifyReport> {
  const { db, taxonomy, runner, clock } = options;
  const batchSize = options.batch ?? DEFAULT_BATCH;
  const dryRun = options.dryRun === true;
  const outcomes = new Map<string, Outcome>();
  const calls: CallSummary[] = [];
  const set = (o: Outcome) => outcomes.set(o.problemId, o);

  let candidates = await loadCandidates(db, options.dataDir, {
    ...(options.only === undefined ? {} : { only: options.only }),
  });
  if (options.limit !== undefined) candidates = candidates.slice(0, options.limit);

  const cached = options.force === true ? new Set<string>() : await cachedHashes(db);
  const queues: Record<Tier, Item[]> = { simple: [], strong: [] };
  for (const candidate of candidates) {
    const hash = inputHash(toInput(candidate, null));
    if (cached.has(`${candidate.problemId} ${hash}`)) {
      set({ problemId: candidate.problemId, site: candidate.site, status: "cached" });
      continue;
    }
    // Without AC code only the statement can tell: read it now, so a problem
    // with neither is skipped before any agent call (never left pending).
    let statement: string | null | undefined;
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
    queues[options.tier ?? tierOf(candidate)].push({
      candidate,
      hash,
      tries: 0,
      escalated: false,
      ...(statement === undefined ? {} : { statement }),
    });
  }

  /** Writes a call, its items and the labels of its good items, in one transaction. */
  async function record(
    tier: Tier,
    model: string,
    startedAt: string,
    batch: Item[],
    result: AgentResult<ClassifyAnswer>,
    items: { item: Item; status: string; error: string | null; labelling: Labelling | null }[],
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
      for (const { item, status, error, labelling } of items) {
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
        if (labelling === null) continue;
        await trx
          .deleteFrom("problem_label")
          .where("problem_id", "=", item.candidate.problemId)
          .where("source", "=", "agent")
          .where(
            "agent_run_id",
            "in",
            trx.selectFrom("agent_run").select("id").where("prompt_id", "=", PROMPT_ID),
          )
          .execute();
        for (const dimension of ["subject", "idea"] as const) {
          for (const role of ["primary", "secondary"] as const) {
            for (const label of labelling[dimension][role]) {
              await trx
                .insertInto("problem_label")
                .values({
                  problem_id: item.candidate.problemId,
                  node_id: label.node,
                  role,
                  confidence: label.confidence,
                  source: "agent",
                  source_detail: `${model} (${tier})`,
                  agent_run_id: run.id,
                  taxonomy_version: taxonomy.version,
                  created_at: finishedAt,
                })
                .execute();
            }
          }
        }
      }
    });
  }

  let stoppedByQuota = false;
  for (const tier of ["simple", "strong"] as const) {
    const queue = queues[tier];
    const model = options.models[tier];
    while (queue.length > 0 && !stoppedByQuota) {
      // Gather a batch; the strong tier also reads the statement of a problem with code.
      const batch = queue.splice(0, batchSize[tier]);
      const inputs = [];
      for (const item of batch) {
        if (item.statement === undefined && tier === "strong") {
          item.statement = await options.statement(item.candidate);
        }
        inputs.push(toInput(item.candidate, item.statement ?? null));
      }
      if (batch.length === 0) continue;

      const startedAt = isoNow(clock);
      const result = await runner.run({
        model,
        effort: EFFORT[tier],
        prompt: renderPrompt(inputs, taxonomy),
        schema: ClassifyAnswer,
        timeoutMs: CALL_TIMEOUT_MS,
      });
      if (result.status === "quota") {
        stoppedByQuota = true;
        queue.unshift(...batch);
        break;
      }
      calls.push({
        tier,
        model,
        problems: batch.length,
        status: result.status,
        inputTokens: result.status === "ok" ? (result.usage?.inputTokens ?? null) : null,
      });
      if (result.status === "failed") {
        await record(
          tier,
          model,
          startedAt,
          batch,
          result,
          batch.map((item) => ({ item, status: "failed", error: result.error, labelling: null })),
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
        item: Item;
        status: string;
        error: string | null;
        labelling: Labelling | null;
      }[] = [];
      for (const item of batch) {
        const id = item.candidate.problemId;
        let labelling: Labelling | null = null;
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
            const { problem, ...rest } = found;
            void problem;
            const reasons = validateLabelling(rest, taxonomy);
            status = reasons.length === 0 ? "ok" : "invalid-output";
            error = reasons.length === 0 ? null : reasons.join("; ");
            if (reasons.length === 0) labelling = rest;
          }
        }
        written.push({ item, status, error, labelling });

        if (labelling !== null) {
          const low = bestSubject(labelling) < LOW_CONFIDENCE;
          set({
            problemId: id,
            site: item.candidate.site,
            status: "classified",
            tier,
            model,
            escalated: item.escalated,
            lowConfidence: low,
            labelling,
          });
          if (low && tier === "simple" && options.tier === undefined) {
            queues.strong.push({ ...item, tries: 0, escalated: true });
          }
          continue;
        }
        item.tries++;
        if (item.tries < TRIES) queue.push(item);
        else if (tier === "simple" && options.tier === undefined) {
          queues.strong.push({ ...item, tries: 0, escalated: true });
        } else {
          set({
            problemId: id,
            site: item.candidate.site,
            status: "failed",
            reason: `invalid answer ${TRIES} times: ${error ?? ""}`,
          });
        }
      }
      await record(tier, model, startedAt, batch, result, written);
    }
  }
  if (stoppedByQuota) {
    for (const item of [...queues.simple, ...queues.strong]) {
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
