import type { Reference } from "./references.ts";

export const PROMPT_ID = "estimate-difficulty";
/** Bump when the prompt changes: every problem is estimated again. */
export const PROMPT_VERSION = 1;

const TARGET_MARK = "### Target problem id: ";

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

function referenceBlock(ref: Reference): string {
  const lines = [`### Ref id: ${ref.problemId} (rating ${ref.rating})`];
  if (ref.title !== null) lines.push(`Title: ${ref.title}`);
  lines.push(
    `Accepted solution${ref.language === null ? "" : ` (${ref.language})`}:`,
    "```",
    ref.code,
    "```",
  );
  return lines.join("\n");
}

function targetBlock(input: EstimateProblemInput): string {
  const lines = [`${TARGET_MARK}${input.problemId}`, `Site: ${input.site}`];
  if (input.title !== null) lines.push(`Title: ${input.title}`);
  if (input.contest !== null) {
    lines.push(`Contest: ${input.contest}${input.idx === null ? "" : `, problem ${input.idx}`}`);
  }
  if (input.tags.length > 0) lines.push(`Judge tags (hints only): ${input.tags.join(", ")}`);
  const refIds = input.references.map((r) => r.problemId);
  lines.push(
    `Reference ids to compare against: ${refIds.length > 0 ? refIds.join(", ") : "(none)"}`,
  );
  if (input.code !== null) {
    lines.push(
      `Accepted solution${input.language === null ? "" : ` (${input.language})`}:`,
      "```",
      input.code,
      "```",
    );
  }
  if (input.statement !== null) lines.push("Statement:", input.statement);
  return lines.join("\n");
}

export function renderEstimatePrompt(inputs: readonly EstimateProblemInput[]): string {
  const refsById = new Map<string, Reference>();
  for (const input of inputs) {
    for (const ref of input.references) {
      if (!refsById.has(ref.problemId)) refsById.set(ref.problemId, ref);
    }
  }
  const refs = [...refsById.values()].sort((a, b) =>
    a.rating !== b.rating
      ? a.rating - b.rating
      : a.problemId < b.problemId
        ? -1
        : a.problemId > b.problemId
          ? 1
          : 0,
  );

  return [
    "You estimate the difficulty of competitive programming problems on the Codeforces rating scale.",
    "Return one result per target problem below, with its exact target problem id.",
    "",
    "Rules:",
    "- rating: an integer multiple of 100 in [800, 3500] on the Codeforces scale.",
    "- confidence: a number in (0, 1], how sure you are of the rating.",
    "- comparable: subset of that target problem's 'Reference ids to compare against' that are closest in difficulty/technique.",
    "- reason: brief explanation comparing the target problem to those references.",
    "- Judge solely from the solution or statement and the references below; never recall a memorized judge rating.",
    "",
    "## Reference problems",
    "",
    refs.length > 0 ? refs.map(referenceBlock).join("\n\n") : "(none)",
    "",
    "## Target problems",
    "",
    inputs.map(targetBlock).join("\n\n"),
  ].join("\n");
}

/** The target problem ids of a rendered estimate prompt, in order. */
export function promptEstimateProblemIds(prompt: string): string[] {
  return prompt
    .split("\n")
    .filter((line) => line.startsWith(TARGET_MARK))
    .map((line) => line.slice(TARGET_MARK.length));
}
