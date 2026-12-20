import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import type { Kysely } from "kysely";
import { stringify } from "yaml";
import { fixedClock } from "../core/clock.ts";
import { formatPitfallStat } from "../plan/render.ts";
import type { PlanKind } from "../plan/types.ts";
import { computePitfalls, recurringPitfalls, type PitfallStat } from "../skills/pitfalls.ts";
import type { Database } from "../store/schema.ts";
import type { Taxonomy } from "../taxonomy/types.ts";
import { ANALYSES_FOLDER, analysisPath } from "./analyses.ts";
import { readFrontmatter } from "./frontmatter.ts";
import { compareCodeUnits, readVault, type NotesWarning } from "./vault.ts";
import { previewVaultFile, writeVaultFile, type WriteVaultResult } from "./write.ts";

// Study plan proposal notes in `Propostas/<YYYY-MM-DD>.md` (ADR-T27-1).

export const PROPOSALS_FOLDER = "Propostas";

export interface ProposalItem {
  id: number;
  kind: PlanKind;
  problemId: string | null;
  problemSite: string | null;
  problemCode: string | null;
  nodeId: string | null;
  name: string | null;
  url: string | null;
  reason: string;
  priority: number;
  dueAt: string | null;
  status: string;
  generatorVersion: number;
  createdAt: string;
  completedAt: string | null;
  completedByAttemptId: number | null;
}

export interface ProposalPlan {
  date: string;
  createdAt: string;
  generatorVersion: number;
  items: readonly ProposalItem[];
  pitfalls: readonly PitfallStat[];
}

export interface ProposalRenderContext {
  notesByNode?: ReadonlyMap<string, readonly string[]>;
  existingAnalyses?: ReadonlySet<string>;
}

export interface ExistingProposalNote {
  path: string;
  itemIds: readonly number[];
}

export interface ExportProposalItem {
  path: string;
  itemIds: readonly number[];
  status: WriteVaultResult;
}

export interface ExportProposalsResult {
  items: readonly ExportProposalItem[];
  warnings: readonly NotesWarning[];
}

export interface ExportNewProposalOptions {
  db: Kysely<Database>;
  vault: string;
  taxonomy: Taxonomy;
  itemIds: readonly number[];
  dryRun?: boolean;
}

export interface SyncProposalsOptions {
  db: Kysely<Database>;
  vault: string;
  taxonomy: Taxonomy;
  dryRun?: boolean;
}

/** First free `Propostas/<date>.md`, `Propostas/<date>-2.md`, ... (NFC-aware). */
export function nextProposalPath(date: string, existingPaths: ReadonlySet<string>): string {
  const occupied = new Set([...existingPaths].map((p) => p.normalize("NFC")));
  const base = `${PROPOSALS_FOLDER}/${date.normalize("NFC")}`;
  const first = `${base}.md`;
  if (!occupied.has(first)) return first;
  for (let suffix = 2; ; suffix++) {
    const candidate = `${base}-${suffix}.md`;
    if (!occupied.has(candidate)) return candidate;
  }
}

function compareItems(a: ProposalItem, b: ProposalItem): number {
  return b.priority - a.priority || a.id - b.id;
}

function wikilink(notePath: string, label: string): string {
  return `[[${notePath.replace(/\.md$/, "")}|${label}]]`;
}

function formatPitfallLine(
  stat: PitfallStat,
  notesByNode: ReadonlyMap<string, readonly string[]> | undefined,
): string {
  const first = notesByNode?.get(stat.nodeId)?.[0];
  const formatted = formatPitfallStat(stat, "última");
  if (first === undefined) return `- ${formatted}`;
  return `- ${wikilink(first, stat.nodeId)}${formatted.slice(stat.nodeId.length)}`;
}

function formatStatusSuffix(item: ProposalItem): string {
  if (item.status === "done") {
    const day = (item.completedAt as string).slice(0, 10);
    const attempt =
      item.completedByAttemptId === null ? "" : ` (tentativa #${item.completedByAttemptId})`;
    return ` — concluído em ${day}${attempt}`;
  }
  if (item.status === "skipped") return " — pulado";
  if (item.status === "expired") return " — expirado";
  return "";
}

