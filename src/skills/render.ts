import { formatNoteRefs } from "../notes/vault.ts";
import { LEVELS, type Taxonomy } from "../taxonomy/types.ts";
import type { NodeSkill, SkillReport } from "./model.ts";

export interface RenderOptions {
  dimension: "subject" | "idea";
  minEvidence: number;
  report: boolean;
  /** Node id → vault notes; a node with notes gets one more line (ADR-T25-1). */
  notes?: ReadonlyMap<string, readonly string[]> | undefined;
}

const r = (x: number) => String(Math.round(x));

function checkLine(node: NodeSkill): string {
  return node.suggestions
    .map((s) =>
      s.problem === null ? `${s.target} —` : `${s.target} ${s.problem.id} ${s.problem.url}`,
    )
    .join(" · ");
}

/** The header, the global estimate, the tree of one dimension and, on request, the CSES fit. */
export function renderSkills(
  report: SkillReport,
  taxonomy: Taxonomy,
  options: RenderOptions,
): string {
  const rated = report.sites.reduce((t, s) => t + s.rated, 0);
  const unrated = report.sites.reduce((t, s) => t + s.unrated, 0);
  const lines = [
    `skill model v${report.modelVersion} · ${report.computedAt.slice(0, 10)} · ${rated} problems with difficulty, ${unrated} without`,
  ];
  if (report.sites.length > 0) {
    lines.push(
      `  ${report.sites.map((s) => `${s.site} ${s.rated}/${s.rated + s.unrated}`).join(" · ")}`,
    );
  }
  if (report.missed > 0) {
    lines.push(`  ${report.missed} untried problems of my contests count as misses`);
  }
  const g = report.global;
  lines.push(`global  ${r(g.value)} ± ${r(g.uncertainty)}  (${g.evidence})`, "");

  const shown = report.nodes.filter(
    (n) =>
      taxonomy.nodes.get(n.nodeId)?.dimension === options.dimension &&
      n.evidence >= options.minEvidence,
  );
  if (shown.length === 0)
    lines.push("no estimates yet: run lubu classify and lubu sync judges first");
  for (const n of shown) {
    const level = taxonomy.nodes.get(n.nodeId)?.level ?? null;
    const indent = "  ".repeat(level === null ? 0 : LEVELS.indexOf(level));
    lines.push(`${indent}${n.nodeId}  ${r(n.value)} ± ${r(n.uncertainty)}  (${n.evidence})`);
    lines.push(`${indent}  check: ${checkLine(n)}`);
    const notes = options.notes?.get(n.nodeId);
    if (notes !== undefined) lines.push(`${indent}  ${formatNoteRefs(notes)}`);
  }

  if (options.report) {
    lines.push("");
    const fit = report.csesFit;
    if (fit === null) lines.push("cses fit: not enough rated codeforces catalog problems");
    else {
      lines.push(
        `cses fit: a=${r(fit.a)} b=${fit.b.toFixed(1)} residual sd=${r(fit.residualSd)} n=${fit.n}`,
      );
    }
    if (report.csesSections.length > 0) {
      lines.push("cses sections: median estimated rating, drop-off shift");
      for (const s of report.csesSections) {
        lines.push(
          `  ${s.category}  median ${r(s.median)}  shift ${r(s.shift)}  (${s.tasks} tasks)`,
        );
      }
    }
  }
  return `${lines.join("\n")}\n`;
}
