import type { Taxonomy } from "../../taxonomy/types.ts";
import type { EvalAnswer } from "./schema.ts";

export type EvalValidation = { ok: true; value: EvalAnswer } | { ok: false; error: string };

export function validateEval(_answer: EvalAnswer, _taxonomy: Taxonomy): EvalValidation {
  throw new Error("todo");
}
