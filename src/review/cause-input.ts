import { CAUSE_CODES } from "../store/schema.ts";
import type { Taxonomy } from "../taxonomy/types.ts";
import { parseCause, type Cause } from "./causes.ts";

// User-facing cause parsing with pit- stripping and unique prefixes (ADR-T12c-1).

const PIT_PREFIX = "pit-";

export type CauseInputResult =
  | { ok: true; id: string; cause: Cause }
  | { ok: false; kind: "ambiguous"; matches: string[]; message: string }
  | { ok: false; kind: "invalid"; message: string };

function exactCause(id: string, taxonomy: Taxonomy): CauseInputResult {
  try {
    return { ok: true, id, cause: parseCause(id, taxonomy) };
  } catch (error) {
    return { ok: false, kind: "invalid", message: (error as Error).message };
  }
}

/** Lists the fixed codes followed by every active pitfall id. */
export function listCauseOptions(taxonomy: Taxonomy): string[] {
  const pitfalls: string[] = [];
  for (const node of taxonomy.nodes.values()) {
    if (node.dimension === "pitfall" && !node.deprecated) pitfalls.push(node.id);
  }
  return [...CAUSE_CODES, ...pitfalls];
}

/** Resolves a fixed code, pit-* id, stripped pitfall id or unique active prefix. */
export function resolveCauseInput(text: string, taxonomy: Taxonomy): CauseInputResult {
  const input = text.trim();
  if (
    (CAUSE_CODES as readonly string[]).includes(input) ||
    taxonomy.nodes.get(input)?.dimension === "pitfall"
  ) {
    return exactCause(input, taxonomy);
  }
  const prefixed = `${PIT_PREFIX}${input}`;
  if (taxonomy.nodes.get(prefixed)?.dimension === "pitfall") {
    return exactCause(prefixed, taxonomy);
  }
  if (input !== "") {
    const matches = listCauseOptions(taxonomy).filter(
      (id) =>
        id.startsWith(input) ||
        (id.startsWith(PIT_PREFIX) && id.slice(PIT_PREFIX.length).startsWith(input)),
    );
    const [first, second] = matches;
    if (first !== undefined && second === undefined) {
      return exactCause(first, taxonomy);
    }
    if (matches.length > 1) {
      return {
        ok: false,
        kind: "ambiguous",
        matches,
        message: `ambiguous cause "${input}": ${matches.join(", ")}`,
      };
    }
  }
  return exactCause(input, taxonomy);
}
