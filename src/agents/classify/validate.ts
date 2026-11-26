import type { Taxonomy } from "../../taxonomy/types.ts";
import type { Labelling } from "./schema.ts";

/** At most this many primaries per dimension (ADR-T03-3). */
export const MAX_PRIMARIES = 3;

/** The reasons a labelling breaks the rules of the taxonomy; empty when valid. */
export function validateLabelling(labelling: Labelling, taxonomy: Taxonomy): string[] {
  void labelling;
  void taxonomy;
  throw new Error("todo");
}
