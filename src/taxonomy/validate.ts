import type { RawFlatNode, RawSubject, RawTaxonomy } from "./schema.ts";
import { normalizeTag } from "./tags.ts";
import { LEVELS, MAPPING_SOURCES, type Dimension, type Level, type TaxonomyNode } from "./types.ts";

const KEBAB = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const PREFIX = { idea: "idea-", pitfall: "pit-" } as const;

function toNode(
  raw: RawSubject | RawFlatNode,
  dimension: Dimension,
  level: Level | null,
  parent: string | null,
): TaxonomyNode {
  return {
    id: raw.id,
    dimension,
    level,
    parent,
    name: raw.name,
    description: raw.description,
    deprecated: raw.deprecated ?? false,
    replacedBy: raw.replaced_by ?? null,
  };
}

/** Every node of the three dimensions, in file order, with parent and level. */
export function flatten(raw: RawTaxonomy): TaxonomyNode[] {
  const out: TaxonomyNode[] = [];
  const walk = (nodes: readonly RawSubject[], parent: string | null, depth: number): void => {
    for (const node of nodes) {
      // Deeper than a variation is an error (see validateTaxonomy); keep the last level.
      const level = LEVELS[Math.min(depth, LEVELS.length) - 1] as Level;
      out.push(toNode(node, "subject", level, parent));
      walk(node.children ?? [], node.id, depth + 1);
    }
  };
  walk(raw.subjects, null, 1);
  out.push(...raw.ideas.map((n) => toNode(n, "idea", null, null)));
  out.push(...raw.pitfalls.map((n) => toNode(n, "pitfall", null, null)));
  return out;
}

function depthErrors(nodes: readonly RawSubject[], depth: number): string[] {
  return nodes.flatMap((node) => [
    ...(depth > LEVELS.length
      ? [`"${node.id}" is at level ${depth}; the deepest level is ${LEVELS.length} (variation)`]
      : []),
    ...depthErrors(node.children ?? [], depth + 1),
  ]);
}

function idErrors(node: TaxonomyNode): string[] {
  if (!KEBAB.test(node.id)) return [`id "${node.id}" is not kebab-case ASCII`];
  if (node.dimension === "subject") {
    return Object.values(PREFIX).some((p) => node.id.startsWith(p))
      ? [`subject id "${node.id}" must not use the prefix of another dimension`]
      : [];
  }
  const prefix = PREFIX[node.dimension];
  return node.id.startsWith(prefix)
    ? []
    : [`${node.dimension} id "${node.id}" must start with "${prefix}"`];
}

function deprecationErrors(node: TaxonomyNode, byId: ReadonlyMap<string, TaxonomyNode>): string[] {
  const errors: string[] = [];
  if (node.deprecated && node.replacedBy === null) {
    errors.push(`"${node.id}" is deprecated but has no replaced_by`);
  }
  if (!node.deprecated && node.replacedBy !== null) {
    errors.push(`"${node.id}" has replaced_by but is not deprecated`);
  }
  if (node.replacedBy !== null) {
    const target = byId.get(node.replacedBy);
    if (target === undefined) {
      errors.push(`"${node.id}" is replaced by "${node.replacedBy}", which does not exist`);
    } else if (target.deprecated) {
      errors.push(`"${node.id}" is replaced by "${node.replacedBy}", which is deprecated`);
    }
  }
  return errors;
}

function mappingErrors(raw: RawTaxonomy, byId: ReadonlyMap<string, TaxonomyNode>): string[] {
  const errors: string[] = [];
  for (const source of MAPPING_SOURCES) {
    const seen = new Set<string>();
    for (const [tag, ids] of Object.entries(raw.mappings[source])) {
      const key = normalizeTag(tag);
      if (seen.has(key)) {
        errors.push(`mapping ${source} has "${tag}" twice (tags ignore case and spaces)`);
      }
      seen.add(key);
      for (const id of ids) {
        const target = byId.get(id);
        if (target === undefined) {
          errors.push(`mapping ${source} "${tag}" points to "${id}", which does not exist`);
        } else if (target.deprecated) {
          errors.push(`mapping ${source} "${tag}" points to "${id}", which is deprecated`);
        }
      }
    }
  }
  return errors;
}

/** Integrity errors (ids, depth, references, mappings); empty when valid. */
export function validateTaxonomy(raw: RawTaxonomy): string[] {
  const errors = depthErrors(raw.subjects, 1);
  const byId = new Map<string, TaxonomyNode>();
  for (const node of flatten(raw)) {
    if (byId.has(node.id)) errors.push(`duplicate id "${node.id}"`);
    else byId.set(node.id, node);
    errors.push(...idErrors(node));
  }
  for (const node of byId.values()) errors.push(...deprecationErrors(node, byId));
  errors.push(...mappingErrors(raw, byId));
  return errors;
}
