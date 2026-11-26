import type { ImportReport } from "./comp-import.ts";

/** Counts by grade, confidence, site and exclusion rule. */
export function renderSummary(report: ImportReport): string {
  void report;
  throw new Error("todo");
}

/** The summary, the excluded files by rule and the ambiguous folders with suggestions. */
export function renderReport(report: ImportReport): string {
  void report;
  throw new Error("todo");
}
