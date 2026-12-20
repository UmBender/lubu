import type { Kysely } from "kysely";
import { isoNow, type Clock } from "../core/clock.ts";
import { listRecalls } from "../review/recalls.ts";
import { csesRatings, problemDifficulty, type CsesTaskStat } from "../skills/difficulty.ts";
import { computeSkills } from "../skills/model.ts";
import type { CatalogEntry } from "../skills/recommend.ts";
import type { Database } from "../store/schema.ts";
import type { Taxonomy } from "../taxonomy/types.ts";
import { slowSolves } from "./slow.ts";
import {
  newProblemCandidates,
  reviewCandidates,
  upsolveCandidates,
  weakTopicCandidates,
  type CsesCatalogEntry,
} from "./candidates.ts";
import { selectPlan } from "./select.ts";
import {
  GENERATOR_VERSION,
  type CandidateCounts,
  type PlanSettings,
  type SelectedPlanItem,
} from "./types.ts";

// Orchestrates skill computation and plan selection (ADR-T10-1).

export interface GeneratePlanOptions {
  db: Kysely<Database>;
  taxonomy: Taxonomy;
  clock: Clock;
  settings: PlanSettings;
}

export interface PlanGeneration {
  generatorVersion: number;
  generatedAt: string;
  practiceEstimate: number;
  practiceUncertainty: number;
  contestEstimate: number;
  contestOffset: number;
  counts: CandidateCounts;
  items: SelectedPlanItem[];
}

export async function generatePlan(options: GeneratePlanOptions): Promise<PlanGeneration> {
  const { db, taxonomy, clock, settings } = options;
  const generatedAt = isoNow(clock);
  const skills = await computeSkills({ db, taxonomy, clock, dryRun: true });

  const [contests, participations, problems, attempts, catalog, completedReviews, estimates, recalls] =
    await Promise.all([
      db.selectFrom("contest").select(["id", "name", "starts_at"]).execute(),
      db.selectFrom("participation").select(["id", "contest_id", "mode", "started_at"]).execute(),
      db
        .selectFrom("problem")
        .select(["id", "site", "code", "name", "url", "difficulty", "difficulty_scale"])
        .execute(),
      db
        .selectFrom("attempt")
        .select([
          "id",
          "problem_id",
          "participation_id",
          "verdict",
          "submitted_at",
          "submitted_at_precision",
        ])
        .execute(),
      db.selectFrom("catalog_problem").selectAll().execute(),
      db
        .selectFrom("plan_item")
        .select("completed_by_attempt_id")
        .where("kind", "=", "review")
        .where("status", "=", "done")
        .where("completed_by_attempt_id", "is not", null)
        .execute(),
      db
        .selectFrom("difficulty_estimate")
        .select(["problem_id", "rating"])
        .orderBy("created_at")
        .orderBy("id")
        .execute(),
      listRecalls(db),
    ]);

  const cfCatalog: CatalogEntry[] = [];
  const csesCatalog: CsesCatalogEntry[] = [];
  const csesTasks: CsesTaskStat[] = [];
  for (const row of catalog) {
    if (row.site === "cf") {
      cfCatalog.push({
        code: row.code,
        contestId: row.contest_id,
        idx: row.idx,
        name: row.name,
        rating: row.rating,
        solvedCount: row.solved_count,
        tags: JSON.parse(row.tags_json) as string[],
      });
    } else if (row.site === "cses") {
      csesCatalog.push({
        code: row.code,
        name: row.name,
        category: row.category,
        solvedCount: row.solved_count,
      });
      if (row.solved_count !== null && row.category !== null) {
        csesTasks.push({ code: row.code, category: row.category, solved: row.solved_count });
      }
    }
  }

  const csesRatingMap =
    skills.csesFit === null ? new Map<string, number>() : csesRatings(csesTasks, skills.csesFit);

  // Ascending order: the latest estimate of a problem wins.
  const agentEstimates = new Map(estimates.map((e) => [e.problem_id, e.rating]));
  const ratings = new Map<string, number>();
  for (const p of problems) {
    const difficulty = problemDifficulty(
      {
        site: p.site,
        code: p.code,
        difficulty: p.difficulty,
        difficultyScale: p.difficulty_scale,
      },
      csesRatingMap,
      agentEstimates,
    );
    if (difficulty !== null) ratings.set(p.id, difficulty.rating);
  }
  const slow = slowSolves({
    participations: participations.map((p) => ({
      id: p.id,
      mode: p.mode,
      startedAt: p.started_at,
    })),
    attempts: attempts.map((a) => ({
      problemId: a.problem_id,
      participationId: a.participation_id,
      verdict: a.verdict,
      submittedAt: a.submitted_at,
      precision: a.submitted_at_precision,
    })),
    ratings,
  });

  const contestById = new Map(contests.map((c) => [c.id, c]));
  const solvedProblems = new Set(
    attempts.filter((a) => a.verdict === "AC").map((a) => a.problem_id),
  );
  const attemptedProblems = new Set(attempts.map((a) => a.problem_id));
  const completedReviewAttemptIds = new Set(
    completedReviews.map((r) => r.completed_by_attempt_id as number),
  );

  const practiceEstimate = skills.global.value;
  const contestEstimate = practiceEstimate - settings.contestOffset;

  const upsolve = upsolveCandidates({
    participations: participations.map((p) => {
      const c = contestById.get(p.contest_id);
      return {
        contestId: p.contest_id,
        contestName: c?.name ?? p.contest_id,
        contestStartsAt: c?.starts_at ?? null,
        mode: p.mode,
        startedAt: p.started_at,
      };
    }),
    cfCatalog,
    solvedProblems,
    contestEstimate,
  });

  const reservedUpsolve = new Set(
    upsolve.slice(0, Math.min(settings.size, settings.mix.upsolve)).map((c) => c.problemId),
  );
  const weakTopic = weakTopicCandidates({
    nodes: skills.nodes,
    globalValue: practiceEstimate,
    taxonomy,
    cfCatalog,
    csesCatalog,
    csesRatings: csesRatingMap,
    attemptedProblems,
    exclude: reservedUpsolve,
  });

  const review = reviewCandidates({
    problems: problems.map((p) => ({
      id: p.id,
      site: p.site,
      code: p.code,
      name: p.name,
      url: p.url,
      difficulty: p.difficulty,
      difficultyScale: p.difficulty_scale,
    })),
    attempts: attempts.map((a) => ({
      id: a.id,
      problemId: a.problem_id,
      verdict: a.verdict,
      submittedAt: a.submitted_at,
      precision: a.submitted_at_precision,
    })),
    completedReviewAttemptIds,
    recalls,
    csesRatings: csesRatingMap,
    agentEstimates,
    slowSolves: slow,
    practiceEstimate,
    nowMs: clock.now(),
  });

  const newProblem = newProblemCandidates({
    cfCatalog,
    taxonomy,
    attemptedProblems,
    practiceEstimate,
  });

  const items = selectPlan(
    { upsolve, "weak-topic": weakTopic, review, "new-problem": newProblem },
    settings,
  );

  return {
    generatorVersion: GENERATOR_VERSION,
    generatedAt,
    practiceEstimate,
    practiceUncertainty: skills.global.uncertainty,
    contestEstimate,
    contestOffset: settings.contestOffset,
    counts: {
      upsolve: upsolve.length,
      "weak-topic": weakTopic.length,
      review: review.length,
      "new-problem": newProblem.length,
    },
    items,
  };
}
