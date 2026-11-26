import type { BuildResult, Taxonomy } from "./types.ts";

// data/ sits two levels up from both src/taxonomy/ and dist/taxonomy/.
export const TAXONOMY_PATH = new URL("../../data/taxonomy.yaml", import.meta.url);
export const ID_LOCK_PATH = new URL("../../data/taxonomy-ids.txt", import.meta.url);

/** Parses YAML text, checks its shape and its integrity. */
export function parseTaxonomy(text: string): BuildResult {
  void text;
  throw new Error("todo");
}

/** The taxonomy file; throws with every error when it is invalid. */
export function loadTaxonomy(path: URL | string = TAXONOMY_PATH): Taxonomy {
  void path;
  throw new Error("todo");
}

/** Ids ever published (data/taxonomy-ids.txt), one per line. */
export function readIdLock(path: URL | string = ID_LOCK_PATH): string[] {
  void path;
  throw new Error("todo");
}
