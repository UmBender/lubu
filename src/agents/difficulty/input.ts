import { readFileSync } from "node:fs";
import { join } from "node:path";
import { sql, type Kysely } from "kysely";
import { effectiveLabels } from "../../skills/credit.ts";
import { clampRating, problemDifficulty } from "../../skills/difficulty.ts";
import { GLOBAL_PRIOR } from "../../skills/params.ts";
import type { Database } from "../../store/schema.ts";
import type { Taxonomy } from "../../taxonomy/types.ts";
import { CODE_LIMIT_BYTES, inputHash, toInput, truncateUtf8 } from "../classify/input.ts";
import { REF_CODE_LIMIT_BYTES, type SolvedCfRef } from "./references.ts";

export const ESTIMATE_SITES = ["local", "gempro", "dmoj", "cf", "atcoder"] as const;

export interface EstimateCandidate {
  problemId: string;
  site: string;
  problemCode: string;
  url: string | null;
  title: string | null;
  contestName: string | null;
  idx: string | null;
  tags: string[];
  code: { text: string; language: string | null; truncated: boolean } | null;
}

export interface LoadedDifficultyContext {
  candidates: EstimateCandidate[];
  pool: SolvedCfRef[];
  nodesByProblem: Map<string, Set<string>>;
  centerRating: number;
}

export interface PilotCandidate {
  problemId: string;
  site: string;
  actualRating: number;
  title: string | null;
  contestName: string | null;
  idx: string | null;
  tags: string[];
  code: { text: string; language: string | null; truncated: boolean };
}

function tagsOf(detail: string | null): string[] {
  if (detail === null) return [];
  const colon = detail.indexOf(":");
  return detail
    .slice(colon + 1)
    .split(",")
    .map((t) => t.trim())
    .filter((t) => t !== "");
}

function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? (sorted[mid] ?? 0)
    : ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2;
}

interface BaseData {
  tags: Map<string, Set<string>>;
  latestAc: Map<string, { path: string; language: string | null }>;
  nodesByProblem: Map<string, Set<string>>;
  pool: SolvedCfRef[];
  centerRating: number;
}

async function loadBaseData(
  db: Kysely<Database>,
  dataDir: string,
  taxonomy: Taxonomy,
): Promise<BaseData> {
  const labels = await db
    .selectFrom("problem_label as l")
    .leftJoin("agent_run as r", "r.id", "l.agent_run_id")
    .select([
      "l.problem_id",
      "l.node_id",
      "l.role",
      "l.confidence",
      "l.source",
      "l.source_detail",
      "l.agent_run_id",
      "r.prompt_id",
      "r.status",
    ])
    .execute();

  const tags = new Map<string, Set<string>>();
  for (const l of labels) {
    if (l.source !== "judge-tag") continue;
    const set = tags.get(l.problem_id) ?? new Set<string>();
    for (const t of tagsOf(l.source_detail)) set.add(t);
    tags.set(l.problem_id, set);
  }

  const effective = effectiveLabels(
    labels
      .filter(
        (l) => l.source !== "agent" || (l.prompt_id === "classify-problem" && l.status === "ok"),
      )
      .map((l) => ({
        problemId: l.problem_id,
        nodeId: l.node_id,
        role: l.role,
        confidence: l.confidence,
        source: l.source,
        agentRunId: l.agent_run_id,
      })),
    taxonomy,
  );
  const nodesByProblem = new Map<string, Set<string>>();
  for (const [problemId, list] of effective) {
    nodesByProblem.set(problemId, new Set(list.map((l) => l.nodeId)));
  }

  const acs = await db
    .selectFrom("attempt")
    .select(["problem_id", "code_path", "language"])
    .where("verdict", "=", "AC")
    .where("code_path", "is not", null)
    .orderBy(sql`submitted_at is null`)
    .orderBy("submitted_at", "desc")
    .orderBy("id", "desc")
    .execute();
  const latestAc = new Map<string, { path: string; language: string | null }>();
  for (const a of acs) {
    if (a.code_path !== null && !latestAc.has(a.problem_id)) {
      latestAc.set(a.problem_id, { path: a.code_path, language: a.language });
    }
  }

  const cfProblems = await db
    .selectFrom("problem")
    .select(["id", "name", "difficulty"])
    .where("site", "=", "cf")
    .where("difficulty", "is not", null)
    .where("difficulty_scale", "=", "cf-rating")
    .orderBy("id")
    .execute();
  const pool: SolvedCfRef[] = [];
  for (const p of cfProblems) {
    const ac = latestAc.get(p.id);
    if (ac === undefined || p.difficulty === null) continue;
    const raw = readFileSync(join(dataDir, ac.path), "utf8");
    const cut = truncateUtf8(raw, REF_CODE_LIMIT_BYTES);
    pool.push({
      problemId: p.id,
      title: p.name,
      rating: clampRating(p.difficulty),
      nodes: nodesByProblem.get(p.id) ?? new Set(),
      language: ac.language,
      code: cut.text,
      truncated: cut.truncated,
    });
  }

  const latestSkill = await db
    .selectFrom("skill_estimate")
    .select("computed_at")
    .orderBy("computed_at", "desc")
    .limit(1)
    .executeTakeFirst();
  let centerRating: number;
  if (latestSkill !== undefined) {
    const rows = await db
      .selectFrom("skill_estimate")
      .select("value")
      .where("computed_at", "=", latestSkill.computed_at)
      .execute();
    centerRating =
      rows.length > 0
        ? Math.round(clampRating(median(rows.map((r) => r.value))))
        : GLOBAL_PRIOR.mean;
  } else if (pool.length > 0) {
    centerRating = Math.round(clampRating(median(pool.map((r) => r.rating))));
  } else {
    centerRating = GLOBAL_PRIOR.mean;
  }

  return { tags, latestAc, nodesByProblem, pool, centerRating };
}

