import type { RawTaxonomy } from "./schema.ts";
import { normalizeTag } from "./tags.ts";
import {
  LEVELS,
  MAPPING_SOURCES,
  type BuildResult,
  type Dimension,
  type MappingSource,
  type Taxonomy,
} from "./types.ts";
import { flatten, validateTaxonomy } from "./validate.ts";

export * from "./types.ts";
export { normalizeTag } from "./tags.ts";

/** Validates and indexes a parsed taxonomy. */
export function buildTaxonomy(raw: RawTaxonomy): BuildResult {
  const errors = validateTaxonomy(raw);
  if (errors.length > 0) return { ok: false, errors };
  const mappings = Object.fromEntries(
    MAPPING_SOURCES.map((source) => [
      source,
      new Map(Object.entries(raw.mappings[source]).map(([tag, ids]) => [normalizeTag(tag), ids])),
    ]),
  ) as Taxonomy["mappings"];
  return {
    ok: true,
    taxonomy: {
      version: raw.version,
      nodes: new Map(flatten(raw).map((node) => [node.id, node])),
      mappings,
    },
  };
}

/** Nodes an external tag maps to; `undefined` when the tag is not mapped. */
export function mapTag(
  taxonomy: Taxonomy,
  source: MappingSource,
  tag: string,
): readonly string[] | undefined {
  return taxonomy.mappings[source].get(normalizeTag(tag));
}

/** One line per node, `id  name`, indented two spaces per level. */
export function renderTree(taxonomy: Taxonomy, dimension: Dimension): string {
  let text = "";
  for (const node of taxonomy.nodes.values()) {
    if (node.dimension !== dimension) continue;
    const depth = node.level === null ? 0 : LEVELS.indexOf(node.level);
    const note = node.deprecated ? ` (obsoleto, use ${node.replacedBy ?? "?"})` : "";
    text += `${"  ".repeat(depth)}${node.id}  ${node.name}${note}\n`;
  }
  return text;
}
