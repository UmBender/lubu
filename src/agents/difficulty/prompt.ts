import type { Reference } from "./references.ts";

export const PROMPT_ID = "estimate-difficulty";
export const PROMPT_VERSION = 1;

export interface EstimateProblemInput {
  problemId: string;
  site: string;
  title: string | null;
  contest: string | null;
  idx: string | null;
  tags: string[];
  language: string | null;
  code: string | null;
  statement: string | null;
  references: readonly Reference[];
}

export function renderEstimatePrompt(_inputs: readonly EstimateProblemInput[]): string {
  throw new Error("todo");
}

export function promptEstimateProblemIds(_prompt: string): string[] {
  throw new Error("todo");
}