function formatItemLine(item: ProposalItem, context?: ProposalRenderContext): string {
  const box = item.status === "done" ? "x" : item.status === "pending" ? " " : "-";
  let problem: string;
  if (item.problemId === null) {
    problem = "(nenhum)";
  } else {
    const label = item.name === null ? item.problemId : `${item.problemId} — ${item.name}`;
    problem = item.url === null ? label : `[${label}](${item.url})`;
  }
  const parts = [`- [${box}] **#${item.id}** \`[${item.kind}]\` ${problem}`];
  if (item.nodeId !== null) parts.push(`nó: \`${item.nodeId}\``);
  parts.push(`motivo: ${item.reason}`);
  if (item.dueAt !== null) parts.push(`prazo: ${item.dueAt.slice(0, 10)}`);
  if (item.nodeId !== null) {
    for (const notePath of context?.notesByNode?.get(item.nodeId) ?? []) {
      parts.push(wikilink(notePath, item.nodeId));
    }
  }
  if (item.problemSite !== null && item.problemCode !== null) {
    const rel = analysisPath(item.problemSite, item.problemCode);
    if (context?.existingAnalyses?.has(rel) === true) {
      parts.push(wikilink(rel, "análise"));
    }
  }
  return `${parts.join(" · ")}${formatStatusSuffix(item)}`;
}

/** Deterministic Markdown note for one study plan proposal. */
export function renderProposalNote(plan: ProposalPlan, context?: ProposalRenderContext): string {
  const ordered = [...plan.items].sort(compareItems);
  const itemIds = ordered.map((item) => item.id).sort((a, b) => a - b);
  const frontmatter = stringify(
    {
      generated_by: "lubu",
      generator_version: plan.generatorVersion,
      date: plan.date,
      item_ids: itemIds,
    },
    { lineWidth: 0 },
  );
  const lines = [
    "---",
    frontmatter.trimEnd(),
    "---",
    "",
    `# Proposta de estudo — ${plan.date}`,
    "",
    `> Nota gerada pelo lubu (\`generator_version\` ${plan.generatorVersion}). Marcar uma caixa no Obsidian **não** altera o banco de dados: esta nota é regerada pelo \`lubu plan\` e pelo \`lubu vault export --proposals\`.`,
    "",
    "## Itens",
    "",
    ...ordered.map((item) => formatItemLine(item, context)),
  ];
  if (plan.pitfalls.length > 0) {
    lines.push(
      "",
      "## Armadilhas recorrentes",
      "",
      ...plan.pitfalls.map((stat) => formatPitfallLine(stat, context?.notesByNode)),
    );
  }
  return `${lines.join("\n")}\n`;
}

function parseItemIds(raw: unknown): number[] | null {
  if (!Array.isArray(raw) || raw.length === 0) return null;
  if (!raw.every((v): v is number => typeof v === "number" && Number.isInteger(v) && v >= 1)) {
    return null;
  }
  return [...new Set<number>(raw)].sort((a, b) => a - b);
}

interface ProposalFileEntry {
  path: string;
  file: string;
}

function listProposalFileEntries(vault: string): ProposalFileEntry[] {
  const dir = join(vault, PROPOSALS_FOLDER);
  const stat = statSync(dir, { throwIfNoEntry: false });
  if (stat === undefined || !stat.isDirectory()) return [];
  const entries: ProposalFileEntry[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const name = entry.name.normalize("NFC");
    if (name.startsWith(".") || !entry.isFile() || !name.endsWith(".md")) continue;
    entries.push({ path: `${PROPOSALS_FOLDER}/${name}`, file: join(dir, entry.name) });
  }
  return entries.sort((a, b) => compareCodeUnits(a.path, b.path));
}

function listExistingAnalyses(vault: string): Set<string> {
  const root = join(vault, ANALYSES_FOLDER);
  const stat = statSync(root, { throwIfNoEntry: false });
  const paths = new Set<string>();
  if (stat === undefined || !stat.isDirectory()) return paths;
  for (const siteEntry of readdirSync(root, { withFileTypes: true })) {
    const siteName = siteEntry.name.normalize("NFC");
    if (siteName.startsWith(".") || !siteEntry.isDirectory()) continue;
    const siteDir = join(root, siteEntry.name);
    for (const fileEntry of readdirSync(siteDir, { withFileTypes: true })) {
      const fileName = fileEntry.name.normalize("NFC");
      if (fileName.startsWith(".") || !fileEntry.isFile() || !fileName.endsWith(".md")) continue;
      paths.add(`${ANALYSES_FOLDER}/${siteName}/${fileName}`);
    }
  }
  return paths;
}