/** Loads unrated target problems (all allowed sites except CSES) and reference pool. */
export async function loadEstimateContext(
  db: Kysely<Database>,
  dataDir: string,
  taxonomy: Taxonomy,
  options: { only?: readonly string[] },
): Promise<LoadedDifficultyContext> {
  const base = await loadBaseData(db, dataDir, taxonomy);
  const allowed: readonly string[] = ESTIMATE_SITES;
  const sites =
    options.only === undefined
      ? [...ESTIMATE_SITES]
      : options.only.filter((s) => allowed.includes(s));
  if (sites.length === 0) {
    return {
      candidates: [],
      pool: base.pool,
      nodesByProblem: base.nodesByProblem,
      centerRating: base.centerRating,
    };
  }
  const problems = await db
    .selectFrom("problem as p")
    .leftJoin("contest as c", "c.id", "p.contest_id")
    .select(["p.id", "p.site", "p.code", "p.url", "p.name", "p.idx", "c.name as contest"])
    .where("p.difficulty", "is", null)
    .where("p.site", "in", sites)
    .orderBy("p.id")
    .execute();

  const candidates: EstimateCandidate[] = problems.map((p) => {
    const ac = base.latestAc.get(p.id);
    const code =
      ac === undefined
        ? null
        : {
            ...truncateUtf8(readFileSync(join(dataDir, ac.path), "utf8"), CODE_LIMIT_BYTES),
            language: ac.language,
          };
    return {
      problemId: p.id,
      site: p.site,
      problemCode: p.code,
      url: p.url,
      title: p.name,
      contestName: p.contest,
      idx: p.idx,
      tags: [...(base.tags.get(p.id) ?? [])].sort(),
      code,
    };
  });

  return {
    candidates,
    pool: base.pool,
    nodesByProblem: base.nodesByProblem,
    centerRating: base.centerRating,
  };
}

/** Loads solved CF and AtCoder problems with known ratings for blind pilot runs. */
export async function loadPilotContext(
  db: Kysely<Database>,
  dataDir: string,
  taxonomy: Taxonomy,
  options: { only?: readonly string[] },
): Promise<{
  candidates: PilotCandidate[];
  pool: SolvedCfRef[];
  nodesByProblem: Map<string, Set<string>>;
  centerRating: number;
}> {
  const base = await loadBaseData(db, dataDir, taxonomy);
  const allowed = ["cf", "atcoder"];
  const sites =
    options.only === undefined ? allowed : options.only.filter((s) => allowed.includes(s));
  if (sites.length === 0) {
    return {
      candidates: [],
      pool: base.pool,
      nodesByProblem: base.nodesByProblem,
      centerRating: base.centerRating,
    };
  }
  const problems = await db
    .selectFrom("problem as p")
    .leftJoin("contest as c", "c.id", "p.contest_id")
    .select([
      "p.id",
      "p.site",
      "p.code",
      "p.name",
      "p.idx",
      "p.difficulty",
      "p.difficulty_scale",
      "c.name as contest",
    ])
    .where("p.difficulty", "is not", null)
    .where("p.site", "in", sites)
    .orderBy("p.id")
    .execute();

  const candidates: PilotCandidate[] = [];
  for (const p of problems) {
    const ac = base.latestAc.get(p.id);
    if (ac === undefined) continue;
    const diff = problemDifficulty(
      {
        site: p.site,
        code: p.code,
        difficulty: p.difficulty,
        difficultyScale: p.difficulty_scale,
      },
      new Map(),
    );
    if (diff === null) continue;
    const code = {
      ...truncateUtf8(readFileSync(join(dataDir, ac.path), "utf8"), CODE_LIMIT_BYTES),
      language: ac.language,
    };
    candidates.push({
      problemId: p.id,
      site: p.site,
      actualRating: diff.rating,
      title: p.name,
      contestName: p.contest,
      idx: p.idx,
      tags: [...(base.tags.get(p.id) ?? [])].sort(),
      code,
    });
  }

  return {
    candidates,
    pool: base.pool,
    nodesByProblem: base.nodesByProblem,
    centerRating: base.centerRating,
  };
}

/** Cache key of a target problem's non-statement input (reuses T08's inputHash). */
export function estimateInputHash(candidate: EstimateCandidate): string {
  return inputHash(toInput(candidate, null));
}
