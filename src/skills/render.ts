import type { Taxonomy } from "../taxonomy/types.ts";
import type { SkillReport } from "./model.ts";

export interface RenderOptions {
  dimension: "subject" | "idea";
  minEvidence: number;
  report: boolean;
}

export function renderSkills(
  _report: SkillReport,
  _taxonomy: Taxonomy,
  _options: RenderOptions,
): string {
  throw new Error("todo");
}
