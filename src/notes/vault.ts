import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import type { Taxonomy } from "../taxonomy/types.ts";
import { lubuIds } from "./frontmatter.ts";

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

/** Code-unit order, the same on every file system and locale. */
export function compareCodeUnits(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** Links each note to the taxonomy nodes of its `lubu:` ids. */
export function indexNotes(files: readonly VaultFile[], taxonomy: Taxonomy): NotesIndex {
  const notesOf = new Map<string, Set<string>>();
  const linked = new Set<string>();
  const warnings: NotesWarning[] = [];
  for (const file of files) {
    const path = file.path.normalize("NFC");
    const result = lubuIds(file.text);
    if (result.kind === "none") continue;
    if (result.kind === "invalid") {
      warnings.push({ path, message: result.message });
      continue;
    }
    for (const id of result.ids) {
      const node = taxonomy.nodes.get(id);
      let target: string | null = id;
      if (node === undefined) {
        warnings.push({ path, message: `unknown taxonomy id "${id}"` });
        target = null;
      } else if (node.deprecated) {
        target = node.replacedBy;
        const instead = target === null ? "" : `, linked to "${target}"`;
        warnings.push({ path, message: `taxonomy id "${id}" is obsolete${instead}` });
      }
      if (target === null) continue;
      const notes = notesOf.get(target) ?? new Set<string>();
      notes.add(path);
      notesOf.set(target, notes);
      linked.add(path);
    }
  }
  const byNode = new Map<string, readonly string[]>();
  for (const id of taxonomy.nodes.keys()) {
    const notes = notesOf.get(id);
    if (notes !== undefined) byNode.set(id, [...notes].sort(compareCodeUnits));
  }
  warnings.sort(
    (a, b) => compareCodeUnits(a.path, b.path) || compareCodeUnits(a.message, b.message),
  );
  return { byNode, linked: linked.size, warnings };
}

export interface VaultEntry {
  /** Relative, NFC, with `/`. */
  path: string;
  /** The name on disk, which may not be NFC. */
  file: string;
}

export function walkVault(root: string): VaultEntry[] {
  const skipped = new Set<string>(LUBU_VAULT_FOLDERS);
  const entries: VaultEntry[] = [];
  const walk = (dir: string, prefix: string): void => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const name = entry.name.normalize("NFC");
      if (name.startsWith(".")) continue;
      const file = join(dir, entry.name);
      // Symbolic links are neither files nor folders here: never followed.
      if (entry.isDirectory()) {
        if (prefix === "" && skipped.has(name)) continue;
        walk(file, `${prefix}${name}/`);
      } else if (entry.isFile() && name.endsWith(".md")) {
        entries.push({ path: `${prefix}${name}`, file });
      }
    }
  };
  walk(root, "");
  return entries.sort((a, b) => compareCodeUnits(a.path, b.path));
}

/** The `*.md` files of the vault, relative, NFC, sorted by code unit. */
export function listVaultNotes(root: string): string[] {
  return walkVault(root).map((entry) => entry.path);
}

/** Reads the vault; throws when the folder is missing or is not a folder. */
export function readVault(root: string, taxonomy: Taxonomy): NotesIndex {
  const stat = statSync(root, { throwIfNoEntry: false });
  if (stat === undefined) throw new Error(`notes folder not found: ${root}`);
  if (!stat.isDirectory()) throw new Error(`notes folder is not a folder: ${root}`);
  const files = walkVault(root).map((entry) => ({
    path: entry.path,
    text: readFileSync(entry.file, "utf8"),
  }));
  return indexNotes(files, taxonomy);
}

/** `nota: a.md` or `notas: a.md · b.md`. */
export function formatNoteRefs(paths: readonly string[]): string {
  return `${paths.length === 1 ? "nota" : "notas"}: ${paths.join(" · ")}`;
}

export function formatNotesWarning(warning: NotesWarning): string {
  return `warning: notes: ${warning.path}: ${warning.message}`;
}
