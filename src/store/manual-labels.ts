import type { Kysely } from "kysely";
import type { Taxonomy } from "../taxonomy/types.ts";
import type { Database, LABEL_ROLES, LABEL_SOURCES } from "./schema.ts";

type LabelSource = (typeof LABEL_SOURCES)[number];
type LabelRole = (typeof LABEL_ROLES)[number];

// The labels a person declares for a problem: `source = 'manual'`, which wins
// over `agent` and `judge-tag` (ADR-T03-3, ADR-T19d-1).

/** A refusal: the message says why, and nothing was changed. */
export class ManualLabelError extends Error {}

/** The nodes a person declares: the primaries and the secondaries. */
export interface ManualLabelSet {
  primary: readonly string[];
  secondary: readonly string[];
}

export interface ManualLabelOptions {
  taxonomy: Taxonomy;
  /** ISO 8601, the `created_at` of the rows it inserts. */
  now: string;
}

/** What `replaceManualLabels` did to the manual rows of a problem. */
export interface ManualLabelChange {
  added: number;
  removed: number;
}

/** One label of a problem. */
export interface LabelLine {
  role: LabelRole;
  node: string;
  confidence: number;
}

export type LabelsBySource = Record<LabelSource, LabelLine[]>;

/** The reasons a set breaks the rules of ADR-T03-3, one per line; empty when valid. */
export function validateManualLabels(_taxonomy: Taxonomy, _labels: ManualLabelSet): string[] {
  throw new Error("todo");
}

/** Fails with `ManualLabelError` unless the problem row exists. */
export function requireProblem(_db: Kysely<Database>, _problemId: string): Promise<void> {
  return Promise.reject(new Error("todo"));
}

/** The labels of a problem by source, primaries first, then by node id. */
export function labelsBySource(_db: Kysely<Database>, _problemId: string): Promise<LabelsBySource> {
  return Promise.reject(new Error("todo"));
}

/**
 * Makes the manual labels of the problem exactly this set, in one transaction,
 * writing only the difference. The rows of other sources are never touched.
 */
export function replaceManualLabels(
  _db: Kysely<Database>,
  _problemId: string,
  _labels: ManualLabelSet,
  _options: ManualLabelOptions,
): Promise<ManualLabelChange> {
  return Promise.reject(new Error("todo"));
}

/** Deletes the manual labels of the problem and returns how many there were. */
export function clearManualLabels(_db: Kysely<Database>, _problemId: string): Promise<number> {
  return Promise.reject(new Error("todo"));
}
