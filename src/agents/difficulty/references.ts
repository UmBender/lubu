import type { Taxonomy } from "../../taxonomy/types.ts";

export const REF_COUNT = 6;
export const REF_CODE_LIMIT_BYTES = 6 * 1024;
export const REF_BAND = 400;

export interface SolvedCfRef {
  problemId: string;
  title: string | null;
  rating: number;
  nodes: ReadonlySet<string>;
  language: string | null;
  code: string;
  truncated: boolean;
}

export interface Reference {
  problemId: string;
  title: string | null;
  rating: number;
  language: string | null;
  code: string;
  truncated: boolean;
}

/** Deterministic reference picker around `center` from solved CF problems. */
export function selectReferences(
  _targetId: string,
  _targetNodes: ReadonlySet<string>,
  _pool: readonly SolvedCfRef[],
  _center: number,
  _taxonomy: Taxonomy,
): Reference[] {
  throw new Error("todo");
}
