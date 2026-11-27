import type { NodeSkill } from "../skills/model.ts";
import type { CatalogEntry } from "../skills/recommend.ts";
import type { Taxonomy } from "../taxonomy/types.ts";
import type {
  NewProblemCandidate,
  ReviewCandidate,
  UpsolveCandidate,
  WeakTopicCandidate,
} from "./types.ts";

// Pure candidate generators for each plan item kind (ADR-T10-1).

export interface ParticipationFact {
  contestId: string;
  contestName: string;
  contestStartsAt: string | null;
  mode: string;
  startedAt: string | null;
}

export interface UpsolveInput {
  participations: readonly ParticipationFact[];
  cfCatalog: readonly CatalogEntry[];
  solvedProblems: ReadonlySet<string>;
  contestEstimate: number;
}

export interface CsesCatalogEntry {
  code: string;
  name: string | null;
  category: string | null;
  solvedCount: number | null;
}

export interface WeakTopicInput {
  nodes: readonly NodeSkill[];
  globalValue: number;
  taxonomy: Taxonomy;
  cfCatalog: readonly CatalogEntry[];
  csesCatalog: readonly CsesCatalogEntry[];
  csesRatings: ReadonlyMap<string, number>;
  attemptedProblems: ReadonlySet<string>;
  exclude?: ReadonlySet<string>;
}

export interface ReviewProblemFact {
  id: string;
  site: string;
  code: string;
  name: string | null;
  url: string | null;
  difficulty: number | null;
  difficultyScale: string | null;
}

export interface ReviewAttemptFact {
  id: number;
  problemId: string;
  verdict: string;
  submittedAt: string | null;
  precision: string | null;
}

export interface ReviewInput {
  problems: readonly ReviewProblemFact[];
  attempts: readonly ReviewAttemptFact[];
  completedReviewAttemptIds: ReadonlySet<number>;
  csesRatings: ReadonlyMap<string, number>;
  practiceEstimate: number;
  nowMs: number;
}

export interface NewProblemInput {
  cfCatalog: readonly CatalogEntry[];
  taxonomy: Taxonomy;
  attemptedProblems: ReadonlySet<string>;
  practiceEstimate: number;
}

export function upsolveCandidates(_input: UpsolveInput): UpsolveCandidate[] {
  throw new Error("todo");
}

export function weakTopicCandidates(_input: WeakTopicInput): WeakTopicCandidate[] {
  throw new Error("todo");
}

export function reviewCandidates(_input: ReviewInput): ReviewCandidate[] {
  throw new Error("todo");
}

export function newProblemCandidates(_input: NewProblemInput): NewProblemCandidate[] {
  throw new Error("todo");
}
