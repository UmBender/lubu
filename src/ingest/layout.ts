// Folder layouts L1–L7 of ~/comp (docs/architecture/Inventário do comp.md).

export type LayoutId = "L1" | "L2" | "L3" | "L4" | "L5" | "L6" | "L7";

export interface PathLayout {
  path: string;
  layout: LayoutId;
  /** The folder of one contest, question, list item or study. */
  unit: string;
  /** Problem letter in a contest, uppercase ("A", "C1"), else null. */
  letter: string | null;
  /** Rank among the main-file shapes (0 is best), or null for an auxiliary file. */
  shape: number | null;
  /** Extension, lowercase. */
  ext: string;
}

/** Contest-like layouts; the others are question-like. */
export const CONTEST_LAYOUTS: ReadonlySet<LayoutId> = new Set(["L1", "L2", "L3", "L7"]);

/** The layout of a path, or null when it is outside every layout. */
export function classifyPath(path: string): PathLayout | null {
  void path;
  throw new Error("todo");
}

/**
 * One main file per problem (unit and letter): the best shape, then the
 * first extension of `extOrder`, then the path. The rest are auxiliary.
 */
export function pickMains(
  layouts: readonly PathLayout[],
  extOrder: readonly string[],
): { mains: PathLayout[]; auxiliary: PathLayout[] } {
  void layouts;
  void extOrder;
  throw new Error("todo");
}
