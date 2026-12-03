import type { Kysely } from "kysely";
import { isoNow, type Clock } from "../core/clock.ts";
import type { Database } from "../store/schema.ts";
import { LEVELS, type Taxonomy } from "../taxonomy/types.ts";
import { effectiveLabels, missedLabels, nodeCredit } from "./credit.ts";
import {
  clampRating,
  csesRatings,
  csesShifts,
  fitLogSolves,
  problemDifficulty,
  type CsesTaskStat,
  type LogFit,
} from "./difficulty.ts";
import { estimateSkill, recencyWeight, type Observation } from "./estimate.ts";
import { problemOutcomes } from "./outcomes.ts";
import {
  FAIL_BEFORE_AC,
  FAIL_BEFORE_AC_CAP,
  GLOBAL_PRIOR,
  MISSED_FAIL,
  MODEL_VERSION,
  NODE_PRIOR_SD,
  RELIABILITY,
  UNSOLVED_FAIL,
} from "./params.ts";
import { buildTagIndex, suggest, type CatalogEntry, type Suggestion } from "./recommend.ts";

// `lubu skills` (T09): reads the database, estimates every node and saves a
// snapshot in skill_estimate (ADR-T09-1).

export interface SkillOptions {
  db: Kysely<Database>;
  taxonomy: Taxonomy;
  clock: Clock;
  dryRun?: boolean;
}

export interface NodeSkill {
  nodeId: string;
  value: number;
  uncertainty: number;
  evidence: number;
  lastEvidenceAt: string | null;
  suggestions: Suggestion[];
}

export interface SiteCount {
  site: string;
  rated: number;
  unrated: number;
}

export interface CsesSection {
  category: string;
  tasks: number;
  median: number;
  shift: number;
}

export interface SkillReport {
  modelVersion: number;
  computedAt: string;
  global: { value: number; uncertainty: number; evidence: number };
  /** Nodes with evidence, in taxonomy order. */
  nodes: NodeSkill[];
  sites: SiteCount[];
  csesFit: LogFit | null;
  csesSections: CsesSection[];
  /** Untried rated problems of my Codeforces contests, counted as misses. */
  missed: number;
  /** Snapshot rows written (0 on a dry run). */
  saved: number;
}

const CLASSIFY_PROMPT = "classify-problem";

function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? (sorted[mid] ?? 0)
    : ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2;
}

const later = (a: string | null, b: string | null): string | null => {
  if (a === null) return b;
  if (b === null) return a;
  return Date.parse(b) > Date.parse(a) ? b : a;
};

interface CsesDifficulty {
  fit: LogFit | null;
  ratings: Map<string, number>;
  sections: CsesSection[];
}

function csesDifficulty(
  rows: readonly {
    site: string;
    code: string;
    rating: number | null;
    solved_count: number | null;
    category: string | null;
  }[],
): CsesDifficulty {
  const fit = fitLogSolves(
    rows.flatMap((r) =>
      r.site === "cf" && r.rating !== null && r.solved_count !== null
        ? [{ rating: r.rating, solved: r.solved_count }]
        : [],
    ),
  );
  const tasks: CsesTaskStat[] = rows.flatMap((r) =>
    r.site === "cses" && r.solved_count !== null && r.category !== null
      ? [{ code: r.code, category: r.category, solved: r.solved_count }]
      : [],
  );
  if (fit === null) return { fit, ratings: new Map(), sections: [] };
  const ratings = csesRatings(tasks, fit);
  const shifts = csesShifts(tasks, fit);
  const sections = [...shifts.keys()].sort().map((category) => {
    const values = tasks
      .filter((t) => t.category === category)
      .flatMap((t) => {
        const r = ratings.get(t.code);
        return r === undefined ? [] : [r];
      });
    return {
      category,
      tasks: values.length,
      median: median(values),
      shift: shifts.get(category) ?? 0,
    };
  });
  return { fit, ratings, sections };
}

