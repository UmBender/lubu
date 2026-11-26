import type { Taxonomy } from "../../taxonomy/types.ts";
import type { ProblemInput } from "./input.ts";

export const PROMPT_ID = "classify-problem";
/** Bump when the prompt changes: every problem is classified again. */
export const PROMPT_VERSION = 1;

export function renderPrompt(inputs: readonly ProblemInput[], taxonomy: Taxonomy): string {
  void inputs;
  void taxonomy;
  throw new Error("todo");
}

/** The problem ids of a rendered prompt, in order. */
export function promptProblemIds(prompt: string): string[] {
  void prompt;
  throw new Error("todo");
}
