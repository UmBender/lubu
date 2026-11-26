import { readFileSync } from "node:fs";
import { parse } from "yaml";
import { RawTaxonomySchema } from "./schema.ts";
import { buildTaxonomy } from "./taxonomy.ts";
import type { BuildResult, Taxonomy } from "./types.ts";

// data/ sits two levels up from both src/taxonomy/ and dist/taxonomy/.
export const TAXONOMY_PATH = new URL("../../data/taxonomy.yaml", import.meta.url);
export const ID_LOCK_PATH = new URL("../../data/taxonomy-ids.txt", import.meta.url);

/** Parses YAML text, checks its shape and its integrity. */
export function parseTaxonomy(text: string): BuildResult {
  let data: unknown;
  try {
    data = parse(text);
  } catch (error) {
    return { ok: false, errors: [`invalid YAML: ${String(error)}`] };
  }
  const shape = RawTaxonomySchema.safeParse(data);
  if (!shape.success) {
    return {
      ok: false,
      errors: shape.error.issues.map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`),
    };
  }
  return buildTaxonomy(shape.data);
}

/** The taxonomy file; throws with every error when it is invalid. */
export function loadTaxonomy(path: URL | string = TAXONOMY_PATH): Taxonomy {
  const result = parseTaxonomy(readFileSync(path, "utf8"));
  if (!result.ok) throw new Error(`invalid taxonomy ${String(path)}:\n${result.errors.join("\n")}`);
  return result.taxonomy;
}

/** Ids ever published (data/taxonomy-ids.txt), one per line; `#` starts a comment. */
export function readIdLock(path: URL | string = ID_LOCK_PATH): string[] {
  return readFileSync(path, "utf8")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "" && !line.startsWith("#"));
}
