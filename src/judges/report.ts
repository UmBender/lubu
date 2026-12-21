import type { SyncReport } from "./sync.ts";

/** Sources, provisional problems and labels per site. */
export function renderSyncSummary(report: SyncReport): string {
  const lines = ["judge sync"];
  for (const s of report.sources) {
    lines.push(
      s.status === "failed"
        ? `  ${s.source}: FAILED: ${s.error ?? "unknown error"}`
        : `  ${s.source}: ok, ${s.problemsUpdated} problems updated, ${s.problemsCreated} created, ` +
            `${s.attemptsAdded} attempts, ` +
            (s.attemptsLinked === undefined ? "" : `${s.attemptsLinked} completed my attempts, `) +
            `${s.participationsAdded} participations, ` +
            `${s.labelsWritten} labels`,
    );
  }
  for (const s of report.sources) {
    for (const warning of s.warnings) lines.push(`warning: ${s.source}: ${warning}`);
  }
  for (const s of report.sources) {
    if (s.unmappedTags.length > 0) {
      lines.push(`unmapped tags: ${s.source}: ${s.unmappedTags.join(", ")}`);
    }
  }

  const resolved = report.resolutions.filter((r) => r.target !== null).length;
  const unresolved = report.resolutions.length - resolved;
  const pending = report.pending.reduce((sum, p) => sum + p.count, 0);
  lines.push(
    `provisional problems: ${resolved} resolved, ${unresolved} unresolved, ${pending} still pending`,
  );
  for (const p of report.pending) lines.push(`  ${p.site ?? "(no site)"} ${p.method}: ${p.count}`);

  lines.push("labels by site (problems with a label / problems):");
  let missing = 0;
  for (const l of report.labels) {
    const need = l.problems - l.labelled;
    missing += need;
    lines.push(`  ${l.site}: ${l.labelled} / ${l.problems}, ${need} need the classifier`);
  }
  lines.push(`need the classifier: ${missing} problems`);
  const benchmarks = report.benchmarks ?? [];
  if (benchmarks.length > 0) {
    const ok = benchmarks.filter((b) => b.status === "ok");
    const bands = ok.reduce((sum, b) => sum + b.rowsWritten, 0);
    const skipped = benchmarks.length - ok.length;
    lines.push(
      `peer benchmarks: ${ok.length} ok (${bands} bands), ${skipped} skipped/unavailable`,
    );
  }
  return `${lines.join("\n")}\n`;
}

/** The summary plus every unresolved provisional problem with its reason. */
export function renderSyncReport(report: SyncReport): string {
  const lines = ["", "unresolved provisional problems"];
  for (const r of report.resolutions) {
    if (r.target === null) lines.push(`  ${r.problemId} (${r.method}): ${r.reason ?? ""}`);
  }
  const benchmarks = report.benchmarks ?? [];
  if (benchmarks.length > 0) {
    lines.push("", "peer benchmarks");
    for (const b of benchmarks) {
      lines.push(
        b.status === "ok"
          ? `  ${b.contestId}: ok (${b.rowsWritten} bands)`
          : `  ${b.contestId}: ${b.status} (${b.reason ?? ""})`,
      );
    }
  }
  return `${renderSyncSummary(report)}${lines.join("\n")}\n`;
}
