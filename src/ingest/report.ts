import type { ExcludedFile, ImportedSolution, ImportReport } from "./comp-import.ts";

const STATUS_LABELS = [
  ["inserted", "new"],
  ["unchanged", "unchanged"],
  ["moved", "moved"],
  ["present", "already present"],
] as const;

/** The site of a solution for the counts: the lookup's, else the problem id's. */
function siteOf(solution: ImportedSolution): string {
  const { lookup, site } = solution.identity;
  return lookup === null ? site : (lookup.site ?? "unknown");
}

function countBy<T>(items: readonly T[], key: (item: T) => string): Map<string, number> {
  const counts = new Map<string, number>();
  for (const item of items) counts.set(key(item), (counts.get(key(item)) ?? 0) + 1);
  return counts;
}

/** `name n, name n` in alphabetical order. */
function listCounts(counts: Map<string, number>): string {
  return [...counts]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([name, n]) => `${name} ${n}`)
    .join(", ");
}

function groupBy<T>(items: readonly T[], key: (item: T) => string): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const group = groups.get(key(item)) ?? [];
    group.push(item);
    groups.set(key(item), group);
  }
  return groups;
}

const isAmbiguous = (s: ImportedSolution): boolean =>
  s.identity.grade === "C" || s.identity.grade === "D";

function summaryLines(report: ImportReport): string[] {
  const { solutions } = report;
  const status = countBy(solutions, (s) => s.status);
  const grade = countBy(solutions, (s) => s.identity.grade);
  const confidence = countBy(solutions, (s) => s.identity.confidence);
  const ambiguous = solutions.filter(isAmbiguous);
  const statusText = STATUS_LABELS.map(([key, label]) => `${status.get(key) ?? 0} ${label}`);
  return [
    `comp import of ${report.repo} at ${report.head.slice(0, 7)} (${report.ref})`,
    `solutions: ${solutions.length} imported (${statusText.join(", ")})`,
    `  by grade: ${(["A", "B", "C", "D"] as const).map((g) => `${g} ${grade.get(g) ?? 0}`).join(", ")}`,
    `  by confidence: ${(["exact", "heuristic", "unknown"] as const)
      .map((c) => `${c} ${confidence.get(c) ?? 0}`)
      .join(", ")}`,
    `  by site: ${listCounts(countBy(solutions, siteOf))}`,
    `excluded: ${report.excluded.length} files (${listCounts(countBy(report.excluded, (e) => e.rule))})`,
    `not source code: ${report.nonSource} files`,
    `provisional problems removed: ${report.removedProvisional}`,
    `ambiguous: ${ambiguous.length} solutions in ${new Set(ambiguous.map((s) => s.unit)).size} folders (grades C and D)`,
  ];
}

/** Counts by grade, confidence, site and exclusion rule. */
export function renderSummary(report: ImportReport): string {
  return [
    ...summaryLines(report),
    "run with --report for the excluded files and the ambiguous folders",
  ].join("\n");
}

/** The summary, the excluded files by rule and the ambiguous folders with suggestions. */
export function renderReport(report: ImportReport): string {
  const lines = summaryLines(report);
  lines.push("", "excluded files");
  const byRule = [...groupBy(report.excluded, (e) => e.rule)].sort(([a], [b]) => (a < b ? -1 : 1));
  for (const [rule, group] of byRule) {
    const files = group as [ExcludedFile, ...ExcludedFile[]];
    lines.push(`  ${rule} (${files.length}): ${files[0].reason}`);
    for (const file of files) lines.push(`    ${file.path}`);
  }
  lines.push("", "ambiguous folders");
  for (const [unit, group] of groupBy(report.solutions.filter(isAmbiguous), (s) => s.unit)) {
    // groupBy never makes an empty group.
    const solutions = group as [ImportedSolution, ...ImportedSolution[]];
    const [first] = solutions;
    const grades = [...new Set(solutions.map((s) => s.identity.grade))].sort().join("/");
    const site = siteOf(first);
    const count = `${solutions.length} solution${solutions.length === 1 ? "" : "s"}`;
    lines.push(`  ${unit}: ${count}, grade ${grades}, site ${site}, ${first.identity.reason}`);
    for (const s of solutions) lines.push(`    ${s.path} -> ${s.problemId}`);
    const siteText = site === "unknown" ? "<site>" : site;
    const field = solutions.some((s) => s.identity.idx !== null) ? "contest" : "problem";
    lines.push(
      "    suggested override:",
      `      - path: ${unit}`,
      `        ${field}: ${siteText}:<id>`,
      "        reason: <why>",
    );
  }
  return lines.join("\n");
}
