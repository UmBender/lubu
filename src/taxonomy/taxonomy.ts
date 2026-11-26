import type { RawTaxonomy } from "./schema.ts";
import type { BuildResult, Dimension, MappingSource, Taxonomy } from "./types.ts";

export * from "./types.ts";

/** Tags are matched ignoring case and surrounding spaces. */
export function normalizeTag(tag: string): string {
  void tag;
  throw new Error("todo");
}

/** Validates and indexes a parsed taxonomy. */
export function buildTaxonomy(raw: RawTaxonomy): BuildResult {
  void raw;
  throw new Error("todo");
}

/** Nodes an external tag maps to; `undefined` when the tag is not mapped. */
export function mapTag(
  taxonomy: Taxonomy,
  source: MappingSource,
  tag: string,
): readonly string[] | undefined {
  void [taxonomy, source, tag];
  throw new Error("todo");
}

/** One line per node, `id  name`, indented two spaces per level. */
export function renderTree(taxonomy: Taxonomy, dimension: Dimension): string {
  void [taxonomy, dimension];
  throw new Error("todo");
}
