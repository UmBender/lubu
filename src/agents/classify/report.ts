import type { ClassifyReport, Outcome } from "./classify.ts";
import type { Labelling } from "./schema.ts";

const STATUSES = ["classified", "cached", "skipped", "failed", "pending"] as const;

/** Outcomes per site, the agent calls and the usage limit. */
export function renderClassifySummary(report: ClassifyReport): string {
  const lines = ["classify"];
  if (report.dryRun) lines.push("dry run: nothing was written");
  const sites = [...new Set(report.outcomes.map((o) => o.site))].sort();
  for (const site of sites) {
    const mine = report.outcomes.filter((o) => o.site === site);
    const count = (status: Outcome["status"]) => mine.filter((o) => o.status === status).length;
    const classified = mine.flatMap((o) => (o.status === "classified" ? [o] : []));
    const escalated = classified.filter((o) => o.escalated).length;
    const low = classified.filter((o) => o.lowConfidence).length;
    const [, ...rest] = STATUSES;
    lines.push(
      `  ${site}: ${classified.length} classified (${escalated} escalated, ${low} low confidence), ` +
        rest.map((s) => `${count(s)} ${s}`).join(", "),
    );
  }
  const byTier = (tier: string) => report.calls.filter((c) => c.tier === tier).length;
  const tokens = report.calls.reduce((sum, c) => sum + (c.inputTokens ?? 0), 0);
  lines.push(
    `agent calls: ${report.calls.length} (simple ${byTier("simple")}, strong ${byTier("strong")}), input tokens ${tokens}`,
  );
  if (report.stoppedByQuota) {
    const left = report.outcomes.filter((o) => o.status === "pending").length;
    lines.push(`stopped by the usage limit: ${left} problems left; run again to continue`);
  }
  return `${lines.join("\n")}\n`;
}

function primaries(l: Labelling): string {
  return (["subject", "idea"] as const)
    .filter((d) => l[d].primary.length > 0)
    .map(
      (d) => `${d} ${l[d].primary.map((p) => `${p.node} ${p.confidence.toFixed(2)}`).join(", ")}`,
    )
    .join("; ");
}

/** The summary plus every problem with its labels or the reason it has none. */
export function renderClassifyReport(report: ClassifyReport): string {
  const lines = ["", "problems"];
  for (const o of report.outcomes) {
    if (o.status === "classified") {
      const how = `${o.tier}${o.escalated ? ", escalated" : ""}`;
      lines.push(
        `  ${o.problemId}${o.lowConfidence ? " low confidence" : ""} (${how}): ${primaries(o.labelling)}`,
      );
    } else if (o.status === "skipped" || o.status === "failed") {
      lines.push(`  ${o.problemId} ${o.status}: ${o.reason}`);
    } else {
      lines.push(`  ${o.problemId} ${o.status}`);
    }
  }
  return `${renderClassifySummary(report)}${lines.join("\n")}\n`;
}
