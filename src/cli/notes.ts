import type { Dimension, Taxonomy } from "../taxonomy/types.ts";
import type { UserConfig } from "../store/config.ts";
import type { Output, ProgramDeps } from "./program.ts";

// `lubu notes` and the vault notes shown by skills and plan (ADR-T25-1).

export interface NotesOptions {
  missing?: boolean;
  dimension: Dimension;
  minEvidence: number;
}

/** `lubu notes`: node → notes, or the nodes with evidence and no note. */
export async function notesCommand(
  io: Output,
  deps: ProgramDeps,
  options: NotesOptions,
): Promise<void> {
  void io;
  void deps;
  void options;
  await Promise.resolve();
  throw new Error("todo");
}

/**
 * The notes of each node for skills and plan, or undefined when `notes` is
 * not set. A vault that cannot be read is a warning, never an error.
 */
export function notesForReport(
  io: Output,
  deps: ProgramDeps,
  config: UserConfig,
  dataDir: string,
  taxonomy: Taxonomy,
): ReadonlyMap<string, readonly string[]> | undefined {
  void io;
  void deps;
  void config;
  void dataDir;
  void taxonomy;
  throw new Error("todo");
}
