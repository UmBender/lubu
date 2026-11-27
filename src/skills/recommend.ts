import { CF_SITE_URL } from "../judges/codeforces.ts";
import { CSES_SITE_URL } from "../judges/cses.ts";
import { mapTag } from "../taxonomy/taxonomy.ts";
import type { Taxonomy } from "../taxonomy/types.ts";
import { clampRating } from "./difficulty.ts";
import { SUGGESTION_OFFSETS } from "./params.ts";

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

export function suggestionTargets(estimate: number): number[] {
  const center = Math.round(estimate / 100) * 100;
  return SUGGESTION_OFFSETS.map((d) => clampRating(center + d));
}

const contestNumber = (contestId: string) => contestId.replace(/^cf:/, "");

export function cfProblemUrl(contestId: string, idx: string): string {
  return `${CF_SITE_URL}/contest/${contestNumber(contestId)}/problem/${idx}`;
}

export function csesProblemUrl(code: string): string {
  return `${CSES_SITE_URL}/problemset/task/${code}`;
}

/** Node → catalog problems whose tags map to it or to a descendant. */
export function buildTagIndex(
  catalog: readonly CatalogEntry[],
  taxonomy: Taxonomy,
): Map<string, CatalogEntry[]> {
  const index = new Map<string, CatalogEntry[]>();
  for (const entry of catalog) {
    const nodes = new Set<string>();
    for (const tag of entry.tags) {
      for (const mapped of mapTag(taxonomy, "codeforces", tag) ?? []) {
        let id: string | null = mapped;
        while (id !== null) {
          nodes.add(id);
          id = taxonomy.nodes.get(id)?.parent ?? null;
        }
      }
    }
    for (const id of nodes) {
      const list = index.get(id);
      if (list === undefined) index.set(id, [entry]);
      else list.push(entry);
    }
  }
  return index;
}

/** Newest contest first, then the most solved, then the letter, then code. */
export function compareCatalogEntries(a: CatalogEntry, b: CatalogEntry): number {
  const contest =
    Number(contestNumber(b.contestId ?? "")) - Number(contestNumber(a.contestId ?? ""));
  if (contest !== 0) return contest;
  const solved = (b.solvedCount ?? -1) - (a.solvedCount ?? -1);
  if (solved !== 0) return solved;
  if ((a.idx ?? "") !== (b.idx ?? "")) return (a.idx ?? "") < (b.idx ?? "") ? -1 : 1;
  return a.code < b.code ? -1 : a.code > b.code ? 1 : 0;
}

/** Picks exact target first, else closest to rawTarget within tolerance, skipping taken. */
export function pickCatalogEntry(
  candidates: readonly CatalogEntry[],
  target: number,
  rawTarget: number,
  tolerance: number,
  taken: ReadonlySet<string>,
): CatalogEntry | null {
  const usable = candidates.filter(
    (e) =>
      e.rating !== null &&
      e.contestId !== null &&
      e.idx !== null &&
      !taken.has(`cf:${e.code}`) &&
      Math.abs(e.rating - target) <= tolerance,
  );
  usable.sort((a, b) => {
    const exact = (a.rating === target ? 0 : 1) - (b.rating === target ? 0 : 1);
    if (exact !== 0) return exact;
    const dist = Math.abs((a.rating ?? 0) - rawTarget) - Math.abs((b.rating ?? 0) - rawTarget);
    if (dist !== 0) return dist;
    return compareCatalogEntries(a, b);
  });
  return usable[0] ?? null;
}

/**
 * One problem per target; problems in `taken` are skipped, and each pick
 * joins it, so a shared set keeps a problem out of every later node.
 */
export function suggest(
  estimate: number,
  nodeId: string,
  index: ReadonlyMap<string, readonly CatalogEntry[]>,
  attempted: ReadonlySet<string>,
  taken: Set<string> = new Set(),
): Suggestion[] {
  const candidates = (index.get(nodeId) ?? [])
    .filter(
      (e) =>
        e.rating !== null &&
        e.contestId !== null &&
        e.idx !== null &&
        !attempted.has(`cf:${e.code}`),
    )
    .sort(compareCatalogEntries);
  return suggestionTargets(estimate).map((target) => {
    const best = candidates.find((e) => e.rating === target && !taken.has(`cf:${e.code}`));
    if (best === undefined) return { target, problem: null };
    taken.add(`cf:${best.code}`);
    return {
      target,
      problem: {
        id: `cf:${best.code}`,
        name: best.name,
        rating: target,
        url: cfProblemUrl(best.contestId ?? "", best.idx ?? ""),
      },
    };
  });
}
