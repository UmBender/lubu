import type { Taxonomy } from "../../taxonomy/types.ts";
import type { ContestTiming } from "./input.ts";
import type { Verification } from "./verify.ts";

// Prompt rendering for `lubu eval` (T07a, ADR-T07a-1, T29).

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

export function renderEvalPrompt(_input: EvalPromptInput): string {
  throw new Error("todo");
}