interface Evidence {
  observations: Observation[];
  problems: Set<string>;
  last: string | null;
}

export async function computeSkills(options: SkillOptions): Promise<SkillReport> {
  const { db, taxonomy, clock } = options;
  const now = clock.now();
  const computedAt = isoNow(clock);

  const problems = await db
    .selectFrom("problem")
    .select(["id", "site", "code", "difficulty", "difficulty_scale"])
    .execute();
  const attempts = await db
    .selectFrom("attempt")
    .select(["problem_id", "verdict", "submitted_at", "submitted_at_precision"])
    .execute();
  const labels = await db
    .selectFrom("problem_label")
    .leftJoin("agent_run", "agent_run.id", "problem_label.agent_run_id")
    .select([
      "problem_label.problem_id",
      "problem_label.node_id",
      "problem_label.role",
      "problem_label.confidence",
      "problem_label.source",
      "problem_label.agent_run_id",
      "agent_run.prompt_id",
      "agent_run.status",
    ])
    .execute();
  const catalog = await db.selectFrom("catalog_problem").selectAll().execute();
  const participations = await db
    .selectFrom("participation")
    .select(["contest_id", "started_at"])
    .execute();
  const estimates = await db
    .selectFrom("difficulty_estimate")
    .select(["problem_id", "rating"])
    .orderBy("created_at", "desc")
    .orderBy("id", "desc")
    .execute();
  const agentEstimates = new Map<string, number>();
  for (const e of estimates) {
    if (!agentEstimates.has(e.problem_id)) agentEstimates.set(e.problem_id, e.rating);
  }

  const cses = csesDifficulty(catalog);
  const problemById = new Map(problems.map((p) => [p.id, p]));
  const outcomes = problemOutcomes(
    attempts.map((a) => ({
      problemId: a.problem_id,
      verdict: a.verdict,
      submittedAt: a.submitted_at,
      precision: a.submitted_at_precision,
    })),
  );
  const effective = effectiveLabels(
    labels
      .filter((l) => l.source !== "agent" || (l.prompt_id === CLASSIFY_PROMPT && l.status === "ok"))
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

  const sites = new Map<string, SiteCount>();
  const global: Observation[] = [];
  const evidence = new Map<string, Evidence>();
  const observe = (node: string, problem: string, date: string | null, o: Observation) => {
    let e = evidence.get(node);
    if (e === undefined) {
      e = { observations: [], problems: new Set(), last: null };
      evidence.set(node, e);
    }
    e.observations.push(o);
    e.problems.add(problem);
    e.last = later(e.last, date);
  };

  for (const outcome of outcomes) {
    // Every attempt points at an existing problem (foreign key).
    const problem = problemById.get(outcome.problemId) as (typeof problems)[number];
    const site = sites.get(problem.site) ?? { site: problem.site, rated: 0, unrated: 0 };
    sites.set(problem.site, site);
    const difficulty = problemDifficulty(
      {
        site: problem.site,
        code: problem.code,
        difficulty: problem.difficulty,
        difficultyScale: problem.difficulty_scale,
      },
      cses.ratings,
      agentEstimates,
    );
    if (difficulty === null) {
      site.unrated++;
      continue;
    }
    site.rated++;
    const d = difficulty.rating;
    const weight = recencyWeight(outcome.date, now) * difficulty.reliability;
    const failWeight = outcome.solved
      ? Math.min(FAIL_BEFORE_AC_CAP, FAIL_BEFORE_AC * outcome.failures)
      : UNSOLVED_FAIL;
    if (outcome.solved) global.push({ difficulty: d, outcome: 1, weight });
    if (failWeight > 0) global.push({ difficulty: d, outcome: 0, weight: weight * failWeight });

    const credit = nodeCredit(effective.get(outcome.problemId) ?? [], taxonomy);
    if (outcome.solved) {
      for (const [node, c] of credit.success) {
        observe(node, outcome.problemId, outcome.date, {
          difficulty: d,
          outcome: 1,
          weight: weight * c,
        });
      }
    }
    if (failWeight > 0) {
      for (const [node, c] of credit.failure) {
        observe(node, outcome.problemId, outcome.date, {
          difficulty: d,
          outcome: 0,
          weight: weight * c * failWeight,
        });
      }
    }
  }

  const cfCatalog = catalog.flatMap((r): CatalogEntry[] =>
    r.site === "cf"
      ? [
          {
            code: r.code,
            contestId: r.contest_id,
            idx: r.idx,
            name: r.name,
            rating: r.rating,
            solvedCount: r.solved_count,
            tags: JSON.parse(r.tags_json) as string[],
          },
        ]
      : [],
  );
  const attempted = new Set(attempts.map((a) => a.problem_id));

  // Misses: untried rated problems of the Codeforces contests I took part in,
  // dated by my latest participation (ADR-T09-1).
  const contestDate = new Map<string, string | null>();
  for (const p of participations) {
    if (!p.contest_id.startsWith("cf:")) continue;
    contestDate.set(p.contest_id, later(contestDate.get(p.contest_id) ?? null, p.started_at));
  }
  let missed = 0;
  for (const entry of cfCatalog) {
    const id = `cf:${entry.code}`;
    if (entry.rating === null || attempted.has(id)) continue;
    if (entry.contestId === null || !contestDate.has(entry.contestId)) continue;
    missed++;
    const date = contestDate.get(entry.contestId) ?? null;
    const d = clampRating(entry.rating);
    const weight = recencyWeight(date, now) * RELIABILITY["cf-rating"] * MISSED_FAIL;
    global.push({ difficulty: d, outcome: 0, weight });
    for (const [node, c] of nodeCredit(missedLabels(entry.tags, taxonomy), taxonomy).failure) {
      observe(node, id, date, { difficulty: d, outcome: 0, weight: weight * c });
    }
  }

  const globalEstimate = estimateSkill(global, GLOBAL_PRIOR);
  const index = buildTagIndex(cfCatalog, taxonomy);
  const nodes: NodeSkill[] = [];
  for (const id of taxonomy.nodes.keys()) {
    const e = evidence.get(id);
    if (e === undefined) continue;
    const estimate = estimateSkill(e.observations, {
      mean: globalEstimate.value,
      sd: NODE_PRIOR_SD,
    });
    nodes.push({
      nodeId: id,
      value: estimate.value,
      uncertainty: estimate.uncertainty,
      evidence: e.problems.size,
      lastEvidenceAt: e.last,
      suggestions: [],
    });
  }
  // Suggestions: deepest nodes pick first, ideas last, each problem once.
  const depth = (id: string) => {
    const level = taxonomy.nodes.get(id)?.level ?? null;
    return level === null ? -1 : LEVELS.indexOf(level);
  };
  const taken = new Set<string>();
  for (const n of [...nodes].sort((a, b) => depth(b.nodeId) - depth(a.nodeId))) {
    n.suggestions = suggest(n.value, n.nodeId, index, attempted, taken);
  }

  let saved = 0;
  if (options.dryRun !== true && nodes.length > 0) {
    await db
      .insertInto("skill_estimate")
      .values(
        nodes.map((n) => ({
          node_id: n.nodeId,
          model_version: MODEL_VERSION,
          computed_at: computedAt,
          value: n.value,
          uncertainty: n.uncertainty,
          evidence_count: n.evidence,
          last_evidence_at: n.lastEvidenceAt,
          taxonomy_version: taxonomy.version,
        })),
      )
      .execute();
    saved = nodes.length;
  }

  return {
    modelVersion: MODEL_VERSION,
    computedAt,
    global: {
      ...globalEstimate,
      evidence: [...sites.values()].reduce((t, s) => t + s.rated, 0) + missed,
    },
    nodes,
    sites: [...sites.values()].sort((a, b) => (a.site < b.site ? -1 : 1)),
    csesFit: cses.fit,
    csesSections: cses.sections,
    missed,
    saved,
  };
}