/** Existing `generated_by: lubu` notes in `Propostas/` with valid `item_ids`. */
export function listProposalNotes(vault: string): ExistingProposalNote[] {
  const notes: ExistingProposalNote[] = [];
  for (const entry of listProposalFileEntries(vault)) {
    const fm = readFrontmatter(readFileSync(entry.file, "utf8"));
    if (fm.kind !== "mapping" || fm.data["generated_by"] !== "lubu") continue;
    const itemIds = parseItemIds(fm.data["item_ids"]);
    if (itemIds === null) continue;
    notes.push({ path: entry.path, itemIds });
  }
  return notes;
}

async function loadProposalItems(
  db: Kysely<Database>,
  itemIds?: readonly number[],
): Promise<ProposalItem[]> {
  let query = db
    .selectFrom("plan_item")
    .leftJoin("problem", "problem.id", "plan_item.problem_id")
    .select([
      "plan_item.id",
      "plan_item.kind",
      "plan_item.problem_id",
      "problem.site as problem_site",
      "problem.code as problem_code",
      "plan_item.node_id",
      "problem.name",
      "problem.url",
      "plan_item.reason",
      "plan_item.priority",
      "plan_item.due_at",
      "plan_item.status",
      "plan_item.generator_version",
      "plan_item.created_at",
      "plan_item.completed_at",
      "plan_item.completed_by_attempt_id",
    ])
    .orderBy("plan_item.priority", "desc")
    .orderBy("plan_item.id", "asc");
  if (itemIds !== undefined) {
    query = query.where("plan_item.id", "in", [...itemIds]);
  }
  const rows = await query.execute();
  return rows.map((row) => ({
    id: row.id,
    kind: row.kind as PlanKind,
    problemId: row.problem_id,
    problemSite: row.problem_site,
    problemCode: row.problem_code,
    nodeId: row.node_id,
    name: row.name,
    url: row.url,
    reason: row.reason,
    priority: row.priority,
    dueAt: row.due_at,
    status: row.status,
    generatorVersion: row.generator_version,
    createdAt: row.created_at,
    completedAt: row.completed_at,
    completedByAttemptId: row.completed_by_attempt_id,
  }));
}

async function buildProposalPlan(
  db: Kysely<Database>,
  taxonomy: Taxonomy,
  items: readonly ProposalItem[],
): Promise<ProposalPlan> {
  const ordered = [...items].sort(compareItems);
  const byAge = [...ordered].sort(
    (a, b) => compareCodeUnits(a.createdAt, b.createdAt) || a.id - b.id,
  );
  const earliest = byAge[0] as ProposalItem;
  // Anchor pitfall recency to the plan's own date so regeneration is byte-identical (AC-4).
  const pitfalls = recurringPitfalls(
    (await computePitfalls({ db, taxonomy, clock: fixedClock(Date.parse(earliest.createdAt)) }))
      .stats,
  );
  return {
    date: earliest.createdAt.slice(0, 10),
    createdAt: earliest.createdAt,
    generatorVersion: earliest.generatorVersion,
    items: ordered,
    pitfalls,
  };
}

async function syncNoteEntries(
  db: Kysely<Database>,
  vault: string,
  taxonomy: Taxonomy,
  notes: readonly ExistingProposalNote[],
  context: ProposalRenderContext,
  dryRun: boolean,
): Promise<{ items: ExportProposalItem[]; coveredIds: Set<number> }> {
  const write = dryRun ? previewVaultFile : writeVaultFile;
  const items: ExportProposalItem[] = [];
  const coveredIds = new Set<number>();
  for (const note of notes) {
    const rows = await loadProposalItems(db, note.itemIds);
    if (rows.length === 0) continue;
    const plan = await buildProposalPlan(db, taxonomy, rows);
    const status = write(vault, note.path, renderProposalNote(plan, context), [PROPOSALS_FOLDER]);
    const renderedIds = rows.map((row) => row.id).sort((a, b) => a - b);
    for (const id of renderedIds) coveredIds.add(id);
    items.push({ path: note.path, itemIds: renderedIds, status });
  }
  return { items, coveredIds };
}

