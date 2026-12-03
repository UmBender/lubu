import type { EstimateOutcome, EstimateReport } from "./estimate.ts";
import type { PilotReport } from "./pilot.ts";

const STATUSES = ["estimated", "cached", "skipped", "failed", "pending"] as const;

export function renderEstimateSummary(report: EstimateReport): string {
  const lines = ["estimate"];
  if (report.dryRun) lines.push("dry run: nothing was written");
  const sites = [...new Set(report.outcomes.map((o) => o.site))].sort();
  for (const site of sites) {
    const mine = report.outcomes.filter((o) => o.site === site);
    const count = (status: EstimateOutcome["status"]) =>
      mine.filter((o) => o.status === status).length;
    lines.push(`  ${site}: ${STATUSES.map((s) => `${count(s)} ${s}`).join(", ")}`);
  }
  const tokens = report.calls.reduce((sum, c) => sum + (c.inputTokens ?? 0), 0);
  lines.push(`agent calls: ${report.calls.length}, input tokens ${tokens}`);
  if (report.stoppedByQuota) {
    const left = report.outcomes.filter((o) => o.status === "pending").length;
    lines.push(`stopped by the usage limit: ${left} problems left; run again to continue`);
  }
  return `${lines.join("\n")}\n`;
}

export function renderEstimateReport(report: EstimateReport): string {
  const lines = ["", "problems"];
  for (const o of report.outcomes) {
    if (o.status === "estimated") {
      lines.push(`  ${o.problemId} ${o.rating} (${o.confidence.toFixed(2)}): ${o.reason}`);
    } else if (o.status === "skipped" || o.status === "failed") {
      lines.push(`  ${o.problemId} ${o.status}: ${o.reason}`);
    } else {
      lines.push(`  ${o.problemId} ${o.status}`);
    }
  }
  return `${renderEstimateSummary(report)}${lines.join("\n")}\n`;
}

export function renderPilotReport(report: PilotReport, detailed: boolean): string {
  const { metrics } = report;
  const corr = metrics.correlation === null ? "n/a" : metrics.correlation.toFixed(3);
  const bias = `${metrics.bias >= 0 ? "+" : ""}${metrics.bias.toFixed(1)}`;
  const tokens = report.calls.reduce((sum, c) => sum + (c.inputTokens ?? 0), 0);
  const lines = [
    `pilot: n=${metrics.n}/${report.requested}, MAE ${metrics.mae.toFixed(1)}, bias ${bias}, r=${corr}`,
    `agent calls: ${report.calls.length}, input tokens ${tokens}`,
  ];
  if (report.failed > 0) lines.push(`failed: ${report.failed}`);
  if (report.stoppedByQuota) lines.push("stopped by the usage limit");
  const shown = detailed ? metrics.worst : metrics.worst.slice(0, 5);
  if (shown.length > 0) {
    lines.push("", "worst misses");
    for (const s of shown) {
      const err = s.predicted - s.actual;
      const sign = err >= 0 ? "+" : "";
      lines.push(
        `  ${s.problemId} actual=${s.actual} predicted=${s.predicted} err=${sign}${err} (${s.confidence.toFixed(2)}): ${s.reason}`,
      );
    }
  }
  return `${lines.join("\n")}\n`;
}
