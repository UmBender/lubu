import type { RawTaxonomy } from "./schema.ts";
import { normalizeTag } from "./tags.ts";
import {
  LEVELS,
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
  const mapping = (source: MappingSource) =>
    new Map(Object.entries(raw.mappings[source]).map(([tag, ids]) => [normalizeTag(tag), ids]));
  return {
    ok: true,
    taxonomy: {
      version: raw.version,
      nodes: new Map(flatten(raw).map((node) => [node.id, node])),
      mappings: {
        codeforces: mapping("codeforces"),
        cses: mapping("cses"),
        atcoder: mapping("atcoder"),
      },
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
    // A valid taxonomy has replaced_by exactly on deprecated nodes.
    const note = node.replacedBy === null ? "" : ` (obsoleto, use ${node.replacedBy})`;
    text += `${"  ".repeat(depth)}${node.id}  ${node.name}${note}\n`;
  }
  return text;
}
