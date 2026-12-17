import { chmodSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { isSeq, parseDocument, YAMLSeq } from "yaml";
import { parseOverrides, type Override } from "./config.ts";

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

/** The attempts made from a file of the comp (the others have no `source_ref` to speak of). */
const COMP_ORIGINS: ReadonlySet<string> = new Set(["comp", "commit", "submit"]);

/** The comp files (relative, distinct, sorted) the attempts were made from. */
export function compPathsOf(attempts: readonly AttemptFile[]): string[] {
  const paths = new Set<string>();
  for (const { origin, source_ref } of attempts) {
    if (!COMP_ORIGINS.has(origin) || source_ref === null || source_ref === "") continue;
    // An absolute path is a file outside the comp.
    if (source_ref.startsWith("/")) continue;
    paths.add(source_ref);
  }
  return [...paths].sort();
}

function describeOverride(existing: Override): string {
  if (existing.ignore) return "ignore: true";
  if (existing.problem !== null) return `problem: ${existing.problem}`;
  return `contest: ${existing.contest ?? "?"}`;
}

/**
 * Splits the wanted entries into the ones to add and the ones already there.
 * Throws an `OverrideConflictError` for a path the file gives another identity.
 */
export function planOverrideEntries(
  existing: readonly Override[],
  wanted: readonly NewOverride[],
): OverridePlan {
  const plan: OverridePlan = { add: [], present: [] };
  for (const entry of wanted) {
    const same = existing.find((o) => o.path === entry.path);
    if (same === undefined) {
      plan.add.push(entry);
    } else if (!same.ignore && same.problem === entry.problem && same.contest === null) {
      plan.present.push(entry);
    } else {
      throw new OverrideConflictError(
        `the overrides file already has an entry for ${entry.path} (${describeOverride(same)}), ` +
          `which is not ${entry.problem}: edit or remove it by hand first`,
      );
    }
  }
  return plan;
}

/**
 * The text of an overrides file with the entries added at the end of the list,
 * everything else untouched. Throws when the result is not a valid overrides file.
 */
export function appendOverrides(text: string, entries: readonly NewOverride[]): string {
  if (entries.length === 0) return text;
  // The file must be valid before and after: a bad file is never "fixed" by a guess.
  parseOverrides(text);
  const doc = parseDocument(text);
  const found = doc.get("overrides", true);
  const list = isSeq(found) ? found : new YAMLSeq();
  if (!isSeq(found)) doc.set("overrides", list);
  // `overrides: []` is a flow list: the entries would end up on one line.
  if (list.items.length === 0) list.flow = false;
  for (const entry of entries) {
    list.add(doc.createNode({ path: entry.path, problem: entry.problem, reason: entry.reason }));
  }
  const result = doc.toString({ lineWidth: 0 });
  parseOverrides(result);
  return result;
}

/** Writes `text` to `path` through a temporary file in the same folder, then renames it. */
export function writeOverridesFile(path: string, text: string): void {
  const temporary = join(dirname(path), `.${basename(path)}.${process.pid}.tmp`);
  try {
    writeFileSync(temporary, text);
    try {
      chmodSync(temporary, statSync(path).mode & 0o777);
    } catch {
      // A new file keeps the default mode.
    }
    renameSync(temporary, path);
  } catch (error) {
    rmSync(temporary, { force: true });
    throw error;
  }
}
