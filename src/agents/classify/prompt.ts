import type { Taxonomy } from "../../taxonomy/types.ts";
import type { ProblemInput } from "./input.ts";

export const PROMPT_ID = "classify-problem";
/** Bump when the prompt changes: every problem is classified again. */
export const PROMPT_VERSION = 1;

const MARK = "### Problem id: ";

function nodeList(taxonomy: Taxonomy, dimension: "subject" | "idea"): string {
  return [...taxonomy.nodes.values()]
    .filter((n) => n.dimension === dimension && !n.deprecated)
    .map((n) => `- ${n.id}: ${n.name}${n.parent === null ? "" : ` (under ${n.parent})`}`)
    .join("\n");
}

function problemBlock(input: ProblemInput): string {
  const lines = [`${MARK}${input.problemId}`, `Site: ${input.site}`];
  if (input.title !== null) lines.push(`Title: ${input.title}`);
  if (input.contest !== null)
    lines.push(`Contest: ${input.contest}${input.idx === null ? "" : `, problem ${input.idx}`}`);
  if (input.tags.length > 0) lines.push(`Judge tags (hints only): ${input.tags.join(", ")}`);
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

export function renderPrompt(inputs: readonly ProblemInput[], taxonomy: Taxonomy): string {
  return [
    "You label competitive programming problems with a fixed taxonomy.",
    "Return one result per problem below, with its exact problem id.",
    "",
    "Rules:",
    "- Use only node ids from the two lists below, each in its own dimension.",
    "- subject: the topics and techniques. Give at most 3 primary nodes (at least 1),",
    "  the most specific node you are sure of; its ancestors count implicitly.",
    "  Never make a node primary together with one of its ancestors.",
    "- idea: the key observations. At most 3 primary nodes; may be empty.",
    "- secondary: other nodes that also apply, any number.",
    "- confidence: a number in (0, 1], how sure you are of each node.",
    "- When an accepted solution is given, label what the solution actually does.",
    "- Judge tags are hints only: they may be shallow or wrong.",
    "",
    "Subject nodes:",
    nodeList(taxonomy, "subject"),
    "",
    "Idea nodes:",
    nodeList(taxonomy, "idea"),
    "",
    "Problems:",
    "",
    inputs.map(problemBlock).join("\n\n"),
  ].join("\n");
}

/** The problem ids of a rendered prompt, in order. */
export function promptProblemIds(prompt: string): string[] {
  return prompt
    .split("\n")
    .filter((line) => line.startsWith(MARK))
    .map((line) => line.slice(MARK.length));
}
