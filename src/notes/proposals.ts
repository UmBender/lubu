import type { Kysely } from "kysely";
import type { PlanKind } from "../plan/types.ts";
import type { PitfallStat } from "../skills/pitfalls.ts";
import type { Database } from "../store/schema.ts";
import type { Taxonomy } from "../taxonomy/types.ts";
import type { NotesWarning } from "./vault.ts";
import type { WriteVaultResult } from "./write.ts";

// Study plan proposal notes in `Propostas/<YYYY-MM-DD>.md` (ADR-T27-1).

export const PROPOSALS_FOLDER = "Propostas";

export interface ProposalItem {
  id: number;
  kind: PlanKind;
  problemId: string | null;
  problemSite: string | null;
  problemCode: string | null;
  nodeId: string | null;
  name: string | null;
  url: string | null;
  reason: string;
  priority: number;
  dueAt: string | null;
  status: string;
  generatorVersion: number;
  createdAt: string;
  completedAt: string | null;
  completedByAttemptId: number | null;
}

export interface ProposalPlan {
  date: string;
  createdAt: string;
  generatorVersion: number;
  items: readonly ProposalItem[];
  pitfalls: readonly PitfallStat[];
}

export interface ProposalRenderContext {
  notesByNode?: ReadonlyMap<string, readonly string[]>;
  existingAnalyses?: ReadonlySet<string>;
}

export interface ExistingProposalNote {
  path: string;
  itemIds: readonly number[];
}

export interface ExportProposalItem {
  path: string;
  itemIds: readonly number[];
  status: WriteVaultResult;
}

export interface ExportProposalsResult {
  items: readonly ExportProposalItem[];
  warnings: readonly NotesWarning[];
}

export interface ExportNewProposalOptions {
  db: Kysely<Database>;
  vault: string;
  taxonomy: Taxonomy;
  itemIds: readonly number[];
  dryRun?: boolean;
}

export interface SyncProposalsOptions {
  db: Kysely<Database>;
  vault: string;
  taxonomy: Taxonomy;
  dryRun?: boolean;
}

/** First free `Propostas/<date>.md`, `Propostas/<date>-2.md`, ... (NFC-aware). */
export function nextProposalPath(_date: string, _existingPaths: ReadonlySet<string>): string {
  throw new Error("todo");
}

/** Deterministic Markdown note for one study plan proposal. */
export function renderProposalNote(_plan: ProposalPlan, _context?: ProposalRenderContext): string {
  throw new Error("todo");
}

/** Existing `generated_by: lubu` notes in `Propostas/` with valid `item_ids`. */
export function listProposalNotes(_vault: string): ExistingProposalNote[] {
  throw new Error("todo");
}

/** Rewrites existing `generated_by: lubu` proposal notes from their own `item_ids`. */
export function syncExistingProposals(
  _options: SyncProposalsOptions,
): Promise<ExportProposalsResult> {
  throw new Error("todo");
}

/** Syncs existing proposal notes (e.g. expired) and writes a new note for `itemIds`. */
export function exportNewProposal(
  _options: ExportNewProposalOptions,
): Promise<ExportProposalsResult> {
  throw new Error("todo");
}

/** Updates existing proposal notes and exports uncovered plans grouped from `plan_item`. */
export function exportAllProposals(_options: SyncProposalsOptions): Promise<ExportProposalsResult> {
  throw new Error("todo");
}
