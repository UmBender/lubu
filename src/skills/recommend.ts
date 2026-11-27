import type { Taxonomy } from "../taxonomy/types.ts";

// Three unattempted Codeforces problems per node, to check an estimate.

export interface CatalogEntry {
  code: string;
  contestId: string | null;
  idx: string | null;
  name: string | null;
  rating: number | null;
  solvedCount: number | null;
  tags: readonly string[];
}

export interface SuggestedProblem {
  id: string;
  name: string | null;
  rating: number;
  url: string;
}

export interface Suggestion {
  target: number;
  problem: SuggestedProblem | null;
}

export function suggestionTargets(_estimate: number): number[] {
  throw new Error("todo");
}

export function cfProblemUrl(_contestId: string, _idx: string): string {
  throw new Error("todo");
}

/** Node → catalog problems whose tags map to it or to a descendant. */
export function buildTagIndex(
  _catalog: readonly CatalogEntry[],
  _taxonomy: Taxonomy,
): Map<string, CatalogEntry[]> {
  throw new Error("todo");
}

export function suggest(
  _estimate: number,
  _nodeId: string,
  _index: ReadonlyMap<string, readonly CatalogEntry[]>,
  _attempted: ReadonlySet<string>,
): Suggestion[] {
  throw new Error("todo");
}
