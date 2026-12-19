import type { Taxonomy } from "../taxonomy/types.ts";

// The owner's notes vault, read only (ADR-T25-1).

/** Top folders of the vault that belong to lubu and are never read as notes. */
export const LUBU_VAULT_FOLDERS = ["Análises", "Propostas"] as const;

export interface VaultFile {
  /** Relative to the vault, with `/`. */
  path: string;
  text: string;
}

export interface NotesWarning {
  path: string;
  message: string;
}

export interface NotesIndex {
  /** Node id → note paths, sorted; nodes in taxonomy order. */
  byNode: ReadonlyMap<string, readonly string[]>;
  /** Notes linked to at least one node. */
  linked: number;
  /** Sorted by path, then message. */
  warnings: readonly NotesWarning[];
}

/** Links each note to the taxonomy nodes of its `lubu:` ids. */
export function indexNotes(files: readonly VaultFile[], taxonomy: Taxonomy): NotesIndex {
  void files;
  void taxonomy;
  throw new Error("todo");
}

/** The `*.md` files of the vault, relative, NFC, sorted by code unit. */
export function listVaultNotes(root: string): string[] {
  void root;
  throw new Error("todo");
}

/** Reads the vault; throws when the folder is missing or is not a folder. */
export function readVault(root: string, taxonomy: Taxonomy): NotesIndex {
  void root;
  void taxonomy;
  throw new Error("todo");
}

/** `nota: a.md` or `notas: a.md · b.md`. */
export function formatNoteRefs(paths: readonly string[]): string {
  void paths;
  throw new Error("todo");
}

export function formatNotesWarning(warning: NotesWarning): string {
  void warning;
  throw new Error("todo");
}
