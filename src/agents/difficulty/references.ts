import { clampRating } from "../../skills/difficulty.ts";
import type { Taxonomy } from "../../taxonomy/types.ts";
import { truncateUtf8 } from "../classify/input.ts";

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

function ancestorsOf(nodes: ReadonlySet<string>, taxonomy: Taxonomy): Set<string> {
  const out = new Set<string>();
  for (const id of nodes) {
    let parent = taxonomy.nodes.get(id)?.parent ?? null;
    while (parent !== null) {
      if (!nodes.has(parent)) out.add(parent);
      parent = taxonomy.nodes.get(parent)?.parent ?? null;
    }
  }
  return out;
}

function hasAny(nodes: ReadonlySet<string>, wanted: ReadonlySet<string>): boolean {
  for (const id of nodes) {
    if (wanted.has(id)) return true;
  }
  return false;
}

function targetSlots(center: number): number[] {
  const step = (2 * REF_BAND) / (REF_COUNT - 1);
  return Array.from({ length: REF_COUNT }, (_, i) =>
    clampRating(Math.round(center - REF_BAND + i * step)),
  );
}

function fillSlots(
  candidates: readonly SolvedCfRef[],
  slots: readonly number[],
  openSlots: Set<number>,
  usedIds: Set<string>,
  picked: SolvedCfRef[],
): void {
  const available = candidates.filter((c) => !usedIds.has(c.problemId));
  while (openSlots.size > 0 && available.length > 0) {
    let bestSlot = -1;
    let bestIdx = -1;
    let bestDist = Infinity;
    for (const slotIdx of [...openSlots].sort((a, b) => a - b)) {
      const target = slots[slotIdx] ?? 1500;
      for (let i = 0; i < available.length; i++) {
        const candidate = available[i];
        if (candidate === undefined) continue;
        const dist = Math.abs(candidate.rating - target);
        const best = available[bestIdx];
        if (
          dist < bestDist ||
          (dist === bestDist &&
            (slotIdx < bestSlot ||
              (slotIdx === bestSlot && best !== undefined && candidate.problemId < best.problemId)))
        ) {
          bestDist = dist;
          bestSlot = slotIdx;
          bestIdx = i;
        }
      }
    }
    if (bestSlot === -1 || bestIdx === -1) break;
    const chosen = available.splice(bestIdx, 1)[0];
    if (chosen === undefined) break;
    openSlots.delete(bestSlot);
    usedIds.add(chosen.problemId);
    picked.push(chosen);
  }
}

/**
 * Deterministically picks up to 6 solved CF problems around `center`:
 * target nodes first, then parent/ancestor nodes, then any solved CF in the
 * band [center - 400, center + 400], then outside the band if needed.
 */
export function selectReferences(
  targetId: string,
  targetNodes: ReadonlySet<string>,
  pool: readonly SolvedCfRef[],
  center: number,
  taxonomy: Taxonomy,
): Reference[] {
  const eligible = pool.filter((r) => r.problemId !== targetId);
  if (eligible.length === 0) return [];

  const ancestors = ancestorsOf(targetNodes, taxonomy);
  const lo = center - REF_BAND;
  const hi = center + REF_BAND;
  const inBand = (r: SolvedCfRef) => r.rating >= lo && r.rating <= hi;

  const tier1: SolvedCfRef[] = [];
  const tier2: SolvedCfRef[] = [];
  const tier3: SolvedCfRef[] = [];
  for (const r of eligible) {
    if (hasAny(r.nodes, targetNodes)) tier1.push(r);
    else if (hasAny(r.nodes, ancestors)) tier2.push(r);
    else tier3.push(r);
  }

  const phases: SolvedCfRef[][] = [
    tier1.filter(inBand),
    tier2.filter(inBand),
    tier3.filter(inBand),
    tier1.filter((r) => !inBand(r)),
    tier2.filter((r) => !inBand(r)),
    tier3.filter((r) => !inBand(r)),
  ];

  const slots = targetSlots(center);
  const openSlots = new Set(slots.map((_, i) => i));
  const usedIds = new Set<string>();
  const picked: SolvedCfRef[] = [];
  for (const phase of phases) {
    if (openSlots.size === 0) break;
    fillSlots(phase, slots, openSlots, usedIds, picked);
  }

  return picked
    .sort((a, b) =>
      a.rating !== b.rating
        ? a.rating - b.rating
        : a.problemId < b.problemId
          ? -1
          : a.problemId > b.problemId
            ? 1
            : 0,
    )
    .map((r) => {
      const truncated = truncateUtf8(r.code, REF_CODE_LIMIT_BYTES);
      return {
        problemId: r.problemId,
        title: r.title,
        rating: r.rating,
        language: r.language,
        code: truncated.text,
        truncated: r.truncated || truncated.truncated,
      };
    });
}