/** Rewrites existing `generated_by: lubu` proposal notes from their own `item_ids`. */
export async function syncExistingProposals(
  options: SyncProposalsOptions,
): Promise<ExportProposalsResult> {
  const { db, vault, taxonomy, dryRun = false } = options;
  const index = readVault(vault, taxonomy);
  const context: ProposalRenderContext = {
    notesByNode: index.byNode,
    existingAnalyses: listExistingAnalyses(vault),
  };
  const { items } = await syncNoteEntries(
    db,
    vault,
    taxonomy,
    listProposalNotes(vault),
    context,
    dryRun,
  );
  return { items, warnings: index.warnings };
}

/** Syncs existing proposal notes (e.g. expired) and writes a new note for `itemIds`. */
export async function exportNewProposal(
  options: ExportNewProposalOptions,
): Promise<ExportProposalsResult> {
  const { db, vault, taxonomy, itemIds, dryRun = false } = options;
  const index = readVault(vault, taxonomy);
  const context: ProposalRenderContext = {
    notesByNode: index.byNode,
    existingAnalyses: listExistingAnalyses(vault),
  };
  const existingPaths = new Set(listProposalFileEntries(vault).map((entry) => entry.path));
  const { items, coveredIds } = await syncNoteEntries(
    db,
    vault,
    taxonomy,
    listProposalNotes(vault),
    context,
    dryRun,
  );
  if (itemIds.length > 0 && !itemIds.every((id) => coveredIds.has(id))) {
    const newRows = await loadProposalItems(db, itemIds);
    const plan = await buildProposalPlan(db, taxonomy, newRows);
    const path = nextProposalPath(plan.date, existingPaths);
    const write = dryRun ? previewVaultFile : writeVaultFile;
    const status = write(vault, path, renderProposalNote(plan, context), [PROPOSALS_FOLDER]);
    items.push({
      path,
      itemIds: newRows.map((row) => row.id).sort((a, b) => a - b),
      status,
    });
  }
  return { items, warnings: index.warnings };
}

/** Updates existing proposal notes and exports uncovered plans grouped from `plan_item`. */
export async function exportAllProposals(
  options: SyncProposalsOptions,
): Promise<ExportProposalsResult> {
  const { db, vault, taxonomy, dryRun = false } = options;
  const index = readVault(vault, taxonomy);
  const context: ProposalRenderContext = {
    notesByNode: index.byNode,
    existingAnalyses: listExistingAnalyses(vault),
  };
  const existingPaths = new Set(listProposalFileEntries(vault).map((entry) => entry.path));
  const { items, coveredIds } = await syncNoteEntries(
    db,
    vault,
    taxonomy,
    listProposalNotes(vault),
    context,
    dryRun,
  );
  const uncovered = (await loadProposalItems(db)).filter((row) => !coveredIds.has(row.id));
  const groups = new Map<string, ProposalItem[]>();
  for (const row of uncovered) {
    const key = `${row.createdAt}\0${row.generatorVersion}`;
    const list = groups.get(key);
    if (list === undefined) groups.set(key, [row]);
    else list.push(row);
  }
  const orderedGroups = [...groups.values()].sort((a, b) => {
    const firstA = a[0] as ProposalItem;
    const firstB = b[0] as ProposalItem;
    return (
      compareCodeUnits(firstA.createdAt, firstB.createdAt) ||
      firstA.generatorVersion - firstB.generatorVersion ||
      firstA.id - firstB.id
    );
  });
  const write = dryRun ? previewVaultFile : writeVaultFile;
  for (const group of orderedGroups) {
    const plan = await buildProposalPlan(db, taxonomy, group);
    const path = nextProposalPath(plan.date, existingPaths);
    existingPaths.add(path);
    const status = write(vault, path, renderProposalNote(plan, context), [PROPOSALS_FOLDER]);
    items.push({
      path,
      itemIds: group.map((row) => row.id).sort((a, b) => a - b),
      status,
    });
  }
  return { items, warnings: index.warnings };
}
