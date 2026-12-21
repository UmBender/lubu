import type { Taxonomy } from "../../taxonomy/types.ts";
import { formatContestTimingBody, formatPeerBenchmarks, type ContestTiming } from "./input.ts";
import { describeVerification, type Verification } from "./verify.ts";

// Prompt rendering for `lubu eval` (T07a, ADR-T07a-1, T29, T30).

export interface EvalPromptInput {
  problemId: string;
  problemName: string | null;
  verdict: string;
  language: string | null;
  code: string;
  writeup: string | null;
  verification: Verification;
  contestTiming: ContestTiming | null;
  taxonomy: Taxonomy;
}

function renderContestTimingLine(timing: ContestTiming): string {
  const summary = formatContestTimingBody(timing);
  if (timing.slow === true) {
    return `Contest timing: ${summary} — slower than the student's personal p75; examine what caused the delay even if the solution passed.`;
  }
  return `Contest timing: ${summary}`;
}

export function renderEvalPrompt(input: EvalPromptInput): string {
  const pitfalls = [...input.taxonomy.nodes.values()]
    .filter((n) => n.dimension === "pitfall")
    .map((n) => `- ${n.id}: ${n.name} — ${n.description}`)
    .join("\n");
  const writeupBlock =
    input.writeup === null
      ? "No writeup.md provided; set writeup_review to null."
      : `Writeup to review for logical gaps and unclear points (populate writeup_review):\n---\n${input.writeup}\n---`;
  const timingLines =
    input.contestTiming === null
      ? []
      : [
          renderContestTimingLine(input.contestTiming),
          ...(input.contestTiming.peerBenchmarks !== undefined &&
          input.contestTiming.peerBenchmarks.length > 0
            ? [
                `Contest peer benchmarks: ${formatPeerBenchmarks(input.contestTiming.peerBenchmarks)}`,
              ]
            : []),
        ];
  return [
    "You are a competitive programming coach evaluating a student's attempt.",
    "Use a Socratic approach: NEVER provide corrected code, fixed code snippets, or a full rewrite.",
    "Point out complexity, pitfalls (using ONLY node_ids from the pitfall list below), logical gaps in any writeup, and ask targeted Socratic questions so the student can discover and build the fix themselves.",
    "",
    `Problem: ${input.problemId}${input.problemName ? ` (${input.problemName})` : ""}`,
    `Verdict: ${input.verdict}`,
    `Language: ${input.language ?? "unknown"}`,
    ...timingLines,
    "",
    "Code:",
    "```",
    input.code,
    "```",
    "",
    describeVerification(input.verification),
    "",
    writeupBlock,
    "",
    "Allowed pitfall node_ids:",
    pitfalls,
  ].join("\n");
}
