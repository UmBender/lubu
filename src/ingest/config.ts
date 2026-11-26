import { z } from "zod";

// The versioned rules and overrides of the comp import (ADR-T02-1):
// data/comp-import.yaml and data/comp-overrides.yaml.

// data/ sits two levels up from both src/ingest/ and dist/ingest/.
export const IMPORT_RULES_PATH = new URL("../../data/comp-import.yaml", import.meta.url);
export const OVERRIDES_PATH = new URL("../../data/comp-overrides.yaml", import.meta.url);

export type ExcludeKind = "root" | "dir" | "file" | "commit";

export interface ExcludeRule {
  kind: ExcludeKind;
  value: string;
  reason: string;
  /** Real paths the rule excludes (path rules only). */
  examples: string[];
  /** The commit subject (commit rules only). */
  subject: string | null;
}

export interface Language {
  ext: string;
  name: string;
}

export interface ImportRules {
  /** Source extensions, in order of preference. */
  languages: Language[];
  exclude: ExcludeRule[];
}

/** A problem or contest id, `<site>:<code>` (ADR-T03-2). */
export const ProblemId = z.string().regex(/^[a-z][a-z0-9]*:[A-Za-z0-9][A-Za-z0-9_.-]*$/);

export interface Override {
  /** A file or folder of the repository, without a trailing slash. */
  path: string;
  ignore: boolean;
  problem: string | null;
  contest: string | null;
  name: string | null;
  url: string | null;
  reason: string;
}

/** Parses data/comp-import.yaml; throws naming the bad field. */
export function parseImportRules(text: string): ImportRules {
  void text;
  throw new Error("todo");
}

export function loadImportRules(path: URL | string = IMPORT_RULES_PATH): ImportRules {
  void path;
  throw new Error("todo");
}

/** Parses data/comp-overrides.yaml; throws naming the bad field. */
export function parseOverrides(text: string): Override[] {
  void text;
  throw new Error("todo");
}

export function loadOverrides(path: URL | string = OVERRIDES_PATH): Override[] {
  void path;
  throw new Error("todo");
}

/** Whether a root, dir or file rule covers `path` (commit rules never do). */
export function ruleMatches(rule: ExcludeRule, path: string): boolean {
  void rule;
  void path;
  throw new Error("todo");
}

/** The first root, dir or file rule that excludes `path`. */
export function pathExclusion(path: string, rules: ImportRules): ExcludeRule | null {
  void path;
  void rules;
  throw new Error("todo");
}

/** The commit rule whose hash prefix matches `hash`. */
export function commitExclusion(hash: string, rules: ImportRules): ExcludeRule | null {
  void hash;
  void rules;
  throw new Error("todo");
}

/** The override with the longest path that is `path` or one of its folders. */
export function findOverride(path: string, overrides: readonly Override[]): Override | null {
  void path;
  void overrides;
  throw new Error("todo");
}
