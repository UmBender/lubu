import type { UserConfig } from "../store/config.ts";
import type { SlowSolve } from "./slow.ts";
import { PLAN_KINDS, type RecallResult } from "../store/schema.ts";

// Study plan types, constants and defaults (ADR-T10-1, ADR-T10-2, ADR-T12e-1).

export { PLAN_KINDS };
export type PlanKind = (typeof PLAN_KINDS)[number];
export type PlanMix = Record<PlanKind, number>;

export const GENERATOR_VERSION = 2;
export const DEFAULT_PLAN_SIZE = 10;
export const DEFAULT_CONTEST_OFFSET = 120;
export const UPSOLVE_RATING_HEADROOM = 300;
export const WEAK_TOPIC_MIN_EVIDENCE = 10;
export const WEAK_TOPIC_MIN_SIGMA = 1;
export const TARGET_OFFSET = 100;
export const TARGET_TOLERANCE = 100;
export const REVIEW_INTERVALS_DAYS = [7, 21, 60, 180] as const;
export const SLOW_PERCENTILE = 0.75;
export const SLOW_PEER_WINDOW = 100;
export const SLOW_MIN_PEERS = 8;
/** Who gets the slots that a kind could not fill, in this order. */
export const SPILL_ORDER = ["new-problem", "upsolve", "weak-topic", "review"] as const;

export interface PlanSettings {
  size: number;
  mix: PlanMix;
  contestOffset: number;
}

export const DEFAULT_PLAN_SETTINGS: PlanSettings = {
  size: DEFAULT_PLAN_SIZE,
  mix: {
    upsolve: 4,
    "weak-topic": 3,
    review: 1,
    "new-problem": 2,
  },
  contestOffset: DEFAULT_CONTEST_OFFSET,
};

/** Metadata needed to materialize a suggested catalog problem into `problem`. */
export interface CatalogProblemSeed {
  id: string;
  site: "cf" | "cses";
  code: string;
  contestId: string | null;
  idx: string | null;
  name: string | null;
  url: string;
  rating: number | null;
  source: "codeforces" | "cses";
}

export interface UpsolveCandidate {
  kind: "upsolve";
  problemId: string;
  nodeId: null;
  name: string | null;
  url: string;
  contestId: string;
  contestName: string;
  idx: string;
  mode: "live" | "virtual";
  participatedAt: string | null;
  rating: number;
  contestEstimate: number;
  seed: CatalogProblemSeed;
}

export interface WeakTopicCandidate {
  kind: "weak-topic";
  problemId: string;
  nodeId: string;
  name: string | null;
  url: string;
  source: "codeforces" | "cses";
  rating: number;
  target: number;
  nodeValue: number;
  nodeUncertainty: number;
  evidence: number;
  parentId: string | null;
  parentValue: number;
  sigmaBelow: number;
  seed: CatalogProblemSeed;
}

export interface ReviewLastRecall {
  result: RecallResult;
  at: string;
}

export interface ReviewCandidate {
  kind: "review";
  problemId: string;
  nodeId: null;
  name: string | null;
  url: string | null;
  rating: number;
  practiceEstimate: number;
  failuresBeforeAc: number;
  slow: SlowSolve | null;
  stage: number;
  intervalDays: number;
  /** Date of the last event (AC or recall) that anchored the current interval. */
  lastAcAt: string;
  /** Latest counted recall for this problem, if any (ADR-T12e-1). */
  lastRecall?: ReviewLastRecall | null;
  dueAt: string;
  seed: null;
}

export interface NewProblemCandidate {
  kind: "new-problem";
  problemId: string;
  nodeId: string | null;
  mappedNodes: readonly string[];
  name: string | null;
  url: string;
  rating: number;
  target: number;
  practiceEstimate: number;
  seed: CatalogProblemSeed;
}

export type PlanCandidate =
  UpsolveCandidate | WeakTopicCandidate | ReviewCandidate | NewProblemCandidate;

export interface CandidatesByKind {
  upsolve: readonly UpsolveCandidate[];
  "weak-topic": readonly WeakTopicCandidate[];
  review: readonly ReviewCandidate[];
  "new-problem": readonly NewProblemCandidate[];
}

export interface SelectedPlanItem {
  candidate: PlanCandidate;
  reason: string;
  priority: number;
  dueAt: string | null;
}

export type CandidateCounts = Record<PlanKind, number>;

export interface CompletedPlanItem {
  id: number;
  kind: PlanKind;
  problemId: string;
  attemptId: number;
  completedAt: string;
}

export interface PlanItemView {
  id: number;
  kind: PlanKind;
  problemId: string | null;
  nodeId: string | null;
  name: string | null;
  url: string | null;
  reason: string;
  priority: number;
  dueAt: string | null;
  status: string;
  createdAt: string;
}

export function resolvePlanSettings(config?: UserConfig["plan"]): PlanSettings {
  return {
    size: config?.size ?? DEFAULT_PLAN_SETTINGS.size,
    mix: {
      upsolve: config?.mix?.upsolve ?? DEFAULT_PLAN_SETTINGS.mix.upsolve,
      "weak-topic": config?.mix?.["weak-topic"] ?? DEFAULT_PLAN_SETTINGS.mix["weak-topic"],
      review: config?.mix?.review ?? DEFAULT_PLAN_SETTINGS.mix.review,
      "new-problem": config?.mix?.["new-problem"] ?? DEFAULT_PLAN_SETTINGS.mix["new-problem"],
    },
    contestOffset: config?.contestOffset ?? DEFAULT_PLAN_SETTINGS.contestOffset,
  };
}
