import type { Taxonomy } from "../taxonomy/types.ts";
import type { Cause } from "./causes.ts";

// User-facing cause parsing with pit- stripping and unique prefixes (ADR-T12c-1).

export type CauseInputResult =
  | { ok: true; id: string; cause: Cause }
  | { ok: false; kind: "ambiguous"; matches: string[]; message: string }
  | { ok: false; kind: "invalid"; message: string };

/** Lists the fixed codes followed by every active pitfall id. */
export function listCauseOptions(_taxonomy: Taxonomy): string[] {
  throw new Error("todo");
}

/** Resolves a fixed code, pit-* id, stripped pitfall id or unique active prefix. */
export function resolveCauseInput(_text: string, _taxonomy: Taxonomy): CauseInputResult {
  throw new Error("todo");
}
