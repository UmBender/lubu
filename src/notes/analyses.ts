import type { Kysely } from "kysely";
import type { Database } from "../store/schema.ts";
import type { Taxonomy } from "../taxonomy/types.ts";
import type { NotesWarning } from "./vault.ts";
import type { WriteVaultResult } from "./write.ts";

// Problem analysis notes in `Análises/<site>/<code>.md` (ADR-T26-1).

export const ANALYSES_FOLDER = "Análises";

export interface AnalysisProblem {
  id: string;
  site: string;
  code: string;
  name: string | null;
  url: string | null;
  summary: string | null;
  labels: readonly string[];
}

export interface AnalysisEvaluation {
  id: number;
  schemaId: string;
  schemaVersion: number;
  agent: string;
  model: string;
  promptId: string;
  promptVersion: number;
  resultJson: string;
  createdAt: string;
}

export interface AnalysisAttempt {
  id: number;
  verdict: string;
  submittedAt: string | null;
  createdAt: string;
  sourceRef: string | null;
  commitSha: string | null;
  evaluations: readonly AnalysisEvaluation[];
}

export interface ProblemAnalysisData {
  problem: AnalysisProblem;
  attempts: readonly AnalysisAttempt[];
}

export interface ExportAnalysisItem {
  problemId: string;
  path: string;
  status: WriteVaultResult;
}

export interface ExportAnalysesResult {
  items: readonly ExportAnalysisItem[];
  warnings: readonly NotesWarning[];
}

export interface ExportProblemAnalysisOptions {
  db: Kysely<Database>;
  vault: string;
  taxonomy: Taxonomy;
  problemId: string;
}

export interface ExportAllAnalysesOptions {
  db: Kysely<Database>;
  vault: string;
  taxonomy: Taxonomy;
  problemId?: string;
  dryRun?: boolean;
}

/** `Análises/<site>/<code>.md` with unsafe characters replaced by `_`. */
export function analysisPath(_site: string, _code: string): string {
  throw new Error("todo");
}

/** Deterministic Markdown note for one problem's evaluated attempts. */
export function renderProblemAnalysis(
  _data: ProblemAnalysisData,
  _notesByNode?: ReadonlyMap<string, readonly string[]>,
): string {
  throw new Error("todo");
}

/** Loads a problem (following aliases), its effective labels, and evaluated attempts. */
export async function loadProblemAnalysis(
  _db: Kysely<Database>,
  _problemId: string,
  _taxonomy: Taxonomy,
): Promise<ProblemAnalysisData | null> {
  throw new Error("todo");
}

/** Exports one problem's analysis note into the vault; null when it has no evaluations. */
export async function exportProblemAnalysis(
  _options: ExportProblemAnalysisOptions,
): Promise<{ item: ExportAnalysisItem; warnings: readonly NotesWarning[] } | null> {
  throw new Error("todo");
}

/** Exports all evaluated problems (or one problem) into the vault. */
export async function exportAllAnalyses(
  _options: ExportAllAnalysesOptions,
): Promise<ExportAnalysesResult> {
  throw new Error("todo");
}
