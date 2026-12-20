import { formatNoteRefs } from "../notes/vault.ts";
import type { PitfallStat } from "../skills/pitfalls.ts";
import type { PlanGeneration } from "./plan.ts";
import type { CandidateCounts, CompletedPlanItem, PlanItemView } from "./types.ts";

// CLI formatting for lubu plan (ADR-T10-1).

export interface RenderPendingInput {
  completed: readonly CompletedPlanItem[];
  pending: readonly PlanItemView[];
  counts?: CandidateCounts;
  /** Recurring pitfalls for the footer (ADR-T07e-1). */
  pitfalls?: readonly PitfallStat[];
  /** Node id → vault notes, shown on weak-topic items (ADR-T25-1). */
  notes?: ReadonlyMap<string, readonly string[]> | undefined;
}

export interface RenderGeneratedInput {
  generation: PlanGeneration;
  savedItems?: readonly PlanItemView[];
  completed?: readonly CompletedPlanItem[];
  expired?: number;
  dryRun: boolean;
  report: boolean;
  /** Recurring pitfalls for the footer (ADR-T07e-1). */
  pitfalls?: readonly PitfallStat[];
  /** Node id → vault notes, shown on weak-topic items (ADR-T25-1). */
  notes?: ReadonlyMap<string, readonly string[]> | undefined;
}

const r = (x: number) => String(Math.round(x));

function countsLine(counts: CandidateCounts): string {
  return `candidates: upsolve ${counts.upsolve} · weak-topic ${counts["weak-topic"]} · review ${counts.review} · new-problem ${counts["new-problem"]}`;
}

/** One recurring pitfall summary entry, shared by CLI output and vault proposals. */
export function formatPitfallStat(p: PitfallStat, lastLabel = "last"): string {
  return `${p.nodeId} ×${p.count}${p.lastAt === null ? "" : ` (${lastLabel} ${p.lastAt.slice(0, 10)})`}`;
}

/** Teaches the recall command only when at least one saved review item is pending (ADR-T12f-1). */
function reviewRecallHintLines(items: readonly { kind: string }[]): string[] {
  if (!items.some((item) => item.kind === "review")) return [];
  return ["to answer a review item: lubu review --recall <id>"];
}

/** The footer line of recurring pitfalls, or no lines at all (ADR-T07e-1). */
function pitfallLines(pitfalls: readonly PitfallStat[] | undefined): string[] {
  if (pitfalls === undefined || pitfalls.length === 0) return [];
  const parts = pitfalls.map((p) => formatPitfallStat(p));
  return [`recurring pitfalls: ${parts.join(" · ")}`];
}

function formatCompletedLines(completed: readonly CompletedPlanItem[]): string[] {
  return completed.map(
    (c) =>
      `completed #${c.id} ${c.problemId} [${c.kind}] (attempt #${c.attemptId}, ${c.completedAt.slice(0, 10)})`,
  );
}

type NotesByNode = ReadonlyMap<string, readonly string[]> | undefined;

/** The vault notes of a weak-topic item's node (ADR-T25-1); other kinds never show one. */
function itemNotes(kind: string, nodeId: string | null, notes: NotesByNode): readonly string[] {
  if (kind !== "weak-topic" || nodeId === null) return [];
  return notes?.get(nodeId) ?? [];
}

function formatItemLines(
  label: string,
  kind: string,
  problemId: string | null,
  name: string | null,
  url: string | null,
  reason: string,
  notes: readonly string[],
): string[] {
  const title = name === null ? "" : ` — ${name}`;
  const head = `${label} [${kind}] ${problemId ?? "(none)"}${title}`;
  const lines = [head];
  if (url !== null) lines.push(`  ${url}`);
  lines.push(`  ${reason}`);
  if (notes.length > 0) lines.push(`  ${formatNoteRefs(notes)}`);
  return lines;
}

export function renderPendingPlan(input: RenderPendingInput): string {
  const lines: string[] = [...formatCompletedLines(input.completed)];
  if (input.pending.length === 0) {
    lines.push("no pending plan items (run `lubu plan --new` to generate one)");
  } else {
    lines.push(`pending plan (${input.pending.length} items)`);
    for (const item of input.pending) {
      lines.push(
        ...formatItemLines(
          `#${item.id}`,
          item.kind,
          item.problemId,
          item.name,
          item.url,
          item.reason,
          itemNotes(item.kind, item.nodeId, input.notes),
        ),
      );
    }
    lines.push(...reviewRecallHintLines(input.pending));
  }
  lines.push(...pitfallLines(input.pitfalls));
  if (input.counts !== undefined) lines.push(countsLine(input.counts));
  return `${lines.join("\n")}\n`;
}

export function renderGeneratedPlan(input: RenderGeneratedInput): string {
  const { generation } = input;
  const lines: string[] = [];
  if (input.completed !== undefined && input.completed.length > 0) {
    lines.push(...formatCompletedLines(input.completed));
  }
  lines.push(
    `study plan v${generation.generatorVersion} · ${generation.generatedAt.slice(0, 10)} · practice ${r(generation.practiceEstimate)} ± ${r(generation.practiceUncertainty)} · contest ${r(generation.contestEstimate)} (Δ ${r(generation.contestOffset)})`,
  );
  if (input.expired !== undefined && input.expired > 0) {
    lines.push(
      `expired ${input.expired} previous pending ${input.expired === 1 ? "item" : "items"}`,
    );
  }
  const rows = input.savedItems;
  if (rows !== undefined) {
    if (rows.length === 0) {
      lines.push("no candidates available: run lubu sync judges and lubu classify first");
    }
    for (const item of rows) {
      lines.push(
        ...formatItemLines(
          `#${item.id}`,
          item.kind,
          item.problemId,
          item.name,
          item.url,
          item.reason,
          itemNotes(item.kind, item.nodeId, input.notes),
        ),
      );
    }
    lines.push(...reviewRecallHintLines(rows));
  } else {
    if (generation.items.length === 0) {
      lines.push("no candidates available: run lubu sync judges and lubu classify first");
    }
    generation.items.forEach((item, index) => {
      lines.push(
        ...formatItemLines(
          `#${index + 1}`,
          item.candidate.kind,
          item.candidate.problemId,
          item.candidate.name,
          item.candidate.url,
          item.reason,
          itemNotes(item.candidate.kind, item.candidate.nodeId, input.notes),
        ),
      );
    });
  }
  lines.push(...pitfallLines(input.pitfalls));
  if (input.report) lines.push(countsLine(generation.counts));
  if (input.dryRun) lines.push("dry run: nothing was written");
  return `${lines.join("\n")}\n`;
}

export function renderSkippedItem(item: PlanItemView): string {
  return `skipped #${item.id} [${item.kind}] ${item.problemId ?? "(none)"}\n`;
}
