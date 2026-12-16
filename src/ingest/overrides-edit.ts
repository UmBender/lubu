import type { Override } from "./config.ts";

// Appending identity overrides to data/comp-overrides.yaml (ADR-T19e-1).

/** What `lubu fix resolve --write-override` adds for one file of the comp. */
export interface NewOverride {
  /** A file of the comp, relative to its root. */
  path: string;
  /** The final problem id. */
  problem: string;
  reason: string;
}

/** An entry for the same file already says something else. */
export class OverrideConflictError extends Error {}

/** An attempt as far as the comp files of a problem are concerned. */
export interface AttemptFile {
  origin: string;
  source_ref: string | null;
}

export interface OverridePlan {
  /** Entries the file does not have yet. */
  add: NewOverride[];
  /** Entries the file already has, equal to the wanted ones. */
  present: NewOverride[];
}

/** The comp files (relative, distinct, sorted) the attempts were made from. */
export function compPathsOf(attempts: readonly AttemptFile[]): string[] {
  void attempts;
  throw new Error("todo");
}

/**
 * Splits the wanted entries into the ones to add and the ones already there.
 * Throws an `OverrideConflictError` for a path the file gives another identity.
 */
export function planOverrideEntries(
  existing: readonly Override[],
  wanted: readonly NewOverride[],
): OverridePlan {
  void existing;
  void wanted;
  throw new Error("todo");
}

/**
 * The text of an overrides file with the entries added at the end of the list,
 * everything else untouched. Throws when the result is not a valid overrides file.
 */
export function appendOverrides(text: string, entries: readonly NewOverride[]): string {
  void text;
  void entries;
  throw new Error("todo");
}

/** Writes `text` to `path` through a temporary file in the same folder, then renames it. */
export function writeOverridesFile(path: string, text: string): void {
  void path;
  void text;
  throw new Error("todo");
}
