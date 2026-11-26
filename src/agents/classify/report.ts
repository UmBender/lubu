import type { ClassifyReport } from "./classify.ts";

/** Outcomes per site, the agent calls and the usage limit. */
export function renderClassifySummary(report: ClassifyReport): string {
  void report;
  throw new Error("todo");
}

/** The summary plus every problem with its labels or the reason it has none. */
export function renderClassifyReport(report: ClassifyReport): string {
  void report;
  throw new Error("todo");
}
