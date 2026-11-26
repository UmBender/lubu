export const DIMENSIONS = ["subject", "idea", "pitfall"] as const;
export type Dimension = (typeof DIMENSIONS)[number];

/** Levels of the subject hierarchy, by depth (index 0 = depth 1). */
export const LEVELS = ["area", "topic", "technique", "variation"] as const;
export type Level = (typeof LEVELS)[number];

export const MAPPING_SOURCES = ["codeforces", "cses", "atcoder"] as const;
export type MappingSource = (typeof MAPPING_SOURCES)[number];

export interface TaxonomyNode {
  id: string;
  dimension: Dimension;
  /** Subject level; null for ideas and pitfalls. */
  level: Level | null;
  parent: string | null;
  name: string;
  description: string;
  deprecated: boolean;
  replacedBy: string | null;
}

export interface Taxonomy {
  version: number;
  /** Every node, in file order. */
  nodes: ReadonlyMap<string, TaxonomyNode>;
  /** Per source: normalized tag (see `normalizeTag`) → node ids. */
  mappings: Readonly<Record<MappingSource, ReadonlyMap<string, readonly string[]>>>;
}

export type BuildResult = { ok: true; taxonomy: Taxonomy } | { ok: false; errors: string[] };
