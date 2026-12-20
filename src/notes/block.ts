import type { Kysely } from "kysely";
import type { Database } from "../store/schema.ts";
import type { Taxonomy } from "../taxonomy/types.ts";
import type { NotesWarning } from "./vault.ts";

// Generated block between markers inside owner technique notes (ADR-T28-1).

export const BLOCK_START_MARKER = "<!-- lubu:start -->";
export const BLOCK_END_MARKER = "<!-- lubu:end -->";

export type SpliceResult = { ok: true; text: string } | { ok: false; reason: string };

export interface NodeSkillSnapshot {
  value: number;
  uncertainty: number | null;
  evidenceCount: number;
  computedAt: string;
}

export interface NodeSolvedProblem {
  id: string;
  site: string;
  code: string;
  name: string | null;
  solvedAt: string;
  /** Relative path `Análises/<site>/<code>.md` when the file exists in the vault, else null. */
  analysisPath: string | null;
}

export interface NodePitfallCount {
  nodeId: string;
  count: number;
}

export interface NodeBlockData {
  nodeId: string;
  nodeName: string;
  estimate: NodeSkillSnapshot | null;
  problems: readonly NodeSolvedProblem[];
  totalSolved: number;
  pitfalls: readonly NodePitfallCount[];
}

export interface NoteBlockItem {
  path: string;
  status: "changed" | "unchanged";
}

export interface RefusedNote {
  path: string;
  reason: string;
}

export interface LoadNoteBlockDataOptions {
  db: Kysely<Database>;
  vault: string;
  taxonomy: Taxonomy;
  nodeIds: readonly string[];
  problemLimit: number;
}

export interface ExportNoteBlocksOptions {
  db: Kysely<Database>;
  vault: string;
  taxonomy: Taxonomy;
  problemLimit?: number;
  dryRun?: boolean;
}

export interface ExportNoteBlocksResult {
  items: readonly NoteBlockItem[];
  refused: readonly RefusedNote[];
  warnings: readonly NotesWarning[];
}

/** Replaces the text between markers (or appends the block), preserving outside bytes verbatim. */
export function spliceLubuBlock(_text: string, _innerLines: readonly string[]): SpliceResult {
  throw new Error("todo");
}

/** Deterministic Markdown lines rendered between the lubu markers for a note's nodes. */
export function renderNoteBlock(
  _nodes: readonly NodeBlockData[],
  _notesByNode?: ReadonlyMap<string, readonly string[]>,
): string[] {
  throw new Error("todo");
}

/** Atomically updates an existing owner note inside the vault, never touching unchanged bytes. */
export function writeOwnerNote(
  _vault: string,
  _relPath: string,
  _content: string,
  _diskFile?: string,
): "changed" | "unchanged" {
  throw new Error("todo");
}

/** Loads latest skill estimate, solved problems and attempt pitfalls for each requested node. */
export function loadNoteBlockData(
  _options: LoadNoteBlockDataOptions,
): Promise<Map<string, NodeBlockData>> {
  throw new Error("todo");
}

/** Updates (or previews) the generated block in every vault note with `lubu:`. */
export function exportNoteBlocks(
  _options: ExportNoteBlocksOptions,
): Promise<ExportNoteBlocksResult> {
  throw new Error("todo");
}
