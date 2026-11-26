import type { RawTaxonomy } from "./schema.ts";
import type { TaxonomyNode } from "./types.ts";

/** Every node of the three dimensions, in file order, with parent and level. */
export function flatten(raw: RawTaxonomy): TaxonomyNode[] {
  void raw;
  throw new Error("todo");
}

/** Integrity errors (ids, depth, references, mappings); empty when valid. */
export function validateTaxonomy(raw: RawTaxonomy): string[] {
  void raw;
  throw new Error("todo");
}
